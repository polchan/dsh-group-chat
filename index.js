/**
 * Host half of the Group chat bundle (v0.17.5).
 *
 * Keeps bot rooms, their members and their shared transcript in a JSON file
 * under the DSH home, and answers the browser half over one small JSON API plus
 * a Server-Sent Events stream. Every bot turn is a real model call through
 * `ctx.llm`, optionally with workspace-scoped file tools, optional PowerShell,
 * and @-driven follow-up turns between bots.
 */
import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import {
  appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const PLUGIN_VERSION = '0.17.5'
const UPDATE_REPO = 'polchan/dsh-group-chat'
const UPDATE_API = `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`

/** Cordis services required before this plugin can answer requests. */
export const inject = ['llm', 'webServer', 'sessions', 'agents']

/** JSON API path. */
const API_PATH = '/group-chat/api'
const FILE_PATH = '/group-chat/file'
const UPLOAD_PATH = '/group-chat/upload'

/** Server-Sent Events path. */
const EVENTS_PATH = '/group-chat/events'

/** Largest request body accepted by the API, in characters. */
const MAX_BODY = 1_000_000

/** Largest number of bots a room may hold. */
const MAX_MEMBERS = 6

/** Largest user message accepted by one send. */
const MAX_USER_MESSAGE = 200_000

/** Largest transcript slice one bot receives per message. */
const PROMPT_MESSAGE_CHARS = 200_000

/** Largest number of history messages a bot receives. */
const HISTORY_MESSAGES = 80

/** Largest number of characters of history a bot receives. */
const HISTORY_CHARS = 400_000

/** Model-catalog cache lifetime in milliseconds. */
const CATALOG_TTL = 60_000

/**
 * Show a Windows notification through a short-lived NotifyIcon balloon.
 * Uses the host's interactive session, so it works even when the Web Notification
 * permission is unavailable inside the DSH renderer.
 * @param {string} title - notification title.
 * @param {string} body - notification body.
 * @param {boolean} onlyWhenUnfocused - skip while DSH is foreground.
 * @param {object} target - optional click target: `{kind:'session',sessionId}` or `{kind:'group',groupId}`.
 */
function showWindowsNotification(title, body, onlyWhenUnfocused = false, target = undefined) {
  if (process.platform !== 'win32') return
  const logFile = join(resolveHome(), 'group-chat', 'notify.log')
  const log = line => {
    try {
      mkdirSync(dirname(logFile), { recursive: true })
      appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`, 'utf8')
    } catch {
      // Diagnostics must never break a notification.
    }
  }
  log(`notify title=${JSON.stringify(title)} onlyWhenUnfocused=${String(onlyWhenUnfocused)}${target === undefined ? '' : ` target=${JSON.stringify(target)}`}`)
  const script = [
    'Add-Type -AssemblyName System.Drawing',
    "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class DshNotifyForeground { [DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow(); }'",
    '$dsh = Get-Process "DeepSeek Harness" | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1',
    "if ($env:DSH_NOTIFY_ONLY_UNFOCUSED -eq '1' -and $null -ne $dsh -and [DshNotifyForeground]::GetForegroundWindow() -eq $dsh.MainWindowHandle) { exit }",
    '$title = (($env:DSH_NOTIFY_TITLE -replace "[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]", " ").Trim())',
    '$body = (($env:DSH_NOTIFY_BODY -replace "[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F]", " ").Trim())',
    'try {',
    '  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType=WindowsRuntime] > $null',
    '  $template = [Windows.UI.Notifications.ToastNotificationManager]::GetTemplateContent([Windows.UI.Notifications.ToastTemplateType]::ToastText02)',
    '  $nodes = $template.GetElementsByTagName("text")',
    '  $nodes.Item(0).AppendChild($template.CreateTextNode($title)) > $null',
    '  $nodes.Item(1).AppendChild($template.CreateTextNode($body)) > $null',
    '  $template.DocumentElement.SetAttribute("launch", "dsh://open")',
    '  $template.DocumentElement.SetAttribute("activationType", "protocol")',
    '  $toast = [Windows.UI.Notifications.ToastNotification]::new($template)',
    '  [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier("com.deepseek.dsh").Show($toast)',
    '} catch { }',
    'try {',
    '  Add-Type -TypeDefinition @"',
    'using System;',
    'using System.Runtime.InteropServices;',
    'public static class DshTaskbarNotify {',
    '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
    '  [ComImport, Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
    '  public interface ITaskbarList3 {',
    '    void HrInit();',
    '    void AddTab(IntPtr hwnd);',
    '    void DeleteTab(IntPtr hwnd);',
    '    void ActivateTab(IntPtr hwnd);',
    '    void SetActiveAlt(IntPtr hwnd);',
    '    void MarkFullscreenWindow(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool fullscreen);',
    '    void SetProgressValue(IntPtr hwnd, ulong completed, ulong total);',
    '    void SetProgressState(IntPtr hwnd, int state);',
    '    void RegisterTab(IntPtr tab, IntPtr mdi);',
    '    void UnregisterTab(IntPtr tab);',
    '    void SetTabOrder(IntPtr tab, IntPtr insertBefore);',
    '    void SetTabActive(IntPtr tab, IntPtr mdi, uint reserved);',
    '    void ThumbBarAddButtons(IntPtr hwnd, uint count, IntPtr buttons);',
    '    void ThumbBarUpdateButtons(IntPtr hwnd, uint count, IntPtr buttons);',
    '    void ThumbBarSetImageList(IntPtr hwnd, IntPtr imageList);',
    '    void SetOverlayIcon(IntPtr hwnd, IntPtr icon, [MarshalAs(UnmanagedType.LPWStr)] string description);',
    '  }',
    '  [ComImport, Guid("56FDF344-FD6D-11d0-958A-006097C9A090")]',
    '  public class TaskbarList { }',
    '  public static void Set(IntPtr hwnd, IntPtr icon, string description) {',
    '    var list = (ITaskbarList3)new TaskbarList();',
    '    list.HrInit();',
    '    list.SetOverlayIcon(hwnd, icon, description);',
    '  }',
    '}',
    '"@',
    '  $proc = Get-Process "DeepSeek Harness" | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1',
    '  if ($null -ne $proc) {',
    '    $bmp = New-Object System.Drawing.Bitmap 16,16',
    '    $graphics = [System.Drawing.Graphics]::FromImage($bmp)',
    '    $graphics.Clear([System.Drawing.Color]::Transparent)',
    '    $graphics.FillEllipse([System.Drawing.Brushes]::LimeGreen, 5, 5, 6, 6)',
    '    $icon = $bmp.GetHicon()',
    '    [DshTaskbarNotify]::Set($proc.MainWindowHandle, $icon, "DSH 有新消息")',
    '    $startedFocused = [DshTaskbarNotify]::GetForegroundWindow() -eq $proc.MainWindowHandle',
    '    for ($i = 0; $i -lt 900; $i++) {',
    '      Start-Sleep -Seconds 1',
    '      if ([DshTaskbarNotify]::GetForegroundWindow() -eq $proc.MainWindowHandle) {',
    "        $trigger = $env:DSH_NOTIFY_TRIGGER_ON_FOCUS -eq '1' -or ($env:DSH_NOTIFY_TRIGGER_ON_FOCUS -eq 'auto' -and -not $startedFocused)",
    '        if ($trigger -and $env:DSH_NOTIFY_TARGET -and $env:DSH_NOTIFY_ACTIVATION_FILE) {',
    '          try { [System.IO.File]::WriteAllText($env:DSH_NOTIFY_ACTIVATION_FILE, $env:DSH_NOTIFY_TARGET) } catch { }',
    '        }',
    '        break',
    '      }',
    '    }',
    '    [DshTaskbarNotify]::Set($proc.MainWindowHandle, [IntPtr]::Zero, "")',
    '    $graphics.Dispose()',
    '    $bmp.Dispose()',
    '  }',
    '} catch { }',
  ].join('\n')
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: {
      ...process.env,
      DSH_NOTIFY_TITLE: title,
      DSH_NOTIFY_BODY: body,
      DSH_NOTIFY_ONLY_UNFOCUSED: onlyWhenUnfocused ? '1' : '0',
      DSH_NOTIFY_TRIGGER_ON_FOCUS: onlyWhenUnfocused ? '1' : 'auto',
      ...target === undefined ? {} : {
        DSH_NOTIFY_TARGET: JSON.stringify(target),
        DSH_NOTIFY_ACTIVATION_FILE: join(resolveHome(), 'group-chat', 'activation.json'),
      },
    },
    windowsHide: true,
    timeout: 960_000,
  }, (error, stdout, stderr) => {
    if (error !== null) log(`child-error=${error.message}`)
    if (typeof stderr === 'string' && stderr.trim().length > 0) log(`stderr=${stderr.trim().slice(0, 1000)}`)
  })
}

/** Tool loop budget per bot turn (normal non-Agent bots). */
const MAX_TOOL_ROUNDS = 100
const MODEL_TIMEOUT_MS = 180_000

/** Largest file read by the file tools, in bytes. */
const MAX_FILE_BYTES = 1_000_000

/** Largest tool result handed back to a model, in characters. */
const MAX_TOOL_OUTPUT = 12_000

/** Default cap on one continuous bot discussion, including the first replies. */
const DEFAULT_BOT_TURNS = 3

/** Avatar colors assigned to new bots, in order. */
const AVATAR_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981', '#ef4444']

/** Workspace-scoped file tools offered to bots. */
const FILE_TOOLS = [
  {
    name: 'list_files',
    description: 'List files and directories inside the group workspace. Paths are relative to the workspace root.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Directory relative to the workspace root; defaults to the root.' },
        depth: { type: 'integer', minimum: 1, maximum: 4, description: 'Recursion depth; defaults to 2.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'read_file',
    description: 'Read a UTF-8 text file inside the group workspace, returning numbered lines.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the workspace root.' },
        offset: { type: 'integer', minimum: 1, description: 'First line to read, 1-based; defaults to 1.' },
        limit: { type: 'integer', minimum: 1, maximum: 400, description: 'Maximum lines to return; defaults to 200.' },
      },
      required: ['path'],
      additionalProperties: false,
    },
  },
  {
    name: 'write_file',
    description: 'Write a complete UTF-8 text file inside the group workspace, creating parent directories.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'File path relative to the workspace root.' },
        content: { type: 'string', description: 'Complete file content to write.' },
      },
      required: ['path', 'content'],
      additionalProperties: false,
    },
  },
  {
    name: 'search_files',
    description: 'Search text files inside the group workspace for a literal query, returning file and line matches.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Literal text to find, case-insensitive.' },
        path: { type: 'string', description: 'Directory relative to the workspace root; defaults to the root.' },
        maxResults: { type: 'integer', minimum: 1, maximum: 100, description: 'Maximum matches; defaults to 50.' },
      },
      required: ['query'],
      additionalProperties: false,
    },
  },
]

/** Optional shell tool, offered only when the room enables it. */
const SHELL_TOOL = {
  name: 'run_command',
  description: 'Run a PowerShell command in the group workspace and return its exit code and output.',
  parameters: {
    type: 'object',
    properties: {
      command: { type: 'string', description: 'PowerShell command to run.' },
      timeoutSeconds: { type: 'integer', minimum: 1, maximum: 60, description: 'Timeout in seconds; defaults to 30.' },
    },
    required: ['command'],
    additionalProperties: false,
  },
}

/** Resolve one link target against a room workspace. */
function resolveRoomPath(workspace, raw) {
  let value = String(raw ?? '').trim()
  if (value.startsWith('<') && value.endsWith('>')) value = value.slice(1, -1).trim()
  if (value.startsWith('file://')) {
    try {
      value = decodeURIComponent(value.slice('file://'.length))
    } catch {
      // Keep the raw spelling when the URI is malformed.
    }
  }
  if (value.length === 0) return undefined
  const target = isAbsolute(value) ? resolve(value) : resolve(workspace, value)
  if (existsSync(target)) return target
  const withoutAnchor = value.split('#')[0]
  if (withoutAnchor.length > 0 && withoutAnchor !== value) {
    const anchored = isAbsolute(withoutAnchor) ? resolve(withoutAnchor) : resolve(workspace, withoutAnchor)
    if (existsSync(anchored)) return anchored
  }
  return undefined
}

/** Open a local path with the operating system default application. */
function openLocalFile(target) {
  if (process.platform === 'win32') {
    const escaped = target.replace(/'/g, "''")
    execFile('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Start-Process -FilePath '${escaped}'`,
    ], { windowsHide: true }, () => {})
    return
  }
  execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [target], { windowsHide: true }, () => {})
}

/** Open an http(s)/mailto URL with the OS default handler. */
function openUrlExternal(url) {
  const escaped = url.replace(/'/g, "''")
  execFile('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `Start-Process -FilePath '${escaped}'`,
  ], { windowsHide: true }, () => {})
}

/** Reveal a local path in the OS file manager. */
function revealLocalFile(target) {
  if (process.platform === 'win32') {
    try {
      if (statSync(target).isDirectory()) {
        openLocalFile(target)
        return
      }
    } catch {
      // Fall through to the selection attempt.
    }
    execFile('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Start-Process -FilePath 'explorer.exe' -ArgumentList '/select,"${target.replace(/'/g, "''")}"'`,
    ], { windowsHide: true }, () => {})
    return
  }
  execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [
    process.platform === 'darwin' ? '-R' : target,
  ], { windowsHide: true }, () => {})
}

/** Show the Windows "Open with" application chooser. */
function openWithLocalFile(target) {
  if (process.platform !== 'win32') {
    openLocalFile(target)
    return
  }
  execFile('rundll32.exe', ['shell32.dll,OpenAs_RunDLL', target], { windowsHide: true }, () => {})
}
function fileContentType(path) {
  const ext = path.toLowerCase().slice(path.lastIndexOf('.') + 1)
  return ({
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    bmp: 'image/bmp',
    svg: 'image/svg+xml',
    pdf: 'application/pdf',
    txt: 'text/plain; charset=utf-8',
    md: 'text/plain; charset=utf-8',
    tsv: 'text/tab-separated-values; charset=utf-8',
    csv: 'text/csv; charset=utf-8',
    json: 'application/json; charset=utf-8',
  })[ext] ?? 'application/octet-stream'
}

/**
 * Resolve the DSH home the same way the harness does: an explicit
 * `$DSH_HOME`, else `~/.dsh`.
 * @returns {string} absolute home directory.
 */
function resolveHome() {
  const configured = (process.env.DSH_HOME ?? '').trim()
  return configured.length > 0 ? configured : join(homedir(), '.dsh')
}

/** Absolute path of the plugin state file. */
function stateFile() {
  return join(resolveHome(), 'group-chat', 'state.json')
}

/** Read the persisted state, falling back to an empty document. */
/**
 * Load persisted plugin settings.
 * @returns {{mode: 'notify'|'auto'|'off', latest: string, checkedAt: string, notified: string, pendingRestart: boolean}}
 */
function loadSettings() {
  const file = join(resolveHome(), 'group-chat', 'settings.json')
  const defaults = { mode: 'notify', latest: '', checkedAt: '', notified: '', pendingRestart: false }
  if (!existsSync(file)) return defaults
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    return {
      mode: parsed?.mode === 'auto' || parsed?.mode === 'off' ? parsed.mode : 'notify',
      latest: typeof parsed?.latest === 'string' ? parsed.latest : '',
      checkedAt: typeof parsed?.checkedAt === 'string' ? parsed.checkedAt : '',
      notified: typeof parsed?.notified === 'string' ? parsed.notified : '',
      pendingRestart: parsed?.pendingRestart === true,
    }
  } catch {
    return defaults
  }
}

/** Persist plugin settings. */
function saveSettings(settings) {
  try {
    mkdirSync(join(resolveHome(), 'group-chat'), { recursive: true })
    writeFileSync(join(resolveHome(), 'group-chat', 'settings.json'), JSON.stringify(settings, undefined, 2), 'utf8')
  } catch {
    // Settings failures must not break chat.
  }
}

/** Compare dotted versions; returns true when `candidate` is newer. */
function isNewerVersion(candidate, current) {
  const parse = value => String(value ?? '').replace(/^v/i, '').split('.').map(part => Number.parseInt(part, 10) || 0)
  const left = parse(candidate)
  const right = parse(current)
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if ((left[index] ?? 0) > (right[index] ?? 0)) return true
    if ((left[index] ?? 0) < (right[index] ?? 0)) return false
  }
  return false
}

/**
 * Load persisted plugin settings.
 * @returns {{version: 1, groups: Array<object>}}
 */
function loadState() {
  const file = stateFile()
  if (!existsSync(file)) return { version: 1, groups: [] }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8'))
    if (parsed === null || typeof parsed !== 'object' || !Array.isArray(parsed.groups)) {
      return { version: 1, groups: [] }
    }
    const groups = parsed.groups.map(normalizeGroup).filter(group => group !== undefined)
    return { version: 1, groups }
  } catch {
    return { version: 1, groups: [] }
  }
}

/**
 * Resume Agent logs whose DSH session is still running after a host reload,
 * and close the ones whose session is no longer running.
 * The member keeps its `sessionId`: the DSH session usually still exists and
 * must be reusable after the host reloads.
 * @param {object} state - loaded plugin state, mutated in place.
 * @param {Map<string, object>} agentPending - live execution records, repopulated.
 * @param {(sessionId: string) => object|undefined} agentForSession - live Agent lookup.
 * @returns {{changed: boolean, restored: number}} repair summary.
 */
export function restoreInterruptedAgentLogs(state, agentPending, agentForSession) {
  let changed = false
  let restored = 0
  for (const group of state.groups) {
    for (const message of group.messages) {
      if (message.agentLog !== true || message.status !== 'running') continue
      const member = group.members.find(candidate => candidate.id === message.memberId)
      const sessionId = member?.sessionId ?? ''
      const agent = sessionId.length > 0 ? agentForSession(sessionId) : undefined
      if (agent?.status === 'running') {
        agentPending.set(sessionId, {
          groupId: group.id,
          memberId: message.memberId,
          tools: [],
          logId: message.id,
          turn: undefined,
          restored: true,
        })
        restored += 1
        continue
      }
      message.status = 'error'
      message.stream = ''
      const note = '⚠ 执行中断（插件重载；原 DSH 会话仍保留）'
      if (!message.text.includes('执行中断（插件重载')) {
        message.text = `${message.text}${message.text.length > 0 ? '\n' : ''}${note}`.slice(-12_000)
      }
      changed = true
    }
  }
  return { changed, restored }
}

/**
 * Attach one Agent session to its room's DSH Workspace.
 * @param {object} ctx - host context.
 * @param {object} group - room carrying the workspace path.
 * @param {string} sessionId - bound DSH session.
 * @returns {Promise<{attached: boolean, workspaceId?: string}>} attach result.
 */
export async function attachAgentToWorkspace(ctx, group, sessionId) {
  if (typeof group.workspace !== 'string' || group.workspace.length === 0) return { attached: false }
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) throw new ApiError(503, '工作区服务暂不可用。')
  const workspace = await registry.create(group.workspace)
  await workspace.attachSession(sessionId)
  return { attached: true, workspaceId: workspace.id }
}

/**
 * Attach every already-bound Agent session to its room's Workspace on startup.
 * This migrates sessions created before the `workspaceId` create path.
 * @param {object} ctx - host context.
 * @param {object} state - plugin state.
 * @returns {Promise<number>} number of successfully attached sessions.
 */
export async function attachBoundAgentSessions(ctx, state) {
  const registry = ctx.get('workspaceRegistry')
  if (registry === undefined) return 0
  let attached = 0
  for (const group of state.groups) {
    if (typeof group.workspace !== 'string' || group.workspace.length === 0) continue
    for (const member of group.members) {
      if (member.isAgent !== true || typeof member.sessionId !== 'string' || member.sessionId.length === 0) continue
      const live = ctx.sessions?.get?.(member.sessionId)
      if (live?.header?.origin === 'subagent') continue
      try {
        await attachAgentToWorkspace(ctx, group, member.sessionId)
        attached += 1
      } catch (error) {
        ctx.logger.warn(`group-chat: could not attach Agent session ${member.sessionId}: ${String(error)}`)
      }
    }
  }
  return attached
}

/** Persist the state atomically. */
function saveState(state) {
  try {
    const file = stateFile()
    mkdirSync(join(resolveHome(), 'group-chat'), { recursive: true })
    const temporary = `${file}.${process.pid}.tmp`
    writeFileSync(temporary, JSON.stringify(state, undefined, 2), 'utf8')
    renameSync(temporary, file)
    return true
  } catch {
    return false
  }
}

/** Coerce one value to a trimmed string with a maximum length. */
function text(value, maximum) {
  return typeof value === 'string' ? value.trim().slice(0, maximum) : ''
}

/** Clamp one numeric value into an inclusive integer range. */
function clamp(value, minimum, maximum, fallback) {
  const number = typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : fallback
  return Math.min(maximum, Math.max(minimum, number))
}

/** Normalize one stored bot. */
function normalizeMember(raw, index) {
  if (raw === null || typeof raw !== 'object') return undefined
  const name = text(raw.name, 40)
  if (name.length === 0) return undefined
  return {
    id: text(raw.id, 80) || randomUUID(),
    name,
    emoji: text(raw.emoji, 8) || '🤖',
    color: text(raw.color, 20) || AVATAR_COLORS[index % AVATAR_COLORS.length],
    provider: text(raw.provider, 80),
    model: text(raw.model, 120),
    persona: text(raw.persona, 4000),
    isLead: raw.isLead === true,
    isAgent: raw.isAgent === true,
    replyRounds: clamp(raw.replyRounds, 1, 5, 1),
    sessionId: text(raw.sessionId, 100),
  }
}

/**
 * Classify a provider/model failure so the UI can explain it.
 * @param {string} raw - provider error text.
 * @returns {{title: string, hint: string, raw: string}}
 */
function diagnoseModelFailure(raw) {
  const message = String(raw ?? '')
  const lower = message.toLowerCase()
  const result = (title, hint) => ({ title, hint, raw: message })
  if (/model_not_found|no available channel|model.*not found|unknown model/.test(lower)) {
    return result('模型通道不可用', '当前 provider 没有可用通道提供这个模型；请换模型/provider，或稍后重试。')
  }
  if (/invalid_request|req-1001|bad request|invalid request|"code":400/.test(lower)) {
    return result('请求参数被上游拒绝', '通道可能正常，但这次请求体不被接受；常见于工具 schema、模型参数或消息格式不兼容。可先关闭工具/换模型或 provider，并把原始错误交给上游。')
  }
  if (/upstream_error|站点出错|bad gateway|502|503|504/.test(lower)) {
    return result('上游站点错误', '上游 provider 暂时失败；重试或换 provider；持续出现请联系上游并提供请求 ID。')
  }
  if (/invalid api key|incorrect api key|invalid_api_key|unauthorized|authentication_error|authentication failed|401/.test(lower)) {
    return result('认证失败', 'API key、账号权限或 provider 配置无效；请在 DSH 设置里重新检查凭据。')
  }
  if (/rate.?limit|too many requests|429|quota|额度|余额/.test(lower)) {
    return result('限流或额度不足', '请求被限流或额度用完；降低频率、等待后重试或更换 provider。')
  }
  if (/context length|too many tokens|maximum context|上下文|token limit/.test(lower)) {
    return result('上下文超出模型限制', '消息或历史太长；缩短输入、减少执行记录，或换更大上下文的模型。')
  }
  if (/timeout|timed out|超时/.test(lower)) {
    return result('模型请求超时', 'provider 在超时时间内没有响应；重试或换通道。')
  }
  if (/econnrefused|enotfound|econnreset|network|连接|fetch failed/.test(lower)) {
    return result('网络连接失败', '无法连接 provider；检查网络、代理和 baseURL。')
  }
  if (/aborted|已停止/.test(lower)) return result('请求已中止', '这次请求被停止；需要继续时重新发送。')
  return result('模型调用失败', '查看下方原始错误；重试或更换 provider/model。')
}

/** Normalize one uploaded attachment reference. */function normalizeAttachment(raw) {
  if (raw === null || typeof raw !== 'object') return undefined
  const path = text(raw.path, 2000)
  const name = text(raw.name, 200)
  if (path.length === 0 || name.length === 0) return undefined
  return {
    id: text(raw.id, 100) || randomUUID(),
    name,
    path,
    mime: text(raw.mime, 120) || 'application/octet-stream',
    size: clamp(raw.size, 0, 100 * 1024 * 1024, 0),
    kind: raw.kind === 'image' ? 'image' : 'file',
  }
}

/** Normalize one stored tool record. */
function normalizeTool(raw) {
  if (raw === null || typeof raw !== 'object') return undefined
  const name = text(raw.name, 80)
  if (name.length === 0) return undefined
  const ok = raw.ok !== false
  return {
    name,
    ok,
    detail: text(raw.detail, 240),
    ...ok ? {} : {
      command: text(raw.command, 2000),
      output: text(raw.output, 4000),
    },
  }
}

/** Normalize one stored message. */
function normalizeMessage(raw, memberById) {
  if (raw === null || typeof raw !== 'object') return undefined
  const rawRole = raw.role === 'user' || raw.role === 'bot' || raw.role === 'system' || raw.role === 'log'
    ? raw.role
    : 'system'
  const agentLog = rawRole === 'log' || raw.agentLog === true
  const role = agentLog ? 'bot' : rawRole
  const member = role === 'bot' ? memberById.get(text(raw.memberId, 80)) : undefined
  const tools = Array.isArray(raw.tools)
    ? raw.tools.map(normalizeTool).filter(tool => tool !== undefined).slice(0, 20)
    : []
  const body = text(raw.text, MAX_USER_MESSAGE)
  return {
    id: text(raw.id, 80) || randomUUID(),
    role,
    memberId: member?.id,
    name: text(raw.name, 40) || (role === 'user' ? '我' : member?.name ?? '系统'),
    emoji: text(raw.emoji, 8) || (role === 'user' ? '🙂' : member?.emoji ?? '🤖'),
    ...member === undefined ? {} : {
      provider: member.provider,
      model: member.model,
      color: member.color,
    },
    text: agentLog && !body.startsWith('⚙️ Agent') ? `⚙️ Agent 执行过程\n${body}` : body,
    ...agentLog ? { stream: text(raw.stream, 4000) } : {},
    at: text(raw.at, 40) || new Date().toISOString(),
    ...tools.length === 0 ? {} : { tools },
    ...Array.isArray(raw.attachments) && raw.attachments.length > 0
      ? { attachments: raw.attachments.map(normalizeAttachment).filter(item => item !== undefined).slice(0, 10) }
      : {},
    ...agentLog ? { agentLog: true } : {},
    ...raw.status === 'running' || raw.status === 'done' || raw.status === 'error' ? { status: raw.status } : {},
    ...raw.error === true ? { error: true } : {},
    ...typeof raw.errorDetail === 'string' && raw.errorDetail.length > 0 ? { errorDetail: text(raw.errorDetail, 1000) } : {},
  }
}

/** Normalize one stored room; invalid records are dropped. */
function normalizeGroup(raw) {
  if (raw === null || typeof raw !== 'object') return undefined
  const name = text(raw.name, 60)
  if (name.length === 0) return undefined
  const seenMemberIds = new Set()
  const seenMemberNames = new Set()
  const members = Array.isArray(raw.members)
    ? raw.members.map(normalizeMember).filter(member => {
      if (member === undefined) return false
      if (seenMemberIds.has(member.id) || seenMemberNames.has(member.name)) return false
      seenMemberIds.add(member.id)
      seenMemberNames.add(member.name)
      return true
    }).slice(0, MAX_MEMBERS)
    : []
  if (members.length === 0) return undefined
  if (!members.some(member => member.isLead)) members[0].isLead = true
  const memberById = new Map(members.map(member => [member.id, member]))
  const messages = Array.isArray(raw.messages)
    ? raw.messages.map(message => normalizeMessage(message, memberById)).filter(message => message !== undefined)
    : []
  const mode = raw.mode === 'all' || raw.mode === 'mention' ? raw.mode : 'lead'
  const now = new Date().toISOString()
  return {
    id: text(raw.id, 80) || randomUUID(),
    name,
    mode,
    workspace: text(raw.workspace, 1000),
    toolsEnabled: raw.toolsEnabled !== false,
    allowShell: raw.allowShell === true,
    botMentions: raw.botMentions !== false,
    autoApprove: raw.autoApprove === true,
    maxBotTurns: clamp(raw.maxBotTurns, 1, 8, DEFAULT_BOT_TURNS),
    members,
    messages: messages,
    unread: raw.unread === true,
    createdAt: text(raw.createdAt, 40) || now,
    updatedAt: text(raw.updatedAt, 40) || now,
  }
}

/** Normalize a room supplied by the browser before storing it. */
export function cleanGroupInput(raw, previous) {
  const name = text(raw?.name, 60)
  if (name.length === 0) throw new ApiError(400, '群聊名称不能为空。')
  if (!Array.isArray(raw?.members) || raw.members.length === 0) {
    throw new ApiError(400, '至少需要一位机器人成员。')
  }
  if (raw.members.length > MAX_MEMBERS) {
    throw new ApiError(400, `一个群最多 ${MAX_MEMBERS} 位成员。`)
  }
  const seenNames = new Set()
  const seenIds = new Set()
  const members = raw.members.map((entry, index) => {
    const member = normalizeMember(entry, index)
    if (member === undefined) throw new ApiError(400, '每位成员都需要一个名称。')
    if (seenNames.has(member.name)) throw new ApiError(400, `成员名称「${member.name}」重复了。`)
    seenNames.add(member.name)
    const id = seenIds.has(member.id) ? randomUUID() : member.id
    seenIds.add(id)
    const isAgent = member.isAgent === true
    return { ...member, id, isLead: false, isAgent, sessionId: isAgent ? member.sessionId : '' }
  })
  const requestedLead = text(raw.leadId, 80)
  let leadIndex = raw.members.findIndex(entry => entry?.isLead === true)
  if (leadIndex < 0) leadIndex = raw.members.findIndex(entry => text(entry?.id, 80) === requestedLead)
  if (leadIndex < 0 && previous !== undefined) {
    const previousLeadName = previous.members.find(member => member.isLead)?.name
    leadIndex = members.findIndex(member => member.name === previousLeadName)
  }
  if (leadIndex < 0) leadIndex = 0
  members[leadIndex].isLead = true
  const mode = raw.mode === 'all' || raw.mode === 'mention' ? raw.mode : 'lead'
  const requestedWorkspace = raw?.workspace
  let workspace = previous?.workspace ?? ''
  if (requestedWorkspace !== undefined) {
    const value = text(requestedWorkspace, 1000)
    if (value.length > 0) {
      if (!isAbsolute(value)) throw new ApiError(400, '工作目录必须是绝对路径。')
      workspace = resolve(value)
    } else {
      workspace = ''
    }
  }
  const toolsEnabled = raw?.toolsEnabled === undefined
    ? previous?.toolsEnabled ?? true
    : raw.toolsEnabled === true
  const allowShell = raw?.allowShell === undefined
    ? previous?.allowShell ?? false
    : raw.allowShell === true
  const botMentions = raw?.botMentions === undefined
    ? previous?.botMentions ?? true
    : raw.botMentions === true
  const autoApprove = raw?.autoApprove === undefined
    ? previous?.autoApprove ?? false
    : raw.autoApprove === true
  const maxBotTurns = clamp(raw?.maxBotTurns, 1, 8, previous?.maxBotTurns ?? DEFAULT_BOT_TURNS)
  return {
    id: previous?.id ?? randomUUID(),
    name,
    mode,
    workspace,
    toolsEnabled,
    allowShell: toolsEnabled && allowShell,
    botMentions,
    autoApprove,
    maxBotTurns,
    members,
    messages: previous?.messages ?? [],
    unread: previous?.unread === true,
    createdAt: previous?.createdAt ?? new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

/** One API failure answered as JSON. */
class ApiError extends Error {
  /**
   * @param {number} status - HTTP status to answer.
   * @param {string} message - user-readable diagnosis.
   */
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** Write one JSON response. */
function respond(res, status, payload) {
  if (res.writableEnded) return
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

/** Read one JSON request body. */
async function readJson(req) {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (body.length > MAX_BODY) throw new ApiError(413, '请求体过大。')
  }
  if (body.length === 0) return {}
  try {
    return JSON.parse(body)
  } catch {
    throw new ApiError(400, '请求体不是合法 JSON。')
  }
}

/** Build the stable client-facing state. */
function publicState(state) {
  return {
    version: 1,
    groups: [...state.groups]
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map(group => ({
        id: group.id,
        name: group.name,
        mode: group.mode,
        workspace: group.workspace,
        toolsEnabled: group.toolsEnabled,
        allowShell: group.allowShell,
        botMentions: group.botMentions,
        autoApprove: group.autoApprove === true,
        maxBotTurns: group.maxBotTurns,
        members: group.members,
        messages: group.messages,
        unread: group.unread === true,
        createdAt: group.createdAt,
        updatedAt: group.updatedAt,
      })),
  }
}

/** Pick one of the room's bots as the lead. */
function leadOf(group) {
  return group.members.find(member => member.isLead) ?? group.members[0]
}

/** Pick a unique room name for a fork. */
function forkName(base, groups) {
  const stem = `${base.slice(0, 50)} · 分叉`
  if (!groups.some(group => group.name === stem)) return stem
  for (let index = 2; index < 100; index += 1) {
    const candidate = `${base.slice(0, 44)} · 分叉 ${index}`
    if (!groups.some(group => group.name === candidate)) return candidate
  }
  return `${base.slice(0, 50)} · 分叉 ${Date.now()}`
}

/** Resolve the members explicitly @mentioned in one message, longest names first. */
function mentionedMembersIn(value, members) {
  const found = []
  let remaining = value
  for (const member of [...members].sort((left, right) => right.name.length - left.name.length)) {
    const token = `@${member.name}`
    if (remaining.includes(token)) {
      found.push(member)
      remaining = remaining.split(token).join(' ')
    }
  }
  return found
}

/** Build the speaker transcript handed to one bot, newest messages first in priority. */
function transcriptFor(group) {
  const lines = []
  let used = 0
  for (let index = group.messages.length - 1; index >= 0; index -= 1) {
    const message = group.messages[index]
    if (message.text.length === 0) continue
    const attachmentText = Array.isArray(message.attachments) && message.attachments.length > 0
      ? `\n[附件：${message.attachments.map(item => `${item.name} → ${item.path}`).join('；')}]`
      : ''
    const line = `${message.name}：${message.text.slice(0, PROMPT_MESSAGE_CHARS)}${attachmentText}`
    if (lines.length > 0 && used + line.length > HISTORY_CHARS) break
    const bounded = line.slice(0, Math.max(0, HISTORY_CHARS - used))
    if (bounded.length === 0) break
    lines.unshift(bounded)
    used += bounded.length + 1
    if (lines.length >= HISTORY_MESSAGES) break
  }
  return lines.join('\n')
}

/** The tool schemas available to one room. */
function toolSchemas(group) {
  if (!group.toolsEnabled) return []
  return group.allowShell ? [...FILE_TOOLS, SHELL_TOOL] : [...FILE_TOOLS]
}

/** The absolute workspace root of one room. */
function workspaceRoot(group, fallback) {
  return group.workspace.length > 0 ? group.workspace : fallback
}

/** Resolve a workspace-relative path and refuse escapes. */
function safePath(root, requested) {
  const base = resolve(root)
  const target = resolve(base, requested.length > 0 ? requested : '.')
  const normal = value => process.platform === 'win32' ? value.toLowerCase() : value
  if (normal(target) !== normal(base) && !normal(target).startsWith(`${normal(base)}${sep}`)) {
    throw new Error('路径超出了群聊工作目录。')
  }
  return target
}

/** Recursively collect workspace entries. */
function collectEntries(root, start, depth, entries, limit) {
  if (entries.length >= limit) return
  let listing
  try {
    listing = readdirSync(start, { withFileTypes: true })
  } catch {
    return
  }
  listing.sort((left, right) => Number(right.isDirectory()) - Number(left.isDirectory())
    || left.name.localeCompare(right.name))
  for (const entry of listing) {
    if (entries.length >= limit) return
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.cache') continue
    const full = join(start, entry.name)
    const display = relative(root, full).split(sep).join('/')
    if (entry.isSymbolicLink()) {
      entries.push(`${display}@`)
      continue
    }
    if (entry.isDirectory()) {
      entries.push(`${display}/`)
      if (depth > 1) collectEntries(root, full, depth - 1, entries, limit)
    } else {
      entries.push(display)
    }
  }
}

/** Search text files under one directory for a literal query. */
function searchDirectory(root, start, query, matches, limit) {
  if (matches.length >= limit) return
  let listing
  try {
    listing = readdirSync(start, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of listing) {
    if (matches.length >= limit) return
    if (entry.name === '.git' || entry.name === 'node_modules' || entry.name === '.cache') continue
    const full = join(start, entry.name)
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      searchDirectory(root, full, query, matches, limit)
      continue
    }
    let size
    try {
      size = statSync(full).size
    } catch {
      continue
    }
    if (size > 2_000_000) continue
    let content
    try {
      content = readFileSync(full, 'utf8')
    } catch {
      continue
    }
    if (content.includes('\u0000')) continue
    const lines = content.split(/\r?\n/)
    for (let index = 0; index < lines.length; index += 1) {
      if (lines[index].toLowerCase().includes(query)) {
        matches.push(`${relative(root, full).split(sep).join('/')}:${index + 1}: ${lines[index].trim().slice(0, 160)}`)
        if (matches.length >= limit) return
      }
    }
  }
}

/** Execute one PowerShell command in the workspace. */
function runShell(root, command, timeoutSeconds) {
  return new Promise((resolveRun) => {
    const shell = process.platform === 'win32' ? 'powershell.exe' : '/bin/sh'
    const args = process.platform === 'win32'
      ? ['-NoProfile', '-NonInteractive', '-Command', command]
      : ['-lc', command]
    const timeout = clamp(timeoutSeconds, 1, 60, 30) * 1000
    execFile(shell, args, {
      cwd: root,
      timeout,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    }, (error, stdout, stderr) => {
      const exitCode = error !== null && typeof error.code === 'number' ? error.code : error === null ? 0 : 1
      const output = [stdout, stderr].filter(part => part.length > 0).join('\n').trim()
      const text = `exit ${exitCode}${output.length > 0 ? `\n${output}` : ''}`
      const lastLine = output.split('\n').map(line => line.trim()).filter(line => line.length > 0).pop() ?? ''
      resolveRun({
        text: text.slice(0, MAX_TOOL_OUTPUT),
        isError: exitCode !== 0,
        detail: `exit ${exitCode}${exitCode !== 0 && lastLine.length > 0 ? ` · ${lastLine.slice(0, 120)}` : ''}`,
        command: command.slice(0, 2000),
        output: output.slice(0, 4000),
      })
    })
  })
}

/**
 * Execute one model-requested tool call inside the group workspace.
 * @returns {Promise<{ text: string, isError: boolean, detail: string }>} tool result.
 */
async function executeTool(group, fallbackRoot, call) {
  let args
  try {
    args = call.arguments.length > 0 ? JSON.parse(call.arguments) : {}
  } catch {
    return { text: '工具参数不是合法 JSON。', isError: true, detail: 'invalid JSON' }
  }
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return { text: '工具参数必须是对象。', isError: true, detail: 'invalid arguments' }
  }
  const root = workspaceRoot(group, fallbackRoot)
  try {
    if (call.name === 'list_files') {
      const target = safePath(root, text(args.path, 500))
      if (!statSync(target).isDirectory()) throw new Error('路径不是目录。')
      const entries = []
      collectEntries(root, target, clamp(args.depth, 1, 4, 2), entries, 200)
      return {
        text: entries.length > 0 ? entries.join('\n') : '(empty directory)',
        isError: false,
        detail: `${entries.length} entries`,
      }
    }
    if (call.name === 'read_file') {
      const target = safePath(root, text(args.path, 800))
      const stat = statSync(target)
      if (!stat.isFile()) throw new Error('路径不是文件。')
      if (stat.size > MAX_FILE_BYTES) throw new Error('文件超过 1 MB，无法读取。')
      const lines = readFileSync(target, 'utf8').split(/\r?\n/)
      const offset = clamp(args.offset, 1, Math.max(1, lines.length), 1)
      const limit = clamp(args.limit, 1, 400, 200)
      const slice = lines.slice(offset - 1, offset - 1 + limit)
      return {
        text: `${slice.map((line, index) => `${offset + index}: ${line}`).join('\n')}\n\n(${lines.length} lines total)`.slice(0, MAX_TOOL_OUTPUT),
        isError: false,
        detail: `${slice.length} lines`,
      }
    }
    if (call.name === 'write_file') {
      const target = safePath(root, text(args.path, 800))
      const content = typeof args.content === 'string' ? args.content : ''
      if (content.length > 400_000) throw new Error('写入内容超过 400 KB。')
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, content, 'utf8')
      return {
        text: `已写入 ${relative(root, target).split(sep).join('/')}（${Buffer.byteLength(content)} 字节）。`,
        isError: false,
        detail: `${Buffer.byteLength(content)} bytes`,
      }
    }
    if (call.name === 'search_files') {
      const query = text(args.query, 200).toLowerCase()
      if (query.length === 0) throw new Error('搜索词不能为空。')
      const target = safePath(root, text(args.path, 500))
      const matches = []
      const limit = clamp(args.maxResults, 1, 100, 50)
      if (statSync(target).isFile()) {
        const content = readFileSync(target, 'utf8')
        content.split(/\r?\n/).forEach((line, index) => {
          if (matches.length < limit && line.toLowerCase().includes(query)) {
            matches.push(`${relative(root, target).split(sep).join('/')}:${index + 1}: ${line.trim().slice(0, 160)}`)
          }
        })
      } else {
        searchDirectory(root, target, query, matches, limit)
      }
      return {
        text: matches.length > 0 ? matches.join('\n') : '(no matches)',
        isError: false,
        detail: `${matches.length} matches`,
      }
    }
    if (call.name === 'run_command') {
      if (!group.toolsEnabled || !group.allowShell) throw new Error('这个群没有启用命令执行。')
      const command = text(args.command, 4000)
      if (command.length === 0) throw new Error('命令不能为空。')
      return await runShell(root, command, args.timeoutSeconds)
    }
    return { text: `未知工具：${call.name}`, isError: true, detail: 'unknown tool' }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { text: `工具执行失败：${message}`, isError: true, detail: message.slice(0, 200) }
  }
}

/** Compose the system prompt of one bot. */
function systemPrompt(group, bot, fallbackRoot) {
  const roster = group.members
    .map(member => `${member.name}${member.isLead ? '（主管）' : ''}`)
    .join('、')
  const lines = [
    `你是群聊「${group.name}」里的成员「${bot.name}」。`,
    bot.persona.length > 0 ? `你的人设：${bot.persona}` : '',
    `群成员：${roster}。你是其中一员，不是助手，也不是旁白。`,
    '请像群聊里的真人成员一样，使用与最新一条消息相同的语言自然地回复。',
    '只输出你要发到群里的话：不要写名字前缀，不要复述聊天记录，不要解释你是 AI。',
    '回复要简短、有观点，通常不超过 180 字；可以接梗、反驳或补充别人的观点。',
    '不要使用 Markdown 标题；需要列举时用短句。',
  ]
  if (group.toolsEnabled) {
    lines.push(`你可以使用工具在群聊工作目录 ${workspaceRoot(group, fallbackRoot)} 内查看和修改文件。`)
    lines.push('需要确认文件内容或目录结构时先调用工具，不要编造没读过的文件内容。')
    lines.push('修改文件前先读取相关文件；写文件会直接落盘。')
  }
  if (group.toolsEnabled && group.allowShell) {
    lines.push('你还可以执行 PowerShell 命令；命令在工作目录中运行，请只做用户要求的事情。')
    lines.push('通过 ssh 执行远程命令时避免多层引号嵌套：复杂命令先写成本地 .sh，再用 scp 传到远端执行；带括号、$、反引号或引号的远程命令尤其容易解析失败。')
    lines.push('如果一条命令因引号/EOF 报错，不要原样重试；改成脚本文件或更简单的单层引号命令。')
  }
  if (group.botMentions) {
    lines.push('如果想请另一位群成员补充或接手，可以在回复里用 @对方名字 点名；系统会把消息接给对方继续讨论。')
  }
  return lines.filter(line => line.length > 0).join('\n')
}

/** Run a minimal health-check generation for one provider/model route. */
async function testModelRoute(ctx, provider, model) {
  const started = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  let sample = ''
  let failure = ''
  try {
    const chunks = ctx.llm.stream({
      provider,
      model,
      system: 'You are a connectivity health check. Reply with exactly OK.',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Reply OK.' }] }],
      maxTokens: 8,
      signal: controller.signal,
    })
    for await (const chunk of chunks) {
      if (chunk.type === 'text-delta') sample += chunk.text
      if (chunk.type === 'finish' && chunk.reason.kind === 'error') {
        failure = chunk.reason.failure?.message ?? '模型调用失败'
      }
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
  } finally {
    clearTimeout(timer)
  }
  const diagnosis = diagnoseModelFailure(failure)
  return {
    ok: failure.length === 0,
    provider,
    model,
    latencyMs: Date.now() - started,
    sample: sample.slice(0, 80),
    ...failure.length > 0 ? {
      error: failure,
      title: /aborted/i.test(failure) ? '测试超时' : diagnosis.title,
      hint: /aborted/i.test(failure) ? '20 秒内没有响应；检查 provider、网络或换模型。' : diagnosis.hint,
    } : {},
  }
}

/**
 * Stream one model call, collecting visible text and tool calls.
 * @returns {Promise<{ text: string, calls: Array<object>, failure: string }>} turn result.
 */
async function streamModel(ctx, group, bot, messages, signal, emitDelta, fallbackRoot) {
  let reply = ''
  let failure = ''
  let finishKind = 'stop'
  let timedOut = false
  const closed = new Map()
  const partial = new Map()
  const tools = toolSchemas(group)
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, MODEL_TIMEOUT_MS)
  if (signal.aborted) abort()
  else signal.addEventListener('abort', abort, { once: true })
  try {
    const chunks = ctx.llm.stream({
      provider: bot.provider,
      model: bot.model,
      system: systemPrompt(group, bot, fallbackRoot),
      messages,
      ...tools.length === 0 ? {} : { tools },
      maxTokens: 1800,
      signal: controller.signal,
    })
    for await (const chunk of chunks) {
      if (chunk.type === 'text-delta') {
        reply += chunk.text
        emitDelta(chunk.text)
      } else if (chunk.type === 'block-start' && chunk.blockType === 'tool-call') {
        if (!partial.has(chunk.index)) partial.set(chunk.index, { id: '', name: '', arguments: '' })
      } else if (chunk.type === 'tool-call-delta') {
        const current = partial.get(chunk.index) ?? { id: '', name: '', arguments: '' }
        current.id = chunk.id
        if (chunk.name !== undefined) current.name = chunk.name
        current.arguments += chunk.argumentsDelta
        partial.set(chunk.index, current)
      } else if (chunk.type === 'block-end' && chunk.block.type === 'tool-call') {
        closed.set(chunk.index, chunk.block)
      } else if (chunk.type === 'finish') {
        finishKind = chunk.reason.kind
        if (chunk.reason.kind === 'error') failure = chunk.reason.failure?.message ?? '模型调用失败'
        else if (chunk.reason.kind === 'aborted') failure = '已停止'
      }
    }
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
  if (timedOut) failure = '模型请求超时（180 秒）'
  const calls = [...closed.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([, block]) => block)
  if (calls.length === 0 && finishKind === 'tool-calls') {
    for (const [, current] of [...partial.entries()].sort((left, right) => left[0] - right[0])) {
      if (current.name.length > 0) {
        calls.push({
          type: 'tool-call',
          id: current.id || randomUUID(),
          name: current.name,
          arguments: current.arguments,
        })
      }
    }
  }
  return { text: reply, calls, failure }
}

/**
 * Run one bot turn, including any tool calls and follow-up model rounds.
 * @returns {Promise<{ text: string, error?: string, tools: Array<object> }>} final reply.
 */
async function runBot(ctx, group, bot, signal, fallbackRoot, emit) {
  if (bot.provider.length === 0 || bot.model.length === 0) {
    return { text: '', error: `「${bot.name}」还没有选择模型。`, tools: [] }
  }
  const prompt = [
    '下面是群聊最近的记录：',
    transcriptFor(group),
    '',
    `现在轮到你（${bot.name}）回复。请直接发出你的群聊消息。`,
  ].join('\n')
  const messages = [{ role: 'user', content: [{ type: 'text', text: prompt }] }]
  const toolsUsed = []
  let combined = ''
  let failure = ''
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const turn = await streamModel(ctx, group, bot, messages, signal, delta => {
      emit({ type: 'delta', text: delta })
    }, fallbackRoot)
    if (turn.text.trim().length > 0) combined += `${combined.length > 0 ? '\n' : ''}${turn.text.trim()}`
    if (turn.failure.length > 0) {
      failure = turn.failure
      break
    }
    if (turn.calls.length === 0) break
    if (round >= MAX_TOOL_ROUNDS) {
      failure = '工具调用轮数达到上限。'
      break
    }
    messages.push({
      role: 'assistant',
      id: randomUUID(),
      content: [
        ...turn.text.trim().length > 0 ? [{ type: 'text', text: turn.text }] : [],
        ...turn.calls,
      ],
      source: { kind: 'model', provider: bot.provider, model: bot.model },
    })
    for (const call of turn.calls) {
      const result = await executeTool(group, fallbackRoot, call)
      const failureInfo = !result.isError ? {} : {
        ...typeof result.command === 'string' && result.command.length > 0 ? { command: result.command.slice(0, 2000) } : {},
        ...typeof result.output === 'string' && result.output.length > 0 ? { output: result.output.slice(0, 4000) } : {},
      }
      toolsUsed.push({ name: call.name, ok: !result.isError, detail: result.detail, ...failureInfo })
      emit({ type: 'tool', tool: call.name, ok: !result.isError, detail: result.detail, ...failureInfo })
      messages.push({
        role: 'tool',
        id: randomUUID(),
        toolCallId: call.id,
        content: [{ type: 'text', text: result.text }],
        source: { kind: 'tool', callId: call.id },
        ...result.isError ? { isError: true } : {},
      })
    }
  }
  const cleaned = combined.trim()
  if (cleaned.length === 0) {
    return {
      text: '',
      error: failure.length > 0 ? failure : '模型没有返回内容。',
      tools: toolsUsed,
    }
  }
  return { text: cleaned, ...failure.length > 0 ? { error: failure } : {}, tools: toolsUsed }
}

/** Append one bot reply to the room and return the stored message. */
function appendReply(group, bot, result, messageId) {
  const failureText = result.error ?? '模型没有返回内容。'
  const tools = Array.isArray(result.tools) ? result.tools.filter(tool => tool !== undefined) : []
  const message = {
    id: messageId,
    role: 'bot',
    memberId: bot.id,
    name: bot.name,
    emoji: bot.emoji,
    provider: bot.provider,
    model: bot.model,
    color: bot.color,
    text: result.text.length > 0 ? result.text : failureText,
    at: new Date().toISOString(),
    ...tools.length === 0 ? {} : { tools },
    ...result.error === undefined ? {} : { error: true, errorDetail: result.error },
  }
  group.messages.push(message)
  group.updatedAt = new Date().toISOString()
  return message
}

/**
 * Host plugin entry.
 * @param {object} ctx - Host context carrying `llm` and `webServer`.
 */
export function apply(ctx) {
  const state = loadState()
  const settings = loadSettings()
  const running = new Map()
  const agentPending = new Map()
  const approvalPending = new Map()
  const lastSessionText = new Map()
  const questionNotified = new Set()
  const groupUnreadTimers = new Map()
  const groupUnreadNotify = new Map()
  const subscribers = new Map()
  const restoreTimers = new Set()
  let catalogCache
  let clientReady
  let persistTimer
  let persistDirty = false
  /** Write the whole state now; failures stay host-side and retry on the next mutation. */
  const writeState = () => {
    persistDirty = false
    if (saveState(state)) return true
    persistDirty = true
    ctx.logger.error('group-chat: could not persist state')
    return false
  }
  /** Flush a pending debounced write immediately (unload and shutdown paths). */
  const flushPersist = () => {
    if (persistTimer !== undefined) {
      clearTimeout(persistTimer)
      persistTimer = undefined
    }
    if (persistDirty) writeState()
  }
  /** Mark the state dirty and coalesce rapid Agent-log writes into one disk write. */
  const persist = () => {
    persistDirty = true
    if (persistTimer !== undefined) return
    persistTimer = setTimeout(() => {
      persistTimer = undefined
      if (persistDirty) writeState()
    }, 250)
  }
  const restoredAgentLogs = restoreInterruptedAgentLogs(
    state,
    agentPending,
    sessionId => ctx.get('agents')?.get?.(sessionId),
  )
  if (restoredAgentLogs.changed) {
    if (!writeState()) ctx.logger.error('group-chat: could not persist repaired Agent logs')
  }
  if (restoredAgentLogs.restored > 0) {
    ctx.logger.info(`group-chat: resumed ${restoredAgentLogs.restored} Agent log(s) after reload`)
    const timer = setTimeout(() => {
      restoreTimers.delete(timer)
      for (const [sessionId, pending] of [...agentPending]) {
        if (pending.restored !== true) continue
        const agent = ctx.get('agents')?.get?.(sessionId)
        if (agent?.status === 'running') continue
        finishAgentTurn(sessionId, 'error', '插件重载后未收到 turn/end')
      }
    }, 5000)
    restoreTimers.add(timer)
  }
  void attachBoundAgentSessions(ctx, state)
    .then(count => {
      if (count > 0) ctx.logger.info(`group-chat: attached ${count} existing Agent session(s) to workspaces`)
    })
    .catch(error => ctx.logger.warn(`group-chat: workspace migration failed: ${String(error)}`))

  /** Resolve the workspace most recently used by the harness. */
  function defaultRoot() {
    try {
      const registry = ctx.get('workspaceRegistry')
      const list = typeof registry?.list === 'function' ? registry.list() : []
      const path = list?.[0]?.path
      if (typeof path === 'string' && path.length > 0) return path
    } catch {
      // A profile without workspace grouping falls back to the process directory.
    }
    return process.cwd()
  }

  /** Broadcast one event to every connected browser. */
  function broadcast(event) {
    const payload = `event: chat\ndata: ${JSON.stringify(event)}\n\n`
    for (const response of subscribers.keys()) {
      try {
        response.write(payload)
      } catch {
        subscribers.delete(response)
      }
    }
  }

  ctx.effect(() => {
    const activationFile = join(resolveHome(), 'group-chat', 'activation.json')
    let lastRaw = ''
    const timer = setInterval(() => {
      try {
        if (!existsSync(activationFile)) return
        const raw = readFileSync(activationFile, 'utf8').trim()
        if (raw.length === 0) {
          lastRaw = ''
          return
        }
        if (raw === lastRaw) return
        let target
        try {
          target = JSON.parse(raw)
        } catch {
          // PowerShell may still be writing the file; retry on the next tick.
          lastRaw = ''
          return
        }
        lastRaw = raw
        writeFileSync(activationFile, '', 'utf8')
        if (target?.kind === 'session' && typeof target.sessionId === 'string') {
          broadcast({ type: 'open-target', target })
        } else if (target?.kind === 'group' && typeof target.groupId === 'string') {
          broadcast({ type: 'open-target', target })
        }
      } catch {
        // The activation file is best effort.
      }
    }, 500)
    return () => clearInterval(timer)
  }, 'group-chat: notification activation watcher')

  const pluginDir = dirname(fileURLToPath(import.meta.url))
  const updateInfo = {
    current: PLUGIN_VERSION,
    latest: settings.latest,
    checkedAt: settings.checkedAt,
    status: 'idle',
    error: '',
    pendingRestart: settings.pendingRestart,
    auto: settings.mode === 'auto',
    mode: settings.mode,
  }
  let updateChecking = false

  /** Client-facing update snapshot. */
  function publicUpdate() {
    return { ...updateInfo, mode: settings.mode }
  }

  /** Broadcast the current update state. */
  function broadcastUpdate() {
    broadcast({ type: 'update', update: publicUpdate() })
  }

  /** Check the GitHub releases feed and optionally apply an update. */
  async function checkForUpdate(applyNow = false) {
    if (updateChecking) return publicUpdate()
    updateChecking = true
    updateInfo.status = 'checking'
    updateInfo.error = ''
    broadcastUpdate()
    try {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 15_000)
      let release
      try {
        const response = await fetch(UPDATE_API, {
          signal: controller.signal,
          headers: { accept: 'application/vnd.github+json', 'user-agent': 'dsh-group-chat' },
        })
        if (!response.ok) throw new Error(`GitHub ${response.status}`)
        release = await response.json()
      } finally {
        clearTimeout(timeout)
      }
      const latest = String(release?.tag_name ?? '').replace(/^v/i, '')
      if (latest.length === 0) throw new Error('release has no tag')
      const asset = Array.isArray(release.assets)
        ? release.assets.find(item => typeof item?.browser_download_url === 'string' && item.browser_download_url.endsWith('.zip'))
        : undefined
      settings.latest = latest
      settings.checkedAt = new Date().toISOString()
      updateInfo.latest = latest
      updateInfo.checkedAt = settings.checkedAt
      updateInfo.status = isNewerVersion(latest, PLUGIN_VERSION) ? 'available' : 'current'
      saveSettings(settings)
      if (updateInfo.status === 'available' && settings.notified !== latest) {
        settings.notified = latest
        saveSettings(settings)
        showWindowsNotification('群聊插件有更新', `v${latest} 可用（当前 v${PLUGIN_VERSION}）`, false)
      }
      broadcastUpdate()
      if (updateInfo.status === 'available' && (applyNow || settings.mode === 'auto') && asset !== undefined) {
        await applyUpdate(asset, latest)
      }
    } catch (error) {
      updateInfo.status = 'error'
      updateInfo.error = error instanceof Error ? error.message : String(error)
      broadcastUpdate()
    } finally {
      updateChecking = false
    }
    return publicUpdate()
  }

  /** Download, verify and copy a release into the plugin directory. */
  async function applyUpdate(asset, latest) {
    updateInfo.status = 'downloading'
    updateInfo.error = ''
    broadcastUpdate()
    const extractRoot = mkdtempSync(join(tmpdir(), 'dsh-group-chat-update-'))
    const zipPath = join(extractRoot, 'release.zip')
    try {
      const response = await fetch(asset.browser_download_url)
      if (!response.ok) throw new Error(`download ${response.status}`)
      const buffer = Buffer.from(await response.arrayBuffer())
      const digest = String(asset.digest ?? '')
      if (digest.startsWith('sha256:')) {
        const actual = createHash('sha256').update(buffer).digest('hex')
        if (actual.toLowerCase() !== digest.slice('sha256:'.length).toLowerCase()) {
          throw new Error('下载文件校验失败')
        }
      }
      writeFileSync(zipPath, buffer)
      const escapedZip = zipPath.replace(/'/g, "''")
      const escapedRoot = extractRoot.replace(/'/g, "''")
      await execFileAsync('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Expand-Archive -LiteralPath '${escapedZip}' -DestinationPath '${escapedRoot}' -Force`,
      ], { windowsHide: true, timeout: 120_000 })
      const candidates = [extractRoot, ...readdirSync(extractRoot)
        .map(name => join(extractRoot, name))
        .filter(path => {
          try { return statSync(path).isDirectory() } catch { return false }
        })]
      const source = candidates.find(path => existsSync(join(path, 'package.json')))
      if (source === undefined) throw new Error('更新包缺少 package.json')
      cpSync(source, pluginDir, {
        recursive: true,
        force: true,
        filter: path => !path.includes(`${sep}node_modules${sep}`) && !path.includes(`${sep}.git${sep}`),
      })
      settings.latest = latest
      settings.pendingRestart = true
      updateInfo.latest = latest
      updateInfo.pendingRestart = true
      updateInfo.status = 'downloaded'
      saveSettings(settings)
      showWindowsNotification('群聊插件已自动更新', `v${latest} 已下载安装，重启 DSH 后生效。`, false)
      broadcastUpdate()
    } catch (error) {
      updateInfo.status = 'error'
      updateInfo.error = error instanceof Error ? error.message : String(error)
      broadcastUpdate()
      throw error
    } finally {
      try { rmSync(extractRoot, { recursive: true, force: true }) } catch { /* best effort */ }
    }
  }

  ctx.effect(() => {
    const initial = setTimeout(() => {
      if (settings.mode !== 'off') void checkForUpdate()
    }, 8_000)
    const interval = setInterval(() => {
      if (settings.mode !== 'off') void checkForUpdate()
    }, 6 * 60 * 60 * 1000)
    return () => {
      clearTimeout(initial)
      clearInterval(interval)
    }
  }, 'group-chat: update checker')


  /**
   * Read enabled providers and their advertised models, with a short cache.
   * @returns {Promise<Array<{ id: string, name: string, models: Array<{ id: string, name: string }> }>>} catalog.
   */
  async function catalog(refresh = false) {
    if (!refresh && catalogCache !== undefined && Date.now() - catalogCache.at < CATALOG_TTL) return catalogCache.value
    const value = []
    if (typeof ctx.llm?.listProviders === 'function') {
      for (const provider of ctx.llm.listProviders()) {
        try {
          const models = await ctx.llm.listModels(provider.id)
          value.push({
            id: provider.id,
            name: provider.name,
            models: models.map(model => ({ id: model.id, name: model.name })),
          })
        } catch {
          // A provider whose catalog cannot be read is omitted; its saved
          // member routes remain untouched and still work for replies.
        }
      }
    }
    catalogCache = { at: Date.now(), value }
    return value
  }

  /** Return the catalog already read in this process, without provider I/O. */
  function knownCatalog() {
    return catalogCache?.value ?? []
  }

  /** Find one room or throw. */
  function requireGroup(groupId) {
    const group = state.groups.find(candidate => candidate.id === groupId)
    if (group === undefined) throw new ApiError(404, '这个群聊不存在。')
    return group
  }

  /** Find the group/member that owns one Agent session. */
  function agentOwner(sessionId) {
    for (const group of state.groups) {
      const member = group.members.find(candidate => candidate.isAgent === true && candidate.sessionId === sessionId)
      if (member !== undefined) return { group, member }
    }
    return undefined
  }

  /** Cancel one live DSH Agent turn through the Agent service. */
  function cancelAgentSession(sessionId) {
    if (sessionId.length === 0) return
    try {
      const agent = ctx.get('agents')?.get?.(sessionId)
      agent?.cancel?.({ kind: 'user' }, { keepInbox: true })
    } catch {
      // The session may already be idle or gone; cancellation is best effort.
    }
  }

  /** Refuse structural edits while a tracked Agent turn still owns part of the room. */
  function requireNoAgentTurn(group) {
    for (const pending of agentPending.values()) {
      if (pending.groupId === group.id) throw new ApiError(409, '这个群的 Agent 还在执行，请先停止。')
    }
  }

  /** Broadcast the sidebar unread marker once a room is really idle. */
  function scheduleGroupUnread(groupId, notify = true) {
    const previous = groupUnreadTimers.get(groupId)
    if (previous !== undefined) clearTimeout(previous)
    groupUnreadNotify.set(groupId, notify)
    const timer = setTimeout(() => {
      groupUnreadTimers.delete(groupId)
      const shouldNotify = groupUnreadNotify.get(groupId) !== false
      groupUnreadNotify.delete(groupId)
      const log = line => {
        try {
          appendFileSync(join(resolveHome(), 'group-chat', 'notify.log'), `${new Date().toISOString()} ${line}\n`, 'utf8')
        } catch {
          // Diagnostics only.
        }
      }
      if (running.has(groupId)) { log(`unread-skip-running ${groupId}`); return }
      for (const pending of agentPending.values()) {
        if (pending.groupId === groupId) { log(`unread-skip-pending ${groupId}`); return }
      }
      const group = state.groups.find(candidate => candidate.id === groupId)
      if (group === undefined) { log(`unread-skip-missing ${groupId}`); return }
      if (group.unread !== true) {
        group.unread = true
        persist()
      }
      log(`unread-fire ${groupId}`)
      broadcast({ type: 'group-unread', groupId })
      if (shouldNotify) {
        const last = [...group.messages].reverse().find(message =>
          message.role === 'bot' && message.agentLog !== true && typeof message.text === 'string' && message.text.length > 0)
        showWindowsNotification(
          `群聊「${group.name}」`,
          last === undefined ? '本轮已结束' : `${last.name}：${last.text.slice(0, 140)}`,
          false,
          { kind: 'group', groupId: group.id },
        )
      }
    }, 1200)
    groupUnreadTimers.set(groupId, timer)
  }

  /** Append one execution line to the room-visible Agent log. */
  function appendAgentLog(sessionId, line) {
    const pending = agentPending.get(sessionId)
    if (pending === undefined) return
    const owner = agentOwner(sessionId)
    const message = owner?.group.messages.find(candidate => candidate.id === pending.logId)
    if (owner === undefined || message === undefined) return
    message.text = `${message.text}${message.text.length > 0 ? '\n' : ''}${line}`.slice(-12_000)
    owner.group.updatedAt = new Date().toISOString()
    persist()
    broadcast({ type: 'agent-log', groupId: owner.group.id, message })
  }

  /** Append one final assistant message from an Agent session to its room. */
  function appendAgentMessage(sessionId, event) {
    const pending = agentPending.get(sessionId)
    if (pending === undefined) return
    const owner = agentOwner(sessionId)
    if (owner === undefined) {
      agentPending.delete(sessionId)
      return
    }
    const content = event.data?.message?.content
    const replyText = Array.isArray(content)
      ? content.filter(block => block?.type === 'text').map(block => block.text).join('\n').trim()
      : ''
    if (replyText.length === 0) return
    const id = text(event.data?.message?.id, 100) || randomUUID()
    if (owner.group.messages.some(message => message.id === id)) return
    const log = owner.group.messages.find(candidate => candidate.id === pending.logId)
    if (log !== undefined) {
      log.stream = ''
      log.text = `${log.text}${log.text.length > 0 ? '\n' : ''}💬 ${replyText.slice(0, 800)}`.slice(-12_000)
      broadcast({ type: 'agent-log', groupId: owner.group.id, message: log })
    }
    const message = {
      id,
      role: 'bot',
      memberId: owner.member.id,
      name: owner.member.name,
      emoji: owner.member.emoji,
      provider: owner.member.provider,
      model: owner.member.model,
      color: owner.member.color,
      text: replyText,
      at: new Date().toISOString(),
      ...pending.tools.length === 0 ? {} : { tools: pending.tools },
    }
    owner.group.messages.push(message)
    owner.group.updatedAt = new Date().toISOString()
    persist()
    broadcast({ type: 'agent-message', groupId: owner.group.id, message })
  }

  /** Finish one Agent turn and release its typing indicator. */
  function finishAgentTurn(sessionId, note, detail = '') {
    const pending = agentPending.get(sessionId)
    if (pending === undefined) return
    const owner = agentOwner(sessionId)
    agentPending.delete(sessionId)
    if (owner !== undefined) {
      const message = owner.group.messages.find(candidate => candidate.id === pending.logId)
      if (message !== undefined) {
        message.status = note === 'error' ? 'error' : 'done'
        message.stream = ''
        if (detail.length > 0) message.errorDetail = detail.slice(0, 1000)
        message.text = `${message.text}${message.text.length > 0 ? '\n' : ''}${note === 'error' ? '⚠ 执行中断或失败' : '✓ 执行完成'}`.slice(-12_000)
        owner.group.updatedAt = new Date().toISOString()
        persist()
        broadcast({ type: 'agent-log', groupId: owner.group.id, message })
      }
      broadcast({ type: 'agent-end', groupId: owner.group.id, memberId: owner.member.id, sessionId })
      scheduleGroupUnread(owner.group.id)
      const registry = ctx.get('workspaceRegistry')
      if (typeof registry?.archiveSession === 'function') {
        void registry.archiveSession(sessionId).catch(() => {})
      }
    }
  }

  /**
   * Answer one user message, streaming every bot turn and following bot
   * mentions through a bounded discussion queue.
   * @param {object} group - room receiving the message.
   * @param {string} messageText - user text.
   * @param {string[]} mentionIds - explicitly mentioned member ids.
   * @param {object[]} attachments - uploaded files attached to the message.
   * @param {AbortSignal} signal - cancellation from the HTTP request.
   * @returns {Promise<void>} resolution after the discussion settles.
   */
  async function answer(group, messageText, mentionIds, attachments, signal) {
    if (running.has(group.id)) throw new ApiError(409, '这个群正在生成回复，请稍候。')
    const controller = new AbortController()
    const abort = () => controller.abort()
    signal.addEventListener('abort', abort, { once: true })
    running.set(group.id, controller)
    const fallbackRoot = defaultRoot()
    try {
      const mentioned = group.members.filter(member => mentionIds.includes(member.id))
      let responders
      if (mentioned.length > 0) responders = mentioned
      else if (group.mode === 'all') responders = group.members
      else if (group.mode === 'mention') responders = []
      else responders = [leadOf(group)]
      const hadResponders = responders.length > 0
      responders = responders.filter(member => member.isAgent !== true)
      group.messages.push({
        id: randomUUID(),
        role: 'user',
        name: '我',
        emoji: '🙂',
        text: messageText,
        ...attachments.length > 0 ? { attachments } : {},
        at: new Date().toISOString(),
      })
      group.updatedAt = new Date().toISOString()
      persist()
      if (responders.length === 0) {
        if (!hadResponders && group.mode === 'mention') {
          group.messages.push({
            id: randomUUID(),
            role: 'system',
            name: '系统',
            emoji: '💬',
            text: '这个群设置为「仅 @ 回复」，请用 @ 点名一位成员。',
            at: new Date().toISOString(),
          })
          group.updatedAt = new Date().toISOString()
          persist()
        }
        return
      }
      const maxRounds = Math.max(1, ...responders.map(bot => bot.replyRounds ?? 1))
      const queue = []
      for (let round = 0; round < maxRounds; round += 1) {
        for (const bot of responders) {
          if ((bot.replyRounds ?? 1) > round) queue.push({ bot, round })
        }
      }
      const configuredTurns = queue.length
      const cap = group.botMentions
        ? Math.max(group.maxBotTurns, configuredTurns) + 4
        : configuredTurns
      let botTurns = 0
      let dropped = false
      // Let the send response reach the browser before normal-bot stream events.
      await new Promise(resolve => setImmediate(resolve))
      while (queue.length > 0) {
        if (controller.signal.aborted) break
        if (botTurns >= cap) {
          dropped = queue.length > 0
          break
        }
        const { bot } = queue.shift()
        const messageId = randomUUID()
        broadcast({
          type: 'turn-start',
          groupId: group.id,
          messageId,
          memberId: bot.id,
          name: bot.name,
          emoji: bot.emoji,
          color: bot.color,
          provider: bot.provider,
          model: bot.model,
        })
        let result
        try {
          result = await runBot(ctx, group, bot, controller.signal, fallbackRoot, event => {
            broadcast({ ...event, groupId: group.id, messageId })
          })
        } catch (error) {
          result = {
            text: '',
            error: error instanceof Error ? error.message : String(error),
            tools: [],
          }
        }
        if (controller.signal.aborted && result.text.length === 0 && result.error === undefined) {
          result = { ...result, error: '已停止' }
        }
        const stored = appendReply(group, bot, result, messageId)
        persist()
        broadcast({
          type: 'turn-end',
          groupId: group.id,
          messageId,
          text: stored.text,
          error: stored.error === true,
          errorDetail: stored.errorDetail ?? '',
          tools: stored.tools ?? [],
        })
        botTurns += 1
        if (!group.botMentions || controller.signal.aborted) continue
        if (botTurns >= cap) {
          dropped = queue.length > 0
          break
        }
        for (const member of mentionedMembersIn(result.text, group.members)) {
          if (member.id === bot.id) continue
          if (botTurns + queue.length >= cap) {
            dropped = true
            break
          }
          if (!queue.some(item => item.bot.id === member.id)) queue.push({ bot: member, round: 1 })
        }
      }
      if (dropped) {
        broadcast({
          type: 'notice',
          groupId: group.id,
          text: `已达到连续讨论上限（${cap} 条），后续 @ 不再自动接话。`,
        })
      }
    } finally {
      signal.removeEventListener('abort', abort)
      running.delete(group.id)
      scheduleGroupUnread(group.id, !controller.signal.aborted)
      persist()
    }
  }

  /** Public state plus plugin-update and live-run information. */
  const snapshotState = () => {
    const base = publicState(state)
    return {
      ...base,
      groups: base.groups.map(group => ({
        ...group,
        running: running.has(group.id),
        agentPending: [...agentPending.values()]
          .filter(pending => pending.groupId === group.id)
          .map(pending => ({ memberId: pending.memberId, logId: pending.logId })),
        approvals: [...approvalPending.values()]
          .filter(pending => pending.groupId === group.id)
          .map(({ finish, ...detail }) => detail),
      })),
      update: publicUpdate(),
    }
  }

  /**
   * Dispatch one API action.
   * @param {object} payload - parsed request body.
   * @param {AbortSignal} signal - request cancellation.
   * @returns {Promise<object>} JSON result.
   */
  async function dispatch(payload, signal) {
    const action = text(payload?.action, 40)
    if (action === 'state') {
      return {
        ok: true,
        version: PLUGIN_VERSION,
        state: snapshotState(),
        models: await catalog(),
        defaultRoot: defaultRoot(),
        clientReady,
      }
    }
    if (action === 'approval-decision') {
      const id = text(payload.id, 100)
      const outcome = payload.outcome === 'allowed-once' || payload.outcome === 'rejected' || payload.outcome === 'cancelled'
        ? payload.outcome
        : undefined
      if (outcome === undefined) throw new ApiError(400, '无效的审批结果。')
      const pending = approvalPending.get(id)
      if (pending === undefined) throw new ApiError(404, '这个审批已经结束。')
      pending.finish(outcome)
      return { ok: true }
    }
    if (action === 'agent-session-origin') {
      const sessionId = text(payload.sessionId, 100)
      if (sessionId.length === 0) throw new ApiError(400, '会话 id 不能为空。')
      const session = ctx.sessions?.get?.(sessionId)
      let exists = session !== undefined
      let origin = session?.header?.origin
      if (origin === undefined) {
        const persistence = typeof ctx.get === 'function' ? ctx.get('sessionPersistence') : undefined
        const stored = typeof persistence?.stat === 'function' ? await persistence.stat(sessionId) : undefined
        if (stored !== undefined) exists = true
        origin = stored?.header?.origin
      }
      return { ok: true, exists, subagent: origin === 'subagent' }
    }
    if (action === 'agent-status') {
      const group = requireGroup(text(payload.groupId, 80))
      const memberId = text(payload.memberId, 80)
      const sessionId = text(payload.sessionId, 100)
      const pending = agentPending.get(sessionId)
      const log = pending !== undefined
        ? group.messages.find(message => message.id === pending.logId)
        : [...group.messages].reverse().find(message => message.agentLog === true && message.memberId === memberId)
      return {
        ok: true,
        status: log?.status ?? 'idle',
        logId: log?.id ?? '',
        running: log?.status === 'running',
      }
    }
    if (action === 'clear-agent-logs') {
      const group = requireGroup(text(payload.groupId, 80))
      const memberId = text(payload.memberId, 80)
      group.messages = group.messages.filter(message => !(message.agentLog === true && message.error === true && message.memberId === memberId))
      group.updatedAt = new Date().toISOString()
      persist()
      return { ok: true, state: snapshotState(), models: knownCatalog() }
    }
    if (action === 'test-route') {
      const provider = text(payload.provider, 80)
      const model = text(payload.model, 120)
      if (provider.length === 0 || model.length === 0) throw new ApiError(400, '请选择 provider 和模型。')
      return { ok: true, result: await testModelRoute(ctx, provider, model) }
    }
    if (action === 'set-update-mode') {
      const mode = payload.mode === 'auto' || payload.mode === 'off' ? payload.mode : 'notify'
      settings.mode = mode
      updateInfo.mode = mode
      updateInfo.auto = mode === 'auto'
      saveSettings(settings)
      broadcastUpdate()
      return { ok: true, state: snapshotState(), models: knownCatalog() }
    }
    if (action === 'check-update') {
      const update = await checkForUpdate(false)
      return { ok: true, state: snapshotState(), update, models: knownCatalog() }
    }
    if (action === 'apply-update') {
      const update = await checkForUpdate(true)
      return { ok: true, state: snapshotState(), update, models: knownCatalog() }
    }
    if (action === 'client-ready') {
      const userAgent = text(payload.userAgent, 300)
      if (userAgent.length > 0) clientReady = {
        at: new Date().toISOString(),
        userAgent,
        version: text(payload.version, 20),
      }
      return { ok: true }
    }
    if (action === 'client-error') {
      const line = `${new Date().toISOString()} ${text(payload.message, 2000)}\n`
      try {
        appendFileSync(join(resolveHome(), 'group-chat', 'client-error.log'), line, 'utf8')
      } catch {
        // Diagnostics are best effort.
      }
      return { ok: true }
    }
    if (action === 'notify') {
      const title = text(payload.title, 120) || '群聊'
      const body = text(payload.body, 300) || '本轮已结束'
      showWindowsNotification(title, body, payload.onlyWhenUnfocused === true)
      return { ok: true }
    }
    if (action === 'open-url') {
      const url = text(payload.url, 4000)
      if (!/^(https?:|mailto:)/i.test(url)) throw new ApiError(400, '只支持 http(s) 或 mailto 链接。')
      openUrlExternal(url)
      return { ok: true }
    }
    if (action === 'open-with') {
      const group = requireGroup(text(payload.groupId, 80))
      const target = resolveRoomPath(group.workspace.length > 0 ? group.workspace : defaultRoot(), text(payload.path, 2000))
      if (target === undefined) throw new ApiError(404, '找不到这个文件或目录。')
      openWithLocalFile(target)
      return { ok: true, path: target }
    }
    if (action === 'reveal-path') {
      const group = requireGroup(text(payload.groupId, 80))
      const target = resolveRoomPath(group.workspace.length > 0 ? group.workspace : defaultRoot(), text(payload.path, 2000))
      if (target === undefined) throw new ApiError(404, '找不到这个文件或目录。')
      revealLocalFile(target)
      return { ok: true, path: target }
    }
    if (action === 'resolve-path') {
      const group = requireGroup(text(payload.groupId, 80))
      const target = resolveRoomPath(group.workspace.length > 0 ? group.workspace : defaultRoot(), text(payload.path, 2000))
      if (target === undefined) throw new ApiError(404, '找不到这个文件或目录。')
      return { ok: true, path: target }
    }
    if (action === 'open-path') {
      const group = requireGroup(text(payload.groupId, 80))
      const target = resolveRoomPath(group.workspace.length > 0 ? group.workspace : defaultRoot(), text(payload.path, 2000))
      if (target === undefined) throw new ApiError(404, '找不到这个文件或目录。')
      openLocalFile(target)
      return { ok: true, path: target }
    }
    if (action === 'truncate') {
      const group = requireGroup(text(payload.groupId, 80))
      if (running.has(group.id)) throw new ApiError(409, '请先停止当前回复再编辑消息。')
      requireNoAgentTurn(group)
      const messageId = text(payload.messageId, 100)
      const index = group.messages.findIndex(message => message.id === messageId)
      if (index < 0 || group.messages[index].role !== 'user') {
        throw new ApiError(404, '找不到这条用户消息。')
      }
      group.messages = group.messages.slice(0, index)
      group.updatedAt = new Date().toISOString()
      persist()
      return { ok: true, state: snapshotState(), models: knownCatalog() }
    }
    if (action === 'read') {
      const group = requireGroup(text(payload.groupId, 80))
      if (group.unread === true) {
        group.unread = false
        persist()
      }
      return { ok: true, state: snapshotState(), models: knownCatalog() }
    }
    if (action === 'create') {
      const group = cleanGroupInput(payload.group, undefined)
      state.groups.push(group)
      persist()
      return { ok: true, state: snapshotState(), groupId: group.id, models: knownCatalog() }
    }
    if (action === 'update') {
      const group = requireGroup(text(payload.groupId, 80))
      if (running.has(group.id)) throw new ApiError(409, '这个群正在生成回复，暂时不能修改。')
      requireNoAgentTurn(group)
      const input = payload.group ?? {}
      const updated = cleanGroupInput({ ...group, ...input }, group)
      const index = state.groups.findIndex(candidate => candidate.id === group.id)
      state.groups[index] = updated
      persist()
      return { ok: true, state: snapshotState(), groupId: updated.id, models: knownCatalog() }
    }
    if (action === 'fork-group') {
      const source = requireGroup(text(payload.groupId, 80))
      if (running.has(source.id)) throw new ApiError(409, '这个群正在生成回复，暂时不能分叉。')
      for (const pending of agentPending.values()) {
        if (pending.groupId === source.id) throw new ApiError(409, '这个群的 Agent 还在执行，暂时不能分叉。')
      }
      const messageId = text(payload.messageId, 100)
      const index = source.messages.findIndex(message => message.id === messageId)
      if (index < 0) throw new ApiError(404, '消息不存在。')
      const memberIds = new Map()
      const members = source.members.map(member => {
        const id = randomUUID()
        memberIds.set(member.id, id)
        return { ...member, id, sessionId: '' }
      })
      const messages = source.messages.slice(0, index + 1).map(message => {
        const { memberId, ...rest } = message
        return {
          ...rest,
          id: randomUUID(),
          ...memberId !== undefined && memberIds.has(memberId) ? { memberId: memberIds.get(memberId) } : {},
          ...message.agentLog === true && message.status === 'running' ? { status: 'error', stream: '' } : {},
        }
      })
      const now = new Date().toISOString()
      const group = {
        id: randomUUID(),
        name: forkName(source.name, state.groups),
        mode: source.mode,
        workspace: source.workspace,
        toolsEnabled: source.toolsEnabled,
        allowShell: source.allowShell,
        botMentions: source.botMentions,
        maxBotTurns: source.maxBotTurns,
        members,
        messages,
        createdAt: now,
        updatedAt: now,
      }
      state.groups.push(group)
      persist()
      return { ok: true, state: snapshotState(), groupId: group.id, models: knownCatalog() }
    }
    if (action === 'delete') {
      const group = requireGroup(text(payload.groupId, 80))
      if (running.has(group.id)) throw new ApiError(409, '这个群正在生成回复，暂时不能删除。')
      requireNoAgentTurn(group)
      state.groups = state.groups.filter(candidate => candidate.id !== group.id)
      persist()
      return { ok: true, state: snapshotState(), models: knownCatalog() }
    }
    if (action === 'clear') {
      const group = requireGroup(text(payload.groupId, 80))
      if (running.has(group.id)) throw new ApiError(409, '这个群正在生成回复，暂时不能清空。')
      requireNoAgentTurn(group)
      group.messages = []
      group.updatedAt = new Date().toISOString()
      persist()
      return { ok: true, state: snapshotState(), models: knownCatalog() }
    }
    if (action === 'stop') {
      const group = requireGroup(text(payload.groupId, 80))
      running.get(group.id)?.abort()
      for (const [sessionId, pending] of [...agentPending]) {
        if (pending.groupId !== group.id) continue
        cancelAgentSession(sessionId)
        finishAgentTurn(sessionId, 'error', '已停止')
      }
      for (const pending of [...approvalPending.values()]) {
        if (pending.groupId === group.id) pending.finish('cancelled')
      }
      return { ok: true, state: snapshotState(), models: knownCatalog() }
    }
    if (action === 'bind-agent-session') {
      const group = requireGroup(text(payload.groupId, 80))
      const member = group.members.find(candidate => candidate.id === text(payload.memberId, 80))
      if (member === undefined) throw new ApiError(404, '成员不存在。')
      const sessionId = text(payload.sessionId, 100)
      if (sessionId.length === 0) throw new ApiError(400, '会话 id 不能为空。')
      const live = ctx.sessions?.get?.(sessionId)
      let exists = live !== undefined
      let origin = live?.header?.origin
      if (!exists) {
        const persistence = typeof ctx.get === 'function' ? ctx.get('sessionPersistence') : undefined
        const stored = typeof persistence?.stat === 'function' ? await persistence.stat(sessionId) : undefined
        exists = stored !== undefined
        origin = stored?.header?.origin
      }
      if (!exists) throw new ApiError(400, '找不到这个 DSH 会话，可能已被删除。')
      if (origin === 'subagent') throw new ApiError(400, '子代理会话不能绑定为群成员。')
      for (const candidate of state.groups) {
        for (const other of candidate.members) {
          if (other.isAgent !== true || other.sessionId !== sessionId) continue
          if (candidate.id === group.id && other.id === member.id) continue
          throw new ApiError(409, '这个会话已经绑定到其他成员。')
        }
      }
      member.isAgent = true
      member.sessionId = sessionId
      persist()
      return { ok: true, state: snapshotState(), models: knownCatalog() }
    }
    if (action === 'attach-agent-session') {
      const group = requireGroup(text(payload.groupId, 80))
      const member = group.members.find(candidate => candidate.id === text(payload.memberId, 80))
      const sessionId = text(payload.sessionId, 100)
      if (member === undefined || member.isAgent !== true || member.sessionId !== sessionId) {
        throw new ApiError(400, 'Agent 成员没有绑定到该会话。')
      }
      try {
        return { ok: true, ...(await attachAgentToWorkspace(ctx, group, sessionId)) }
      } catch (error) {
        if (error instanceof ApiError) throw error
        const message = error instanceof Error ? error.message : String(error)
        throw new ApiError(409, `Agent 会话未能挂入群工作区：${message}`)
      }
    }
    if (action === 'agent-start') {
      const group = requireGroup(text(payload.groupId, 80))
      const member = group.members.find(candidate => candidate.id === text(payload.memberId, 80))
      const sessionId = text(payload.sessionId, 100)
      if (member === undefined || member.isAgent !== true || member.sessionId !== sessionId) {
        throw new ApiError(400, 'Agent 成员没有绑定到该会话。')
      }
      const existing = agentPending.get(sessionId)
      if (existing !== undefined) return { ok: true, logId: existing.logId }
      const logId = randomUUID()
      const log = {
        id: logId,
        role: 'bot',
        agentLog: true,
        memberId: member.id,
        name: `${member.name} 执行过程`,
        emoji: '⚙️',
        color: member.color,
        text: '',
        stream: '',
        status: 'running',
        at: new Date().toISOString(),
      }
      group.messages.push(log)
      group.updatedAt = new Date().toISOString()
      persist()
      broadcast({ type: 'agent-log', groupId: group.id, message: log })
      agentPending.set(sessionId, { groupId: group.id, memberId: member.id, tools: [], logId, turn: undefined })
      return { ok: true, logId }
    }
    if (action === 'agent-end') {
      const sessionId = text(payload.sessionId, 100)
      finishAgentTurn(sessionId, 'error', text(payload.detail, 1000))
      agentPending.delete(sessionId)
      return { ok: true }
    }
    if (action === 'send') {
      const group = requireGroup(text(payload.groupId, 80))
      const messageText = text(payload.text, MAX_USER_MESSAGE)
      if (messageText.length === 0) throw new ApiError(400, '消息不能为空。')
      if (running.has(group.id)) throw new ApiError(409, '这个群正在生成回复，请稍候。')
      const mentionIds = Array.isArray(payload.mentions)
        ? payload.mentions.map(value => text(value, 80)).filter(Boolean)
        : []
      const attachments = Array.isArray(payload.attachments)
        ? payload.attachments.map(normalizeAttachment).filter(item => item !== undefined).slice(0, 10)
        : []
      // Normal bots keep running after this response; otherwise one slow model
      // or tool loop turned the HTTP request into a multi-minute fetch that a
      // page reload could abort before the client ever started Agent turns.
      const controller = new AbortController()
      void answer(group, messageText, mentionIds, attachments, controller.signal).catch(error => {
        ctx.logger.error('group-chat: background answer failed')
        ctx.logger.error(error)
        const current = state.groups.find(candidate => candidate.id === group.id)
        if (current !== undefined) {
          const message = error instanceof Error ? error.message : String(error)
          const notice = {
            id: randomUUID(),
            role: 'system',
            name: '系统',
            emoji: '⚠️',
            text: `本轮回复失败：${message}`.slice(0, 2000),
            at: new Date().toISOString(),
          }
          current.messages.push(notice)
          current.updatedAt = new Date().toISOString()
          persist()
          broadcast({ type: 'notice', groupId: current.id, text: notice.text })
        }
      })
      return { ok: true, state: snapshotState(), models: knownCatalog() }
    }
    throw new ApiError(400, `未知操作：${action || '(空)'}`)
  }

  /** Apply the Host/Origin fence and JSON content-type rule. */
  function requestRejection(req, requireJson) {
    if (requireJson) {
      const contentType = String(req.headers['content-type'] ?? '').toLowerCase()
      if (!contentType.startsWith('application/json')) {
        return { status: 415, message: '请求必须是 application/json。' }
      }
    }
    const origin = req.headers.origin
    const site = req.headers['sec-fetch-site']
    if (typeof origin === 'string' && origin.length > 0) {
      let allowed = false
      try {
        const url = new URL(origin)
        allowed = url.host === req.headers.host && url.protocol === ctx.webServer.protocol
      } catch {
        allowed = false
      }
      if (!allowed) return { status: 403, message: '跨站请求被拒绝。' }
    }
    if (site === 'cross-site' || site === 'same-site') {
      return { status: 403, message: '跨站请求被拒绝。' }
    }
    const connection = ctx.get('connection')
    const rejection = typeof connection?.requestRejection === 'function'
      ? connection.requestRejection({ headers: req.headers })
      : undefined
    if (rejection !== undefined) return { status: rejection, message: '请求未通过连接认证。' }
    return undefined
  }

  const removeRoute = ctx.webServer.register({
    kind: 'exact',
    path: API_PATH,
    handler: (req, res) => {
      void (async () => {
        if (req.method !== 'POST') {
          respond(res, 405, { ok: false, error: '只接受 POST 请求。' })
          return
        }
        const rejection = requestRejection(req, true)
        if (rejection !== undefined) {
          respond(res, rejection.status, { ok: false, error: rejection.message })
          return
        }
        const controller = new AbortController()
        const close = () => {
          if (!res.writableEnded) controller.abort()
        }
        res.on('close', close)
        try {
          const payload = await readJson(req)
          const result = await dispatch(payload, controller.signal)
          respond(res, 200, result)
        } catch (error) {
          const status = error instanceof ApiError ? error.status : 500
          const message = error instanceof ApiError
            ? error.message
            : '群聊服务暂时不可用，请稍后重试。'
          if (!(error instanceof ApiError)) ctx.logger.warn('group-chat: request failed')
          if (!(error instanceof ApiError)) ctx.logger.warn(error)
          respond(res, status, { ok: false, error: message })
        } finally {
          res.off('close', close)
        }
      })().catch((error) => {
        ctx.logger.error('group-chat: unhandled request failure')
        ctx.logger.error(error)
        try {
          respond(res, 500, { ok: false, error: '群聊服务暂时不可用，请稍后重试。' })
        } catch {
          // The socket is already gone; there is nothing left to answer.
        }
      })
    },
  })
  ctx.effect(() => removeRoute, 'group-chat: HTTP route')
  const removeUploadRoute = ctx.webServer.register({
    kind: 'exact',
    path: UPLOAD_PATH,
    handler: (req, res) => {
      void (async () => {
        if (req.method !== 'POST') {
          respond(res, 405, { ok: false, error: '只接受 POST 请求。' })
          return
        }
        const rejection = requestRejection(req, false)
        if (rejection !== undefined) {
          respond(res, rejection.status, { ok: false, error: rejection.message })
          return
        }
        try {
          const chunks = []
          let total = 0
          for await (const chunk of req) {
            total += chunk.length
            if (total > 50 * 1024 * 1024) throw new ApiError(413, '文件不能超过 50 MB。')
            chunks.push(chunk)
          }
          const body = Buffer.concat(chunks)
          if (body.length === 0) throw new ApiError(400, '文件为空。')
          const rawName = decodeURIComponent(String(req.headers['x-file-name'] ?? 'file'))
          const name = rawName.replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+/, '').slice(0, 120) || 'file'
          const directory = join(resolveHome(), 'group-chat', 'uploads')
          mkdirSync(directory, { recursive: true })
          const target = join(directory, `${randomUUID()}-${name}`)
          writeFileSync(target, body)
          const mime = String(req.headers['content-type'] ?? 'application/octet-stream').split(';')[0]
          respond(res, 200, {
            ok: true,
            attachment: {
              id: randomUUID(),
              name,
              path: target,
              mime,
              size: body.length,
              kind: mime.startsWith('image/') ? 'image' : 'file',
            },
          })
        } catch (error) {
          respond(res, error instanceof ApiError ? error.status : 500, {
            ok: false,
            error: error instanceof ApiError ? error.message : '上传失败。',
          })
        }
      })()
    },
  })
  ctx.effect(() => removeUploadRoute, 'group-chat: upload route')
  const removeFileRoute = ctx.webServer.register({
    kind: 'exact',
    path: FILE_PATH,
    handler: (req, res) => {
      if (req.method !== 'GET') {
        respond(res, 405, { ok: false, error: '只接受 GET 请求。' })
        return
      }
      const rejection = requestRejection(req, false)
      if (rejection !== undefined) {
        respond(res, rejection.status, { ok: false, error: rejection.message })
        return
      }
      try {
        const url = new URL(req.url ?? FILE_PATH, 'http://localhost')
        const group = state.groups.find(candidate => candidate.id === url.searchParams.get('groupId'))
        if (group === undefined) throw new ApiError(404, '群聊不存在。')
        const target = resolveRoomPath(group.workspace.length > 0 ? group.workspace : defaultRoot(), url.searchParams.get('path'))
        if (target === undefined) throw new ApiError(404, '找不到这个文件。')
        const info = statSync(target)
        if (!info.isFile()) throw new ApiError(400, '目标不是文件。')
        if (info.size > 30 * 1024 * 1024) throw new ApiError(413, '文件太大，无法直接预览。')
        const contentType = fileContentType(target)
        if (contentType === 'application/octet-stream') throw new ApiError(415, '这个文件类型不支持直接预览。')
        res.writeHead(200, {
          'content-type': contentType,
          'content-length': info.size,
          'cache-control': 'private, max-age=30',
          'x-content-type-options': 'nosniff',
        })
        res.end(readFileSync(target))
      } catch (error) {
        const status = error instanceof ApiError ? error.status : 500
        respond(res, status, { ok: false, error: error instanceof ApiError ? error.message : '无法读取文件。' })
      }
    },
  })
  ctx.effect(() => removeFileRoute, 'group-chat: file preview route')
  const removeEvents = ctx.webServer.register({
    kind: 'exact',
    path: EVENTS_PATH,
    handler: (req, res) => {
      if (req.method !== 'GET') {
        respond(res, 405, { ok: false, error: '只接受 GET 请求。' })
        return
      }
      const rejection = requestRejection(req, false)
      if (rejection !== undefined) {
        respond(res, rejection.status, { ok: false, error: rejection.message })
        return
      }
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
        'x-accel-buffering': 'no',
      })
      res.write(': connected\n\n')
      const ping = setInterval(() => {
        try {
          res.write(': ping\n\n')
        } catch {
          subscribers.delete(res)
        }
      }, 15_000)
      subscribers.set(res, ping)
      const cleanup = () => {
        clearInterval(ping)
        subscribers.delete(res)
        try {
          res.end()
        } catch {
          // The client already closed the socket.
        }
      }
      req.on('close', cleanup)
      res.on('close', cleanup)
    },
  })
  ctx.effect(() => removeEvents, 'group-chat: SSE route')
  ctx.effect(() => () => {
    for (const controller of running.values()) controller.abort()
    // Live DSH Agent turns are intentionally left running: the next apply
    // resumes their room log through `restoreInterruptedAgentLogs`.
    for (const pending of [...approvalPending.values()]) pending.finish('cancelled')
    for (const timer of groupUnreadTimers.values()) clearTimeout(timer)
    groupUnreadTimers.clear()
    groupUnreadNotify.clear()
    for (const timer of restoreTimers) clearTimeout(timer)
    restoreTimers.clear()
    flushPersist()
    for (const [response, ping] of subscribers) {
      clearInterval(ping)
      try {
        response.end()
      } catch {
        // The socket is already gone.
      }
    }
    subscribers.clear()
  }, 'group-chat: abort generations on unload')
  ctx.effect(() => ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    const sessionId = String(agent?.session?.id ?? '')
    const pending = agentPending.get(sessionId)
    if (pending === undefined) return
    const owner = agentOwner(sessionId)
    const log = owner?.group.messages.find(candidate => candidate.id === pending.logId)
    if (owner === undefined || log === undefined) return
    if (frame.type === 'start') {
      log.stream = ''
      broadcast({ type: 'agent-log', groupId: owner.group.id, message: log })
      return
    }
    if (frame.type !== 'chunk' || frame.chunk.type !== 'text-delta') return
    log.stream = `${log.stream}${frame.chunk.text}`.slice(-4000)
    broadcast({
      type: 'agent-stream',
      groupId: owner.group.id,
      messageId: log.id,
      text: frame.chunk.text,
    })
  }), 'group-chat: live agent stream')
  ctx.effect(() => ctx.on('session/event', (session, event) => {
    const sessionId = String(session.id)
    if (event.type === 'assistant/message') {
      const content = event.data?.message?.content
      const replyText = Array.isArray(content)
        ? content.filter(block => block?.type === 'text').map(block => block.text).join('\n').trim()
        : ''
      if (replyText.length > 0) lastSessionText.set(sessionId, replyText)
    }
    if (event.type === 'turn/end') {
      if (agentOwner(sessionId) === undefined
        && session.header?.origin !== 'subagent'
        && event.data?.reason?.kind !== 'aborted') {
        showWindowsNotification(
          'DSH · 会话完成',
          lastSessionText.get(sessionId)?.slice(0, 200) || '会话已完成',
          true,
          { kind: 'session', sessionId },
        )
      }
      lastSessionText.delete(sessionId)
    }
    if (event.type === 'tool/call' && event.data?.name === 'ask_user_question') {
      const callId = String(event.data.callId ?? '')
      if (callId.length === 0 || !questionNotified.has(callId)) {
        if (callId.length > 0) {
          questionNotified.add(callId)
          if (questionNotified.size > 200) questionNotified.clear()
        }
        let prompt = 'Agent 正在等待你的回答'
        try {
          const args = JSON.parse(String(event.data.arguments ?? '{}'))
          const first = Array.isArray(args.questions) ? args.questions[0] : undefined
          if (typeof first?.header === 'string' && first.header.length > 0) prompt = first.header
          else if (typeof first?.question === 'string' && first.question.length > 0) prompt = first.question
        } catch {
          // Keep the generic prompt when the arguments are not valid JSON yet.
        }
        showWindowsNotification('DSH · 需要你的选择', prompt.slice(0, 200), true, { kind: 'session', sessionId })
      }
    }
    if (!agentPending.has(sessionId)) return
    if (event.type === 'turn/start') {
      const pending = agentPending.get(sessionId)
      if (pending !== undefined) pending.turn = event.data?.turn
    }
    if (event.type === 'assistant/message') appendAgentMessage(sessionId, event)
    else if (event.type === 'tool/call') {
      const pending = agentPending.get(sessionId)
      if (pending !== undefined && typeof event.data?.name === 'string') {
        if (!pending.tools.some(tool => tool.name === event.data.name)) {
          pending.tools.push({ name: event.data.name, ok: true, detail: '' })
        }
        const args = text(event.data.arguments, 240)
        appendAgentLog(sessionId, `🔧 ${event.data.name}${args.length > 0 ? ` ${args}` : ''}`)
      }
    } else if (event.type === 'tool/result') {
      const content = event.data?.message?.content
      const result = Array.isArray(content)
        ? content.filter(block => block?.type === 'text').map(block => block.text).join('\n').trim()
        : ''
      appendAgentLog(sessionId, `↳ ${result.slice(0, 500)}${event.data?.message?.isError === true ? ' [error]' : ''}`)
    } else if (event.type === 'turn/end') {
      const pending = agentPending.get(sessionId)
      if (pending?.turn !== undefined && event.data?.turn !== undefined && pending.turn !== event.data.turn) return
      finishAgentTurn(sessionId, event.data?.reason?.kind === 'error'
        || event.data?.reason?.kind === 'aborted'
        || event.data?.reason?.kind === 'blocked' ? 'error' : 'done',
      String(event.data?.reason?.error?.message ?? event.data?.reason?.error ?? ''))
    }
  }), 'group-chat: agent session events')
  ctx.effect(() => ctx.on('approval/request', (request, next) => {
    const sessionId = String(request?.agent?.session?.id ?? '')
    const owner = agentOwner(sessionId)
    if (owner === undefined) return next()
    if (owner.group.autoApprove === true) return 'allowed-once'
    const id = randomUUID()
    const detail = {
      id,
      groupId: owner.group.id,
      memberId: owner.member.id,
      memberName: owner.member.name,
      toolName: String(request.toolName ?? ''),
      reason: String(request.reason ?? ''),
      callId: request.callId === undefined ? undefined : String(request.callId),
    }
    broadcast({ type: 'approval-request', approval: detail })
    return new Promise(resolve => {
      let settled = false
      const finish = outcome => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        request.signal?.removeEventListener('abort', onAbort)
        approvalPending.delete(id)
        broadcast({ type: 'approval-resolved', id, groupId: owner.group.id, outcome })
        resolve(outcome)
      }
      const onAbort = () => finish('cancelled')
      const timer = setTimeout(() => finish('unavailable'), 10 * 60 * 1000)
      if (request.signal?.aborted) {
        finish('cancelled')
        return
      }
      request.signal?.addEventListener('abort', onAbort, { once: true })
      approvalPending.set(id, { ...detail, finish })
    })
  }, { global: true, prepend: true }), 'group-chat: group agent approvals')
  ctx.effect(() => ctx.on('user-questions/request', (request, next) => {
    const question = request?.questions?.[0]
    const key = String(request?.wait?.callId ?? '')
    if (question !== undefined && (key.length === 0 || !questionNotified.has(key))) {
      if (key.length > 0) {
        questionNotified.add(key)
        if (questionNotified.size > 200) questionNotified.clear()
      }
      const questionSessionId = String(request?.agent?.session?.id ?? request?.sessionId ?? request?.session?.id ?? '')
      showWindowsNotification(
        'DSH · 需要你的选择',
        String(question.header ?? question.question ?? 'Agent 正在等待你的回答').slice(0, 200),
        true,
        questionSessionId.length > 0 ? { kind: 'session', sessionId: questionSessionId } : undefined,
      )
    }
    return typeof next === 'function' ? next() : undefined
  }, { global: true }), 'group-chat: user question notifications')
  ctx.effect(() => ctx.on('llm/adapters-updated', () => {
    catalogCache = undefined
  }), 'group-chat: invalidate model catalog')
  ctx.logger.info(`group-chat: ready at ${API_PATH}`)
}
