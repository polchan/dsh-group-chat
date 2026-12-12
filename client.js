window.__ModuleLoader__.load({
  id: '@local/dsh-group-chat',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback, useMemo } = React

    const NS = 'groupChat'
    const PANEL_ID = 'group-chat'
    const MAX_USER_MESSAGE = 200_000
    const API = '/group-chat/api'

    /** Classify provider/model failures for the UI. */
    function classifyFailure(raw) {
      const message = String(raw ?? '')
      const lower = message.toLowerCase()
      const result = (title, hint) => ({ title, hint })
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
        return result('认证失败', 'API key、账号权限或 provider 配置无效；请在 DSH 设置里检查凭据。')
      }
      if (/rate.?limit|too many requests|429|quota|额度|余额/.test(lower)) {
        return result('限流或额度不足', '请求被限流或额度用完；降低频率、等待后重试或更换 provider。')
      }
      if (/context length|too many tokens|maximum context|上下文|token limit/.test(lower)) {
        return result('上下文超出模型限制', '消息或历史太长；缩短输入或换更大上下文的模型。')
      }
      if (/timeout|timed out|超时/.test(lower)) return result('模型请求超时', 'provider 没有在超时时间内响应；重试或换通道。')
      if (/econnrefused|enotfound|econnreset|network|连接|fetch failed/.test(lower)) {
        return result('网络连接失败', '无法连接 provider；检查网络、代理和 baseURL。')
      }
      if (/aborted|已停止/.test(lower)) return result('请求已中止', '这次请求被停止；需要继续时重新发送。')
      return result('模型调用失败', '查看下方原始错误；重试或更换 provider/model。')
    }

    const zh = {
      panel: '群聊',
      title: '多模型群聊',
      subtitle: '把几位不同模型的机器人拉进同一个房间，@ 谁谁答。',
      newGroup: '新建群聊',
      emptyTitle: '还没有群聊',
      emptyBody: '建一个房间，给每位机器人起名字、挑模型、写人设，然后像群聊一样和它们说话。',
      emptyChat: '还没有消息，先打个招呼吧。',
      loading: '正在读取群聊…',
      refresh: '刷新',
      members: '成员',
      settings: '群聊设置',
      clear: '清空消息',
      clearConfirm: '清空这个群的全部消息？',
      delete: '删除群聊',
      deleteConfirm: '删除这个群聊？消息和成员都会移除。',
      cancel: '取消',
      save: '保存',
      create: '创建',
      name: '群聊名称',
      mode: '回复方式',
      modeLead: '主管回复',
      modeLeadHint: '只有主管机器人回复',
      modeAll: '全员回复',
      modeAllHint: '每位机器人各回一条',
      modeMention: '仅 @ 回复',
      modeMentionHint: '被 @ 到的机器人才回复',
      memberName: '名字',
      memberEmoji: '头像',
      memberModel: '模型',
      memberPersona: '人设 / 说话风格',
      memberPersonaPlaceholder: '例如：产品经理，说话直接，喜欢先问目标再给方案。',
      addMember: '添加成员',
      removeMember: '移除',
      lead: '主管',
      setLead: '设为主管',
      you: '我',
      system: '系统',
      send: '发送',
      errors: '报错详情',
      copy: '复制',
      copied: '已复制',
      copyFailed: '复制失败，请手动选择文本。',
      fork: '分叉',
      forking: '分叉中…',
      forkHint: '从这条消息复制群历史，创建一个新群',
      errorTool: '工具',
      errorModel: '模型',
      errorCommand: '命令',
      errorOutput: '输出',
      modelError: '模型报错',
      close: '关闭',
      errorLegacy: '这条旧记录只保存了退出码，没有命令和输出；新执行的错误会保留完整原因。',
      notifyDone: '已发言完毕',
      unread: '有新消息',
      queued: '{n} 条消息已排队，当前执行结束后自动发送',
      sending: '正在输入',
      stop: '停止',
      placeholder: '说点什么… 输入 @ 可以点名成员',
      mentionTitle: '点名成员',
      noModels: '还没有可用模型，请先在「设置 → 模型」里配置一个模型。',
      noMembers: '至少保留一位成员。',
      maxMembers: '一个群最多 6 位成员。',
      nameRequired: '请填写群聊名称。',
      memberNameRequired: '每位成员都需要名字。',
      duplicateMember: '成员名字不能重复。',
      error: '出错了',
      retry: '重试',
      modelMissing: '未选择模型',
      justNow: '刚刚',
      mentionRequired: '这个群设置为「仅 @ 回复」，请在消息里 @ 一位成员。',
      createHint: '成员可以随时在群聊设置里改。',
      deleteMessage: '删除群聊',
      tokens: '每个机器人的回复都是一次真实的模型调用，会消耗 token。',
      close: '关闭',
      discardConfirm: '放弃未保存的修改？',
      advanced: '工具与讨论',
      workspace: '工作目录',
      workspaceHint: 'Bot 读写文件的根目录（绝对路径）。留空则使用当前工作区。',
      chooseWorkspace: '选择目录',
      workspaceClear: '清除',
      workspaceEmpty: '未选择，使用当前工作区',
      workspacePicking: '正在打开目录选择器…',
      toolsEnabled: '允许文件工具',
      toolsEnabledHint: '开放工作目录内的读、写、列目录和搜索能力。',
      allowShell: '允许执行命令',
      allowShellHint: '允许 Bot 在工作目录运行 PowerShell；风险较高，默认关闭。',
      botMentions: '允许机器人互相 @',
      botMentionsHint: '机器人回复里 @ 其他成员时，对方会自动接话。',
      autoApprove: '自动审批',
      autoApproveHint: '开启后群内 Agent 的审批请求自动允许一次，不再弹窗。仅在你信任当前群任务时使用。',
      maxBotTurns: '连续回复上限',
      maxBotTurnsHint: '一条用户消息最多触发多少条机器人回复（每个成员至少按自己的轮数执行）。',
      replyRounds: '回复轮数',
      replyRoundsHint: '这个成员每轮讨论会回复几次（1–5）。',
      toolsBadge: '工具',
      shellBadge: 'Shell',
      mentionsBadge: '互相 @',
      toolFailed: '工具失败',
      streaming: '正在生成…',
      agentMember: '作为 Agent 运行',
      agentMemberHint: '为该成员绑定真实 DSH 会话，使用完整工具、MCP、子代理和命令能力。',
      agentBadge: 'Agent',
      resetSession: '重置会话',
      resetSessionHint: '清空这个 Agent 绑定的 DSH 会话；下一次发言会新建会话。',
      testRoute: '测试通道',
      testingRoute: '测试中…',
      testRouteHint: '发一次最小模型请求，检测 provider/model 是否可用。',
      routeAvailable: '通道可用',
      routeMissing: '未选择完整的 provider 和模型',
      approvalTitle: 'Agent 请求审批',
      approvalWants: '请求使用工具',
      approvalAllow: '允许一次',
      approvalReject: '拒绝',
      agentRunning: 'Agent 正在执行',
      agentError: 'Agent 启动失败',
      review: '请群友检查',
      agentLogs: 'Agent 执行记录',
      failedLogs: '需核对的任务',
      image: '图片',
      openLink: '打开链接',
      copyLink: '复制链接',
      openFile: '打开',
      openWith: '用其他应用打开…',
      revealFile: '在资源管理器中显示',
      copyPath: '复制绝对路径',
      edit: '编辑',
      runNow: '立即执行',
      editMessage: '编辑这条消息',
      editMessageConfirm: '确认发送编辑？服务器接收后将替换原消息并移除其后全部消息，不会撤销已执行的文件操作。',
      stopBeforeEdit: '请先停止当前回复再编辑消息。',
      updateTitle: '插件更新',
      currentVersion: '当前版本',
      latestVersion: '最新版本',
      updateNotify: '仅推送更新消息',
      updateNotifyHint: '发现新版本时发 Windows 通知并在面板提示，不自动安装。',
      updateAuto: '自动更新',
      updateAutoHint: '发现新版本后自动下载、校验并安装，重启 DSH 生效。',
      updateOff: '关闭检查',
      updateOffHint: '不自动检查 GitHub 更新。',
      checkUpdate: '立即检查',
      installUpdate: '下载并安装',
      updatePendingRestart: '新版本已安装，重启 DSH 后生效。',
      attachFile: '添加图片或文件',
      removeAttachment: '移除附件',
      attachmentOnly: '（发送了附件）',
      attachmentTooLarge: '单个文件不能超过 50 MB。',
    }

    const en = {
      panel: 'Group chats',
      title: 'Multi-model group chats',
      subtitle: 'Seat several model-backed bots in one room and @ whoever should answer.',
      newGroup: 'New group',
      emptyTitle: 'No group chats yet',
      emptyBody: 'Create a room, give each bot a name, a model and a persona, then talk to the room.',
      emptyChat: 'No messages yet. Say hello.',
      loading: 'Loading group chats…',
      refresh: 'Refresh',
      members: 'Members',
      settings: 'Group settings',
      clear: 'Clear messages',
      clearConfirm: 'Clear every message in this group?',
      delete: 'Delete group',
      deleteConfirm: 'Delete this group? Its messages and members will be removed.',
      cancel: 'Cancel',
      save: 'Save',
      create: 'Create',
      name: 'Group name',
      mode: 'Who replies',
      modeLead: 'Lead bot',
      modeLeadHint: 'Only the lead bot replies',
      modeAll: 'Everyone',
      modeAllHint: 'Every bot answers once',
      modeMention: 'Mentions only',
      modeMentionHint: 'Only @mentioned bots reply',
      memberName: 'Name',
      memberEmoji: 'Avatar',
      memberModel: 'Model',
      memberPersona: 'Persona / voice',
      memberPersonaPlaceholder: 'e.g. A blunt product manager who asks for the goal before proposing a plan.',
      addMember: 'Add member',
      removeMember: 'Remove',
      lead: 'Lead',
      setLead: 'Make lead',
      you: 'You',
      system: 'System',
      send: 'Send',
      errors: 'Error details',
      copy: 'Copy',
      copied: 'Copied',
      copyFailed: 'Copy failed; select the text manually.',
      fork: 'Fork',
      forking: 'Forking…',
      forkHint: 'Copy the room history up to this message into a new room',
      errorTool: 'Tool',
      errorModel: 'Model',
      errorCommand: 'Command',
      errorOutput: 'Output',
      modelError: 'Model error',
      close: 'Close',
      errorLegacy: 'This old record only kept the exit code. New failures keep the command and output.',
      notifyDone: 'finished speaking',
      unread: 'New messages',
      queued: '{n} message(s) queued; they will be sent after the current run finishes',
      sending: 'typing',
      stop: 'Stop',
      placeholder: 'Message the room… type @ to mention a member',
      mentionTitle: 'Mention a member',
      noModels: 'No model is available. Configure one under Settings → Models first.',
      noMembers: 'Keep at least one member.',
      maxMembers: 'A group holds at most 6 members.',
      nameRequired: 'Give the group a name.',
      memberNameRequired: 'Every member needs a name.',
      duplicateMember: 'Member names must be unique.',
      error: 'Something went wrong',
      retry: 'Retry',
      modelMissing: 'No model selected',
      justNow: 'just now',
      mentionRequired: 'This group only answers mentions. @ a member in your message.',
      createHint: 'Members can be changed later in group settings.',
      deleteMessage: 'Delete group',
      tokens: 'Every bot reply is a real model call and consumes tokens.',
      close: 'Close',
      discardConfirm: 'Discard unsaved changes?',
      advanced: 'Tools & discussion',
      workspace: 'Workspace',
      workspaceHint: 'Absolute root the bots may read and write. Empty uses the current workspace.',
      chooseWorkspace: 'Choose folder',
      workspaceClear: 'Clear',
      workspaceEmpty: 'No folder selected; using the current workspace',
      workspacePicking: 'Opening the folder picker…',
      toolsEnabled: 'Allow file tools',
      toolsEnabledHint: 'Read, write, list and search files inside the workspace.',
      allowShell: 'Allow command execution',
      allowShellHint: 'Let bots run PowerShell in the workspace. Higher risk; off by default.',
      botMentions: 'Allow bot-to-bot @',
      botMentionsHint: 'When a bot @mentions another member, that member continues the discussion.',
      autoApprove: 'Auto-approve',
      autoApproveHint: 'Automatically allow one-shot approval requests from group Agents instead of showing a prompt. Use only for trusted group tasks.',
      maxBotTurns: 'Reply cap',
      maxBotTurnsHint: 'Maximum bot turns per user message; each member gets at least its own reply rounds.',
      replyRounds: 'Reply rounds',
      replyRoundsHint: 'How many times this member speaks per discussion (1–5).',
      toolsBadge: 'Tools',
      shellBadge: 'Shell',
      mentionsBadge: 'Bot @',
      toolFailed: 'Tool failed',
      streaming: 'Generating…',
      agentMember: 'Run as Agent',
      agentMemberHint: 'Bind this member to a real DSH session with full tools, MCP, subagents and commands.',
      agentBadge: 'Agent',
      resetSession: 'Reset session',
      resetSessionHint: 'Clear the DSH session bound to this Agent; the next turn creates a fresh one.',
      testRoute: 'Test route',
      testingRoute: 'Testing…',
      testRouteHint: 'Send one minimal model request to check whether this provider/model works.',
      routeAvailable: 'Route available',
      routeMissing: 'Provider and model are not both selected',
      approvalTitle: 'Agent approval required',
      approvalWants: 'wants to use',
      approvalAllow: 'Allow once',
      approvalReject: 'Reject',
      agentRunning: 'Agent is running',
      agentError: 'Agent failed to start',
      review: 'Ask the room to review',
      agentLogs: 'Agent execution log',
      failedLogs: 'Runs to review',
      image: 'Image',
      openLink: 'Open link',
      copyLink: 'Copy link',
      openFile: 'Open',
      openWith: 'Open with…',
      revealFile: 'Show in Explorer',
      copyPath: 'Copy absolute path',
      edit: 'Edit',
      runNow: 'Run now',
      editMessage: 'Edit this message',
      editMessageConfirm: 'Send this edit? Once accepted, it replaces the original message and removes all later messages. File changes will not be undone.',
      stopBeforeEdit: 'Stop the current reply before editing a message.',
      updateTitle: 'Plugin update',
      currentVersion: 'Current',
      latestVersion: 'Latest',
      updateNotify: 'Notify me',
      updateNotifyHint: 'Show a Windows notification and panel badge when a release is available; do not install automatically.',
      updateAuto: 'Auto update',
      updateAutoHint: 'Download, verify and install a new release automatically; restart DSH to apply.',
      updateOff: 'Off',
      updateOffHint: 'Do not check GitHub automatically.',
      checkUpdate: 'Check now',
      installUpdate: 'Download and install',
      updatePendingRestart: 'A new version is installed; restart DSH to apply it.',
      attachFile: 'Attach image or file',
      removeAttachment: 'Remove attachment',
      attachmentOnly: '(attachment)',
      attachmentTooLarge: 'Each file must be 50 MB or smaller.',
    }

    const MODES = ['lead', 'all', 'mention']

    /** Read one JSON API result, translating failures into thrown errors. */
    async function api(body) {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
      let payload
      try {
        payload = await response.json()
      } catch {
        payload = undefined
      }
      if (!response.ok || payload === undefined || payload.ok !== true) {
        throw Object.assign(new Error(payload?.error || `请求失败（HTTP ${response.status}）`), { code: payload?.code, status: response.status })
      }
      return payload
    }

    /** Report a client runtime failure to the Host diagnostic log. */
    function reportClientError(message) {
      const line = String(message ?? '').slice(0, 1800)
      if (line.length === 0) return
      void api({ action: 'client-error', message: line }).catch(() => {})
    }

    /** Test one provider/model route from the settings page. */
    async function testRoute(provider, model) {
      const payload = await api({ action: 'test-route', provider, model })
      return payload.result
    }

    /** Copy text with a fallback for hosts without the async clipboard API. */
    async function copyToClipboard(value) {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(value)
          return true
        }
      } catch {
        // Fall through to the textarea fallback.
      }
      try {
        const area = document.createElement('textarea')
        area.value = value
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(area)
        return ok
      } catch {
        return false
      }
    }

    /** Format one ISO timestamp for the transcript. */
    function clock(iso) {
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
    }

    /** First provider/model pair, preferring the harness default route. */
    function defaultRoute(models, offset = 0) {
      const flattened = []
      for (const provider of models ?? []) {
        for (const model of provider.models ?? []) {
          flattened.push({ provider: provider.id, model: model.id })
        }
      }
      if (flattened.length === 0) return { provider: '', model: '' }
      const preferred = flattened.findIndex(route => route.provider === 'deepseek-account' && route.model === 'deepseek-flash')
      if (preferred >= 0) return flattened[(preferred + offset) % flattened.length]
      return flattened[offset % flattened.length]
    }

    /** Human-readable model label. */
    function modelLabel(models, provider, model) {
      for (const entry of models ?? []) {
        if (entry.id !== provider) continue
        const found = (entry.models ?? []).find(candidate => candidate.id === model)
        return found?.name ?? model
      }
      return model || '—'
    }

    /** Keep identical to the Host: fail closed on any unknown or partial name. */
    function parseMentions(text, members) {
      const ordered = [...members].sort((left, right) => right.name.length - left.name.length)
      const found = new Set(), invalid = []
      const plain = text.replace(/```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|``[^\n]*?``|`[^`\n]*`/g, ' ')
      const boundary = /[\s@，。！？；：、（）【】《》“”‘’…,.!?;:()[\]{}<>"']/u
      for (let at = plain.indexOf('@'); at !== -1; at = plain.indexOf('@', at + 1)) {
        if (at && /[\w.+%/\\-]/.test(plain[at - 1])) continue
        const start = at + 1
        const token = plain.slice(start).match(/^[^\s@，。！？；：、（）【】《》“”‘’…,!;?()[\]{}<>]*/u)[0]
        if (/^["']/.test(token)) continue
        const match = ordered.find(({ name }) => {
          if (!name || !plain.startsWith(name, start)) return false
          const end = start + name.length
          if (plain[end] === '.' && /[\p{L}\p{N}_]/u.test(plain[end + 1] ?? '')) return false
          return end === plain.length || boundary.test(plain[end])
        })
        // Exact names (including GPT4.1) win. Ambiguous @member/path must not broadcast.
        if (!match && (/[/\\]/.test(token) || /\.[a-z][\w-]*[.:]?$/i.test(token)) &&
          !ordered.some(({ name }) => name && plain.startsWith(name, start) && /[./\\]/.test(plain[start + name.length] ?? ''))) continue
        if (!match) invalid.push('@' + token.slice(0, 50))
        else { found.add(match.id); at += match.name.length }
      }
      return { mentions: [...found], invalid }
    }

    /** Replace the trailing @query with a mention. */
    function applyMention(draft, name) {
      return draft.replace(/@([^\s@]*)$/, `@${name} `)
    }

    /** Small inline icon set drawn with the current text color. */
    function Glyph({ name, size = 16 }) {
      const common = {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
        style: { display: 'block', flex: 'none' },
      }
      if (name === 'plus') return h('svg', common, h('path', { d: 'M12 5v14M5 12h14' }))
      if (name === 'send') return h('svg', common, h('path', { d: 'M4 12l16-8-6 16-3-6-7-2z' }))
      if (name === 'stop') return h('svg', common, h('rect', { x: 7, y: 7, width: 10, height: 10, rx: 2 }))
      if (name === 'refresh') return h('svg', common, h('path', { d: 'M20 11a8 8 0 10-2.3 5.7M20 4v7h-7' }))
      if (name === 'settings') return h('svg', common, h('path', { d: 'M12 3l1.2 2.4 2.6.6 1.9-1.9 2.2 2.2-1.9 1.9.6 2.6L21 12l-2.4 1.2-.6 2.6 1.9 1.9-2.2 2.2-1.9-1.9-2.6.6L12 21l-1.2-2.4-2.6-.6-1.9 1.9-2.2-2.2 1.9-1.9-.6-2.6L3 12l2.4-1.2.6-2.6-1.9-1.9 2.2-2.2 1.9 1.9 2.6-.6z' }), h('circle', { cx: 12, cy: 12, r: 3 }))
      if (name === 'trash') return h('svg', common, h('path', { d: 'M4 7h16M9 7V5h6v2M7 7l1 13h8l1-13M10 11v5M14 11v5' }))
      if (name === 'close') return h('svg', common, h('path', { d: 'M6 6l12 12M18 6L6 18' }))
      if (name === 'chat') return h('svg', common, h('path', { d: 'M21 12a8 8 0 01-8 8H5l-2 2V12a8 8 0 018-8h2a8 8 0 018 8z' }), h('path', { d: 'M8 11h8M8 15h5' }))
      if (name === 'copy') return h('svg', common, h('rect', { x: 9, y: 9, width: 11, height: 11, rx: 2 }), h('path', { d: 'M5 15V5a2 2 0 012-2h10' }))
      if (name === 'check') return h('svg', common, h('path', { d: 'M5 12l4 4L19 6' }))
      if (name === 'branch') return h('svg', common, h('circle', { cx: 6, cy: 5, r: 2 }), h('circle', { cx: 6, cy: 19, r: 2 }), h('circle', { cx: 18, cy: 7, r: 2 }), h('path', { d: 'M6 7v10M18 9v3a4 4 0 01-4 4H8' }))
      if (name === 'users') return h('svg', common, h('circle', { cx: 9, cy: 8, r: 3 }), h('path', { d: 'M3 20c0-3 2.7-5 6-5s6 2 6 5M16 6a3 3 0 010 6M18 20c0-2-.6-3.5-1.8-4.6' }))
      if (name === 'spark') return h('svg', common, h('path', { d: 'M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z' }), h('path', { d: 'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z' }))
      return h('svg', common)
    }

    /** Round avatar with an emoji and a colored ring. */
    function Avatar({ emoji, color, size = 32 }) {
      return h('span', {
        className: 'gc-avatar',
        style: { width: size, height: size, borderColor: color || '#8b8b8b', fontSize: Math.max(14, size * 0.52) },
        'aria-hidden': true,
      }, emoji || '🤖')
    }

    /** Small mode label. */
    function modeLabel(t, mode) {
      if (mode === 'all') return t('modeAll')
      if (mode === 'mention') return t('modeMention')
      return t('modeLead')
    }

    const PAGE = 100
    const JOURNAL = 'group-chat-room:'
    const emptyComposer = () => ({ text: '', attachments: [] })
    const phaseLabel = {
      waiting: '等待中', preparing: '准备中', running: '执行中', done: '完成', completed: '完成',
      stopping: '正在确认停止', 'stop-failed': '停止失败，仍在执行', stopped: '已停止',
      error: '失败', unknown: '结果待确认', limited: '达到输出上限', truncated: '输出被截断',
      silent: '已结束，未回复', 'tools-only': '仅执行工具，未回复',
      interrupted: '执行中断', aborted: '已取消', blocked: '执行受阻',
    }
    const isBusy = room => room?.running || room?.agentPending?.length > 0 || room?.agentTurns?.some(turn =>
      ['waiting', 'preparing', 'running', 'stopping', 'stop-failed'].includes(turn.status))
    const failedLog = status => ['silent', 'tools-only', 'unknown', 'truncated', 'limited', 'error', 'blocked', 'interrupted', 'stop-failed'].includes(status)
    const tailId = room => room.messages.findLast(message => !message.streaming && !message.temporary)?.id
    const nearBottom = node => node.scrollHeight - node.scrollTop - node.clientHeight < 48

    // Store a room's draft and outbox in one write. Never dequeue on dispatch.
    function readJournal(id) {
      const value = JSON.parse(window.localStorage.getItem(JOURNAL + id) ?? 'null')
      if (value === null) return { draft: emptyComposer(), queue: [] }
      if (!Array.isArray(value.queue) || typeof value.draft?.text !== 'string' || !Array.isArray(value.draft.attachments)) {
        throw new Error('本地草稿或发件箱无法读取，已保留原记录。')
      }
      return value
    }

    function migrateQueue() {
      const key = 'group-chat-queued'
      const raw = window.localStorage.getItem(key)
      if (!raw) return
      const records = JSON.parse(raw)
      if (!Array.isArray(records)) throw new Error('旧发送队列无法读取。')
      // Persist generated identities before copying; a partial migration is safe to resume.
      const entries = records.map(item => ({ ...item, requestId: item.requestId || crypto.randomUUID() }))
      window.localStorage.setItem(key, JSON.stringify(entries))
      for (const item of entries) {
        const room = readJournal(item.groupId)
        if (room.queue.some(other => item.requestId === other.requestId)) continue
        room.queue.push({ ...item, phase: 'failed', reason: '旧版排队消息，请确认后重试' })
        window.localStorage.setItem(JOURNAL + item.groupId, JSON.stringify(room))
      }
      window.localStorage.removeItem(key)
    }

    function mergeRoom(previous, next) {
      if (!previous) return next
      const incoming = next.messages ?? []
      const persisted = previous.messages.filter(message => !message.streaming && !message.temporary)
      const count = next.messageCount ?? incoming.length
      const offset = count - incoming.length
      const start = persisted.findIndex(item => item.id === incoming[0]?.id)
      // A short action snapshot must not collapse previously paged history. Only
      // splice at a verified overlap; a clear/edit may have replaced the tail.
      const prefix = start > 0 && offset > 0 ? persisted.slice(Math.max(0, start - offset), start) : []
      const messages = [...prefix, ...incoming]
      if (next.running) {
        const ids = new Set(messages.map(message => message.id))
        for (const message of previous.messages) {
          if (message.streaming && !ids.has(message.id)) messages.push(message)
        }
      }
      return { ...next, messages }
    }

    function mergeSnapshot(current, payload) {
      if (!current) return payload
      if (payload.state.revision <= current.state.revision) return current
      const rooms = new Map(current.state.groups.map(room => [room.id, room]))
      const groups = payload.state.groups.map(room => mergeRoom(rooms.get(room.id), room))
      return { ...current, ...payload, state: { ...payload.state, groups } }
    }

    // A snapshot can arrive after newer deltas. Replay those deltas over the
    // snapshot rather than discarding the snapshot's unrelated room updates.
    function reduceEvent(data, event) {
      if (!data || event.revision <= data.state.revision) return data
      const next = applyStreamEvent(data, event)
      const state = { ...next.state, revision: event.revision }
      if (event.type === 'update' && event.update) state.update = event.update
      if (event.type === 'approval-request' || event.type === 'approval-resolved') {
        state.groups = state.groups.map(room => {
          if (room.id !== (event.approval?.groupId ?? event.groupId)) return room
          const approvals = (room.approvals ?? []).filter(item => item.id !== (event.approval?.id ?? event.id))
          if (event.type === 'approval-request' && event.approval) approvals.push(event.approval)
          return { ...room, approvals }
        })
      }
      return { ...next, state }
    }

    /** Merge one SSE chat event into the loaded panel data. */
    function applyStreamEvent(data, event) {
      if (data === undefined || data.state === undefined || !Array.isArray(data.state.groups)) return data
      let changed = false
      const groups = data.state.groups.map(group => {
        if (group.id !== event.groupId) return group
        if (event.type === 'group-unread') {
          changed = true
          return { ...group, unread: true }
        }
        const messages = Array.isArray(group.messages) ? group.messages : []
        if (event.type === 'agent-stream' && event.messageId !== undefined) {
          const index = messages.findIndex(message => message.id === event.messageId)
          if (index < 0) return group
          changed = true
          const target = messages[index]
          const next = { ...target, stream: `${target.stream ?? ''}${event.text ?? ''}`.slice(-4000) }
          return { ...group, messages: messages.map((message, at) => at === index ? next : message) }
        }
        if (event.type === 'agent-log' && event.message !== undefined) {
          const index = messages.findIndex(message => message.id === event.message.id)
          changed = true
          return {
            ...group,
            messages: index >= 0
              ? messages.map((message, at) => at === index ? event.message : message)
              : [...messages, event.message],
          }
        }
        if (event.type === 'agent-message' && event.message !== undefined) {
          if (messages.some(message => message.id === event.message.id)) return group
          changed = true
          return { ...group, messages: [...messages, event.message] }
        }
        if (event.type === 'notice') {
          changed = true
          return {
            ...group,
            messages: [...messages, {
              id: `notice-${event.revision}`, temporary: true,
              role: 'system',
              name: 'System',
              emoji: '💬',
              text: event.text ?? '',
              at: new Date().toISOString(),
            }],
          }
        }
        const index = messages.findIndex(message => message.id === event.messageId)
        if (event.type === 'turn-start') {
          if (index >= 0) return group
          changed = true
          return {
            ...group,
            messages: [...messages, {
              id: event.messageId,
              role: 'bot',
              memberId: event.memberId,
              name: event.name,
              emoji: event.emoji,
              color: event.color,
              provider: event.provider,
              model: event.model,
              text: '',
              at: new Date().toISOString(),
              streaming: true,
              tools: [],
            }],
          }
        }
        if (index < 0) return group
        const target = messages[index]
        if (event.type === 'delta') {
          if (target.streaming !== true) return group
          changed = true
          const next = { ...target, text: `${target.text ?? ''}${event.text ?? ''}` }
          return { ...group, messages: messages.map((message, at) => at === index ? next : message) }
        }
        if (event.type === 'tool') {
          if (target.streaming !== true) return group
          changed = true
          const next = {
            ...target,
            tools: [...(Array.isArray(target.tools) ? target.tools : []), {
              name: event.tool,
              ok: event.ok !== false,
              detail: event.detail ?? '',
              ...event.ok === false && typeof event.command === 'string' ? { command: event.command } : {},
              ...event.ok === false && typeof event.output === 'string' ? { output: event.output } : {},
            }],
          }
          return { ...group, messages: messages.map((message, at) => at === index ? next : message) }
        }
        if (event.type === 'turn-end') {
          changed = true
          const next = {
            ...target,
            text: event.text ?? target.text,
            streaming: false,
            tools: Array.isArray(event.tools) ? event.tools : target.tools,
            ...event.error === true ? { error: true } : {},
            ...typeof event.errorDetail === 'string' && event.errorDetail.length > 0 ? { errorDetail: event.errorDetail } : {},
          }
          return { ...group, messages: messages.map((message, at) => at === index ? next : message) }
        }
        return group
      })
      return changed ? { ...data, state: { ...data.state, groups } } : data
    }

    /** One labelled checkbox row used by the advanced group settings. */
    function ToggleRow({ label, hint, checked, disabled = false, onChange }) {
      return h('label', { className: disabled ? 'gc-toggle gc-toggle-disabled' : 'gc-toggle' },
        h('input', {
          type: 'checkbox',
          checked,
          disabled,
          onChange: event => onChange(event.target.checked),
        }),
        h('span', { className: 'gc-toggle-copy' },
          h('strong', {}, label),
          h('span', { className: 'gc-toggle-hint' }, hint),
        ),
      )
    }

    /** Modal shell shared by the editor and confirmations. */
    function Modal({ title, onClose, children, footer, width = 640, t }) {
      useEffect(() => {
        const onKey = event => {
          if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])
      return h('div', { className: 'gc-overlay', role: 'presentation' },
        h('div', {
          className: 'gc-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': title,
          style: { width: `min(${width}px, calc(100vw - 48px))` },
        },
          h('header', { className: 'gc-modal-head' },
            h('h2', { className: 'gc-modal-title' }, title),
            h('button', { type: 'button', className: 'gc-icon-btn', 'aria-label': t ? t('close') : 'Close', onClick: onClose }, h(Glyph, { name: 'close' })),
          ),
          h('div', { className: 'gc-modal-body' }, children),
          footer === undefined ? undefined : h('footer', { className: 'gc-modal-foot' }, footer),
        ),
        h('button', { type: 'button', className: 'gc-overlay-dismiss', 'aria-label': t ? t('close') : 'Close', tabIndex: -1, onClick: onClose }),
      )
    }

    /** One member editor row. */
    function MemberRow({ t, member, models, canRemove, onChange, onRemove, onLead, onTest, testing = false, testResult }) {
      const routeValue = `${member.provider}::${member.model}`
      const available = (models ?? []).some(provider => provider.id === member.provider
        && (provider.models ?? []).some(model => model.id === member.model))
      const missingRoute = member.provider.length > 0 && member.model.length > 0 && !available
      return h('div', { className: member.isAgent === true ? 'gc-member-card gc-member-agent' : 'gc-member-card' },
        h('div', { className: 'gc-member-row' },
          h('label', { className: 'gc-field gc-field-emoji' },
            h('span', { className: 'gc-label' }, t('memberEmoji')),
            h('input', {
              className: 'gc-input gc-input-emoji',
              value: member.emoji,
              maxLength: 8,
              onChange: event => onChange({ ...member, emoji: event.target.value }),
            }),
          ),
          h('label', { className: 'gc-field gc-field-name' },
            h('span', { className: 'gc-label' }, t('memberName')),
            h('input', {
              className: 'gc-input',
              value: member.name,
              maxLength: 40,
              placeholder: '小深',
              onChange: event => onChange({ ...member, name: event.target.value }),
            }),
          ),
          h('label', { className: 'gc-field gc-field-model' },
            h('span', { className: 'gc-label' }, t('memberModel')),
            h('select', {
              className: 'gc-select',
              value: routeValue,
              onChange: event => {
                const [provider, model] = event.target.value.split('::')
                onChange({ ...member, provider, model })
              },
            },
              (models ?? []).map(provider => h('optgroup', {
                key: provider.id,
                label: provider.name,
              }, (provider.models ?? []).map(model => h('option', {
                key: `${provider.id}::${model.id}`,
                value: `${provider.id}::${model.id}`,
              }, model.name)))),
              missingRoute ? h('option', { value: routeValue }, `${member.provider} · ${member.model}（不可用）`) : undefined,
              routeValue === '::' ? h('option', { value: '::' }, t('modelMissing')) : undefined,
            ),
          ),
          h('div', { className: 'gc-member-actions' },
            h('button', {
              type: 'button',
              className: testResult?.ok === true ? 'gc-chip gc-chip-route-ok' : 'gc-chip',
              disabled: testing,
              title: t('testRouteHint'),
              onClick: onTest,
            }, testing ? t('testingRoute') : t('testRoute')),
            member.isAgent === true ? h('span', { className: 'gc-chip gc-chip-agent' }, t('agentBadge')) : undefined,
            member.isAgent === true && member.sessionId ? h('button', {
              type: 'button',
              className: 'gc-chip',
              title: t('resetSessionHint'),
              onClick: () => onChange({ ...member, sessionId: '' }),
            }, t('resetSession')) : undefined,
            h('button', {
              type: 'button',
              className: member.isLead ? 'gc-chip gc-chip-active' : 'gc-chip',
              onClick: onLead,
              'aria-pressed': member.isLead === true,
            }, member.isLead ? t('lead') : t('setLead')),
            h('button', {
              type: 'button',
              className: 'gc-icon-btn gc-danger',
              disabled: !canRemove,
              'aria-label': t('removeMember'),
              title: t('removeMember'),
              onClick: onRemove,
            }, h(Glyph, { name: 'trash' })),
          ),
        ),
        h('label', { className: 'gc-field' },
          h('span', { className: 'gc-label' }, t('memberPersona')),
          h('textarea', {
            className: 'gc-textarea gc-persona',
            rows: 2,
            maxLength: 4000,
            value: member.persona,
            placeholder: t('memberPersonaPlaceholder'),
            onChange: event => onChange({ ...member, persona: event.target.value }),
          }),
        ),
        h('div', { className: 'gc-member-options' },
          h('label', { className: 'gc-field gc-field-compact' },
            h('span', { className: 'gc-label' }, t('replyRounds')),
            h('select', {
              className: 'gc-select',
              value: String(member.replyRounds ?? 1),
              onChange: event => onChange({ ...member, replyRounds: Number(event.target.value) }),
            }, [1, 2, 3, 4, 5].map(count => h('option', { key: count, value: String(count) }, String(count)))),
          ),
          h('span', { className: 'gc-hint' }, t('replyRoundsHint')),
        ),
        h(ToggleRow, {
          label: t('agentMember'),
          hint: t('agentMemberHint'),
          checked: member.isAgent === true,
          onChange: checked => onChange({ ...member, isAgent: checked, ...checked ? {} : { sessionId: '' } }),
        }),
        testResult === undefined ? undefined : h('div', {
          className: testResult.ok === true ? 'gc-route-result gc-route-result-ok' : 'gc-route-result gc-route-result-error',
        },
          testResult.ok === true
            ? `✓ ${t('routeAvailable')} · ${testResult.latencyMs}ms`
            : `✗ ${testResult.title}${testResult.hint ? ` — ${testResult.hint}` : ''}`,
          testResult.error ? h('span', { className: 'gc-route-raw', title: testResult.error }, testResult.error.slice(0, 300)) : undefined,
        ),
      )
    }

    /** Editor for creating or updating one room. */
    function GroupEditor({ t, initial, models, defaultRoot = '', pickDirectory, testRoute, busy = false, serverError = '', onCancel, onSave, onDelete, onClear, onReset }) {
      const [draft, setDraft] = useState(() => JSON.parse(JSON.stringify(initial)))
      const [error, setError] = useState('')
      const [saving, setSaving] = useState(false)
      const [picking, setPicking] = useState(false)
      const [testingId, setTestingId] = useState('')
      const [testResults, setTestResults] = useState({})
      const editing = initial.id !== undefined
      const [clearMode, setClearMode] = useState('messages')
      const dirty = JSON.stringify(draft) !== JSON.stringify(initial)
      const close = () => {
        if (!dirty || window.confirm(t('discardConfirm'))) onCancel()
      }
      const update = patch => setDraft(current => ({ ...current, ...patch }))
      const updateMember = (index, member) => setDraft(current => ({
        ...current,
        members: current.members.map((candidate, at) => at === index ? member : candidate),
      }))
      const testMember = async member => {
        if (testingId !== '' || typeof testRoute !== 'function') return
        const provider = String(member.provider ?? '').trim()
        const model = String(member.model ?? '').trim()
        if (provider.length === 0 || model.length === 0) {
          setTestResults(current => ({ ...current, [member.id]: { ok: false, title: t('routeMissing'), hint: '', latencyMs: 0 } }))
          return
        }
        setTestingId(member.id)
        try {
          const result = await testRoute(provider, model)
          setTestResults(current => ({ ...current, [member.id]: result }))
        } catch (failure) {
          setTestResults(current => ({
            ...current,
            [member.id]: { ok: false, title: failure instanceof Error ? failure.message : String(failure), hint: '', latencyMs: 0 },
          }))
        } finally {
          setTestingId('')
        }
      }
      const removeMember = index => setDraft(current => {
        if (current.members.length <= 1) {
          setError(t('noMembers'))
          return current
        }
        const members = current.members.filter((_member, at) => at !== index)
        if (!members.some(member => member.isLead)) members[0] = { ...members[0], isLead: true }
        return { ...current, members }
      })
      const makeLead = index => setDraft(current => ({
        ...current,
        members: current.members.map((member, at) => ({ ...member, isLead: at === index })),
      }))
      const addMember = () => setDraft(current => {
        if (current.members.length >= 6) {
          setError(t('maxMembers'))
          return current
        }
        const route = defaultRoute(models, current.members.length)
        const member = {
          id: `new-${Date.now()}-${current.members.length}`,
          name: `机器人 ${current.members.length + 1}`,
          emoji: '🤖',
          color: '#6366f1',
          provider: route.provider,
          model: route.model,
          persona: '',
          isLead: false,
          replyRounds: 1,
        }
        return { ...current, members: [...current.members, member] }
      })
      const save = async () => {
        if (saving || busy) return
        setError('')
        if (!editing && (models ?? []).length === 0) {
          setError(t('noModels'))
          return
        }
        if (draft.name.trim().length === 0) { setError(t('nameRequired')); return }
        const names = new Set()
        for (const member of draft.members) {
          const name = member.name.trim()
          if (name.length === 0) { setError(t('memberNameRequired')); return }
          if (names.has(name)) { setError(t('duplicateMember')); return }
          names.add(name)
        }
        setSaving(true)
        try {
          await onSave({
            name: draft.name.trim(),
            mode: draft.mode,
            leadId: draft.members.find(member => member.isLead)?.id,
            workspace: draft.workspace ?? '',
            toolsEnabled: draft.toolsEnabled !== false,
            allowShell: draft.allowShell === true,
            botMentions: draft.botMentions !== false,
            autoApprove: draft.autoApprove === true,
            maxBotTurns: draft.maxBotTurns ?? 3,
            members: draft.members.map(member => ({
              ...member,
              name: member.name.trim(),
              provider: member.provider,
              model: member.model,
            })),
          })
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setSaving(false)
        }
      }
      return h(Modal, {
        title: editing ? t('settings') : t('newGroup'),
        onClose: close,
        width: 700,
        t,
        footer: h('div', { className: 'gc-modal-actions' },
          editing ? h('button', {
            type: 'button',
            className: 'gc-btn gc-btn-ghost gc-danger-text',
            disabled: saving || busy,
            onClick: () => { if (window.confirm(t('deleteConfirm'))) void onDelete() },
          }, h(Glyph, { name: 'trash' }), t('delete')) : undefined,
          editing ? h('select', { value: clearMode, 'aria-label': '清理范围', disabled: saving || busy,
            onChange: event => setClearMode(event.target.value) },
            h('option', { value: 'messages' }, '仅清空消息'),
            h('option', { value: 'sessions' }, '仅重置 Agent 会话'),
            h('option', { value: 'both' }, '清空消息并重置会话')) : undefined,
          editing ? h('button', {
            type: 'button', className: 'gc-btn gc-btn-ghost', disabled: saving || busy,
            onClick: () => {
              const prompt = clearMode === 'sessions' ? '重置所有 Agent 会话？群聊历史仍保留并可能作为新任务输入。'
                : clearMode === 'both' ? '清空本群全部消息并重置所有 Agent 会话？' : `${t('clearConfirm')} Agent 将继续使用原会话和上下文。`
              if (!window.confirm(`${prompt}原 DSH 会话不会被删除，文件修改不会撤销。`)) return
              if (clearMode === 'sessions') void onReset()
              else void onClear(clearMode === 'both')
            },
          }, clearMode === 'sessions' ? '重置' : t('clear')) : h('span'),
          h('span', { className: 'gc-spacer' }),
          h('button', { type: 'button', className: 'gc-btn gc-btn-ghost', disabled: saving || busy, onClick: close }, t('cancel')),
          h('button', {
            type: 'button',
            className: 'gc-btn gc-btn-primary',
            disabled: saving || busy || (!editing && (models ?? []).length === 0),
            onClick: () => { void save() },
          }, editing ? t('save') : t('create')),
        ),
      },
        serverError.length > 0 ? h('p', { className: 'gc-form-error', role: 'alert' }, serverError) : undefined,
        error.length > 0 ? h('p', { className: 'gc-form-error', role: 'alert' }, error) : undefined,
        (models ?? []).length === 0 ? h('p', { className: 'gc-form-warn' }, t('noModels')) : undefined,
        h('label', { className: 'gc-field' },
          h('span', { className: 'gc-label' }, t('name')),
          h('input', {
            className: 'gc-input gc-input-lg',
            value: draft.name,
            maxLength: 60,
            autoFocus: true,
            onChange: event => update({ name: event.target.value }),
          }),
        ),
        h('div', { className: 'gc-mode-grid', role: 'radiogroup', 'aria-label': t('mode') },
          MODES.map(mode => h('button', {
            key: mode,
            type: 'button',
            role: 'radio',
            'aria-checked': draft.mode === mode,
            className: draft.mode === mode ? 'gc-mode gc-mode-active' : 'gc-mode',
            onClick: () => update({ mode }),
          },
            h('strong', {}, modeLabel(t, mode)),
            h('span', {}, t(mode === 'all' ? 'modeAllHint' : mode === 'mention' ? 'modeMentionHint' : 'modeLeadHint')),
          )),
        ),
        h('div', { className: 'gc-advanced' },
          h('div', { className: 'gc-section-head' },
            h('span', { className: 'gc-section-title' }, t('advanced')),
          ),
          h('div', { className: 'gc-field' },
            h('span', { className: 'gc-label' }, t('workspace')),
            h('div', { className: 'gc-workspace-row' },
              h('input', {
                className: 'gc-input',
                value: draft.workspace ?? '',
                placeholder: defaultRoot || t('workspaceEmpty'),
                readOnly: true,
                title: draft.workspace ?? defaultRoot,
              }),
              pickDirectory === undefined ? undefined : h('button', {
                type: 'button',
                className: 'gc-btn gc-btn-ghost gc-workspace-pick',
                disabled: picking,
                onClick: async () => {
                  if (picking) return
                  setPicking(true)
                  setError('')
                  try {
                    const picked = await pickDirectory()
                    if (typeof picked === 'string' && picked.length > 0) update({ workspace: picked })
                  } catch (failure) {
                    setError(failure instanceof Error ? failure.message : String(failure))
                  } finally {
                    setPicking(false)
                  }
                },
              }, picking ? t('workspacePicking') : t('chooseWorkspace')),
              (draft.workspace ?? '').length > 0 ? h('button', {
                type: 'button',
                className: 'gc-btn gc-btn-ghost',
                onClick: () => update({ workspace: '' }),
              }, t('workspaceClear')) : undefined,
            ),
            h('span', { className: 'gc-hint' }, t('workspaceHint')),
          ),
          h('div', { className: 'gc-toggle-stack' },
            h(ToggleRow, {
              label: t('toolsEnabled'),
              hint: t('toolsEnabledHint'),
              checked: draft.toolsEnabled !== false,
              onChange: checked => update({ toolsEnabled: checked, ...checked ? {} : { allowShell: false } }),
            }),
            h(ToggleRow, {
              label: t('allowShell'),
              hint: t('allowShellHint'),
              checked: draft.allowShell === true,
              disabled: draft.toolsEnabled === false,
              onChange: checked => update({ allowShell: checked }),
            }),
            h(ToggleRow, {
              label: t('botMentions'),
              hint: t('botMentionsHint'),
              checked: draft.botMentions !== false,
              onChange: checked => update({ botMentions: checked }),
            }),
            h(ToggleRow, {
              label: t('autoApprove'),
              hint: t('autoApproveHint'),
              checked: draft.autoApprove === true,
              onChange: checked => update({ autoApprove: checked }),
            }),
          ),
          h('label', { className: 'gc-field' },
            h('span', { className: 'gc-label' }, t('maxBotTurns')),
            h('select', {
              className: 'gc-select gc-select-small',
              value: String(draft.maxBotTurns ?? 3),
              disabled: draft.botMentions === false,
              onChange: event => update({ maxBotTurns: Number(event.target.value) }),
            }, [1, 2, 3, 4, 5, 6, 7, 8].map(count => h('option', { key: count, value: String(count) }, String(count)))),
            h('span', { className: 'gc-hint' }, t('maxBotTurnsHint')),
          ),
        ),
        h('div', { className: 'gc-section-head' },
          h('span', { className: 'gc-section-title' }, t('members')),
          h('button', {
            type: 'button',
            className: 'gc-btn gc-btn-ghost gc-btn-sm',
            disabled: draft.members.length >= 6,
            title: draft.members.length >= 6 ? t('maxMembers') : undefined,
            onClick: addMember,
          }, h(Glyph, { name: 'plus' }), t('addMember')),
        ),
        draft.members.map((member, index) => h(MemberRow, {
          key: member.id ?? index,
          t,
          member,
          models,
          canRemove: draft.members.length > 1,
          onChange: next => updateMember(index, next),
          onRemove: () => removeMember(index),
          onLead: () => makeLead(index),
          onTest: () => { void testMember(member) },
          testing: testingId === member.id,
          testResult: testResults[member.id],
        })),
        h('p', { className: 'gc-hint' }, t('tokens')),
        h('p', { className: 'gc-hint' }, t('createHint')),
      )
    }

    /** Modal with the full failure reason for one tool/model error. */
    function ErrorDialog({ t, detail, onClose }) {
      useEffect(() => {
        if (detail === undefined) return undefined
        const onKey = event => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [detail, onClose])
      if (detail === undefined) return undefined
      const title = detail.kind === 'tool'
        ? `${t('errorTool')} · ${detail.name} / ${detail.tool}`
        : `${t('errorModel')} · ${detail.name}`
      return h('div', {
        className: 'gc-modal-backdrop',
        role: 'presentation',
        onClick: onClose,
      },
        h('section', {
          className: 'gc-modal gc-error-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': t('errors'),
          onClick: event => event.stopPropagation(),
        },
          h('div', { className: 'gc-modal-head' },
            h('strong', { className: 'gc-modal-title' }, `⚠ ${title}`),
            h('button', { type: 'button', className: 'gc-modal-close', onClick: onClose, 'aria-label': t('close') }, '×'),
          ),
          h('div', { className: 'gc-modal-body' },
            h('div', { className: 'gc-error-diagnosis' },
              h('strong', {}, classifyFailure(detail.detail).title),
              h('span', {}, classifyFailure(detail.detail).hint),
            ),
            h('div', { className: 'gc-error-detail' }, detail.detail),
            detail.command ? h('div', { className: 'gc-error-block' },
              h('div', { className: 'gc-error-label' }, t('errorCommand')),
              h('pre', { className: 'gc-error-pre' }, detail.command),
            ) : undefined,
            detail.output ? h('div', { className: 'gc-error-block' },
              h('div', { className: 'gc-error-label' }, t('errorOutput')),
              h('pre', { className: 'gc-error-pre gc-error-output' }, detail.output),
            ) : undefined,
            detail.kind === 'model' ? h('pre', { className: 'gc-error-pre' }, detail.text) : undefined,
            detail.kind === 'tool' && detail.command === undefined && detail.output === undefined
              ? h('p', { className: 'gc-error-note' }, t('errorLegacy'))
              : undefined,
          ),
        ),
      )
    }

    /** Collapsible execution-log card with its own scroll area. */
    function LogCard({ t, groupId, message, onReview, onCopy, onFork, copied, forking }) {
      const [open, setOpen] = useState(message.status === 'running')
      const [archive, setArchive] = useState({})
      const [manuallyToggled, setManuallyToggled] = useState(false)
      const openFullLog = async () => {
        if (!groupId || archive.loading) return
        setArchive({ loading: true })
        try {
          const result = await api({ action: 'full-log', groupId, messageId: message.id })
          if (typeof result.text !== 'string') throw new Error('日志内容无效')
          setArchive({ text: result.text })
          setOpen(true)
          setManuallyToggled(true)
        } catch (error) { setArchive({ error: error.message }) }
      }
      const bodyRef = useRef(null)
      const followLog = useRef(true)
      useEffect(() => {
        if (message.status === 'running' && !manuallyToggled) setOpen(true)
      }, [message.status, manuallyToggled])
      useEffect(() => {
        if (!open) return
        const element = bodyRef.current
        if (element && followLog.current) element.scrollTop = element.scrollHeight
      }, [open, message.text, message.stream])
      const toggle = () => {
        setManuallyToggled(true)
        setOpen(current => !current)
      }
      return h('section', { className: failedLog(message.status) ? 'gc-log gc-log-error' : 'gc-log' },
        h('div', {
          className: 'gc-log-head',
          role: 'button',
          tabIndex: 0,
          'aria-expanded': open,
          onClick: toggle,
          onKeyDown: event => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              toggle()
            }
          },
        },
          h('span', { className: 'gc-log-badge' }, '⚙️ Agent'),
          h('strong', { className: 'gc-log-title', title: message.name }, message.name),
          message.status === 'running'
            ? h('span', { className: 'gc-log-status' }, t('agentRunning'))
            : h('span', { className: 'gc-log-status' }, phaseLabel[message.status] ?? '结果待确认'),
          onReview === undefined ? undefined : h('button', {
            type: 'button',
            className: 'gc-link gc-review-link',
            onClick: event => { event.stopPropagation(); onReview(message) },
          }, t('review')),
          h('span', { className: 'gc-log-toggle', 'aria-hidden': true }, open ? '▾' : '▸'),
        ),
        message.logTruncated || message.fullLogAvailable ? h('div', { className: 'gc-log-diagnosis' },
          h('span', {}, archive.text !== undefined ? '完整日志快照 · 不随新内容更新' : message.logTruncated ? '当前仅显示最近日志，较早内容已省略。' : '可读取完整日志。'),
          message.fullLogAvailable && groupId ? h('button', { type: 'button', className: 'gc-link', disabled: archive.loading,
            onClick: archive.text === undefined ? openFullLog : () => { setArchive({}); followLog.current = true } },
            archive.loading ? '正在读取…' : archive.text !== undefined ? '返回最近日志' : '查看完整日志')
            : h('span', {}, '完整日志不可用，请核对原 DSH 会话。'),
          archive.error ? h('span', { role: 'alert' }, `日志读取失败：${archive.error}`) : undefined) : undefined,
        open && archive.text !== undefined ? h('pre', { className: 'gc-log-body', key: 'full' }, archive.text)
          : open ? h('pre', { className: 'gc-log-body', ref: bodyRef, onScroll: event => { followLog.current = nearBottom(event.currentTarget) } },
          (message.text ?? '').length > 0 ? `${message.text}\n` : '',
          (message.stream ?? '').length > 0
            ? h(React.Fragment, {}, message.stream, h('span', { className: 'gc-caret', 'aria-hidden': true }))
            : (message.text ?? '').length > 0 ? undefined : phaseLabel[message.status] ?? '暂无日志',
        ) : undefined,
        message.errorDetail ? h('div', { className: 'gc-log-diagnosis' },
          h('strong', {}, classifyFailure(message.errorDetail).title),
          h('span', {}, classifyFailure(message.errorDetail).hint),
          h('small', {}, message.errorDetail.slice(0, 500)),
        ) : undefined,
        !onCopy || !onFork ? undefined : h(MessageActions, { t, message: archive.text === undefined ? message : { ...message, text: archive.text, stream: '' }, copied, forking, onCopy, onFork }),
      )
    }

    /** Copy/fork controls shown under every message. */
    function MessageActions({ t, message, copied, forking, onCopy, onFork, onEdit }) {
      return h('div', { className: 'gc-msg-actions' },
        typeof onEdit === 'function' ? h('button', {
          type: 'button',
          className: 'gc-msg-action',
          title: t('editMessage'),
          'aria-label': t('editMessage'),
          onClick: () => onEdit(message),
        }, h('span', { 'aria-hidden': true }, '✎')) : undefined,
        h('button', {
          type: 'button',
          className: 'gc-msg-action',
          title: copied ? t('copied') : t('copy'),
          'aria-label': copied ? t('copied') : t('copy'),
          onClick: () => { void onCopy(message) },
        }, h(Glyph, { name: copied ? 'check' : 'copy', size: 14 })),
        h('button', {
          type: 'button',
          className: 'gc-msg-action',
          title: forking ? t('forking') : t('forkHint'),
          'aria-label': forking ? t('forking') : t('fork'),
          disabled: forking,
          onClick: () => { void onFork(message) },
        }, h(Glyph, { name: 'branch', size: 14 })),
      )
    }

    /** One compact line that expands all failed runs from the latest round. */
    function FailedLogsSummary({ t, groupId, logs, onReview, onCopy, onFork, copiedId, forkingId }) {
      const [open, setOpen] = useState(false)
      if (logs.length === 0) return undefined
      return h('section', { className: 'gc-failed-summary' },
        h('button', {
          type: 'button',
          className: 'gc-failed-head',
          'aria-expanded': open,
          onClick: () => setOpen(current => !current),
        },
          h('span', {}, `⚠ ${t('failedLogs')} · ${logs.length}`),
          h('span', { className: 'gc-failed-chevron', 'aria-hidden': true }, open ? '▾' : '▸'),
        ),
        open ? h('div', { className: 'gc-failed-body' },
          logs.map(log => h(LogCard, {
            key: log.id,
            t,
            message: log, groupId,
            onReview,
            onCopy,
            onFork,
            copied: copiedId === log.id,
            forking: forkingId === log.id,
          })),
        ) : undefined,
      )
    }

    /** Render Markdown links and local images as actionable content. */
    function RichText({ t, text, groupId, onOpenFile, onPreviewImage, onOpenExternal, onContextMenu }) {
      const source = String(text ?? '')
      const pattern = /!\[([^\]]*)\]\(\s*(<[^>]+>|[^)\s]+)\s*\)|\[([^\]]+)\]\(\s*(<[^>]+>|[^)\s]+)\s*\)/g
      const nodes = []
      let cursor = 0
      let match
      let index = 0
      const cleanTarget = value => {
        const trimmed = String(value ?? '').trim()
        return trimmed.startsWith('<') && trimmed.endsWith('>') ? trimmed.slice(1, -1) : trimmed
      }
      while ((match = pattern.exec(source)) !== null) {
        if (match.index > cursor) nodes.push(source.slice(cursor, match.index))
        const image = match[1] !== undefined
        const label = image ? match[1] : match[3]
        const target = cleanTarget(image ? match[2] : match[4])
        const external = /^(https?:|mailto:)/i.test(target)
        if (image) {
          const src = external ? target : `/group-chat/file?groupId=${encodeURIComponent(groupId)}&path=${encodeURIComponent(target)}`
          nodes.push(h('a', {
            key: `image-${index += 1}`,
            className: 'gc-image-link',
            href: external ? target : undefined,
            target: external ? '_blank' : undefined,
            rel: external ? 'noreferrer' : undefined,
            title: target,
            onClick: event => {
              event.preventDefault()
              if (onPreviewImage !== undefined) onPreviewImage({ src, alt: label || t('image'), path: target, external })
              else if (!external) onOpenFile(target)
            },
            onContextMenu: event => {
              event.preventDefault()
              if (typeof onContextMenu === 'function') onContextMenu(event, { kind: 'file', path: target, label: label || t('image') })
            },
          }, h('img', { className: 'gc-msg-image', src, alt: label || t('image'), loading: 'lazy' })))
        } else if (external) {
          nodes.push(h('a', {
            key: `link-${index += 1}`,
            className: 'gc-text-link',
            href: target,
            target: '_blank',
            rel: 'noreferrer',
            onClick: event => {
              event.preventDefault()
              if (onOpenExternal !== undefined) onOpenExternal(target)
              else window.open(target, '_blank', 'noopener,noreferrer')
            },
            onContextMenu: event => {
              event.preventDefault()
              if (typeof onContextMenu === 'function') onContextMenu(event, { kind: 'url', url: target, label })
            },
          }, label))
        } else {
          nodes.push(h('button', {
            key: `file-${index += 1}`,
            type: 'button',
            className: 'gc-file-link',
            title: target,
            onClick: () => onOpenFile(target),
            onContextMenu: event => {
              event.preventDefault()
              if (typeof onContextMenu === 'function') onContextMenu(event, { kind: 'file', path: target, label })
            },
          }, label))
        }
        cursor = pattern.lastIndex
      }
      if (cursor < source.length) nodes.push(source.slice(cursor))
      return nodes.length === 0 ? source : nodes
    }

    /** A one-line entry point for completed Agent execution logs. */
    function LogSummary({ t, logs, groupId, onOpen }) {
      const running = logs.filter(log => log.status === 'running')
      if (running.length > 0) return h('div', { className: 'gc-log-stack' }, running.map(log => h(LogCard, {
        key: log.id,
        t,
        message: log, groupId,
      })))
      return h('button', {
        type: 'button',
        className: 'gc-log-summary',
        title: t('agentLogs'),
        onClick: onOpen,
      }, `⚙ ${t('agentLogs')} · ${logs.length}`, h('span', { 'aria-hidden': true }, '▸'))
    }

    /** One transcript row. */
    function MessageRow({ t, message, models, onReview, onError, onCopy, onFork, onEdit, onOpenLogs, copied, forking, agentLogs = [], groupId, onOpenFile, onPreviewImage, onOpenExternal, onContextMenu }) {
      if (message.agentLog === true || message.role === 'log') {
        return h(LogSummary, {
          t,
          logs: [message], groupId,
          onOpen: () => { if (typeof onOpenLogs === 'function') onOpenLogs([message]) },
        })
      }
      if (message.role === 'system') {
        return h('div', { className: 'gc-system-wrap' },
          h('div', { className: 'gc-system' }, h('span', {}, message.text)),
          h(MessageActions, { t, message, copied, forking, onCopy, onFork }),
        )
      }
      const mine = message.role === 'user'
      const streaming = message.streaming === true
      const tools = Array.isArray(message.tools) ? message.tools : []
      const attachments = Array.isArray(message.attachments) ? message.attachments : []
      return h('article', { 'data-message-id': message.id, className: mine ? 'gc-msg gc-msg-mine' : 'gc-msg' },
        h(Avatar, { emoji: message.emoji, color: mine ? '#2563eb' : message.color, size: 30 }),
        h('div', { className: 'gc-msg-main' },
          h('div', { className: 'gc-msg-head' },
            h('span', { className: 'gc-msg-name' }, mine ? t('you') : message.name),
            mine ? undefined : h('span', { className: 'gc-msg-model' }, modelLabel(models, message.provider, message.model)),
            h('time', { className: 'gc-msg-time', dateTime: message.at }, clock(message.at)),
          ),
          h('div', { className: message.error === true ? 'gc-bubble gc-bubble-error' : streaming ? 'gc-bubble gc-bubble-streaming' : 'gc-bubble' },
            (message.text ?? '').length > 0
              ? h(RichText, { t, text: message.text, groupId, onOpenFile, onPreviewImage, onOpenExternal, onContextMenu })
              : streaming
                ? h('span', { className: 'gc-thinking', 'aria-label': t('streaming') }, h('i'), h('i'), h('i'))
                : '',
            streaming && (message.text ?? '').length > 0 ? h('span', { className: 'gc-caret', 'aria-hidden': true }) : undefined,
          ),
          attachments.length > 0 ? h('div', { className: 'gc-message-attachments' },
            attachments.map(item => item.kind === 'image'
              ? h('button', {
                key: item.id,
                type: 'button',
                className: 'gc-message-attachment-image',
                title: item.name,
                onClick: () => {
                  if (typeof onPreviewImage === 'function') onPreviewImage({
                    src: `/group-chat/file?groupId=${encodeURIComponent(groupId)}&path=${encodeURIComponent(item.path)}`,
                    alt: item.name,
                    path: item.path,
                  })
                },
              }, h('img', {
                src: `/group-chat/file?groupId=${encodeURIComponent(groupId)}&path=${encodeURIComponent(item.path)}`,
                alt: item.name,
              }))
              : h('button', {
                key: item.id,
                type: 'button',
                className: 'gc-message-attachment',
                title: item.path,
                onClick: () => { if (typeof onOpenFile === 'function') onOpenFile(item.path) },
              }, h('span', { 'aria-hidden': true }, '📄'), h('span', {}, item.name))),
          ) : undefined,
          tools.length > 0 ? h('div', { className: 'gc-tools' },
            tools.map((tool, index) => {
              const label = `${tool.ok === false ? '⚠' : '🔧'} ${tool.name}${tool.detail ? ` · ${tool.detail}` : ''}`
              if (tool.ok === false && typeof onError === 'function') {
                return h('button', {
                  key: `${tool.name}-${index}`,
                  type: 'button',
                  className: 'gc-tool gc-tool-error gc-tool-button',
                  title: tool.detail ?? '',
                  onClick: () => onError({
                    kind: 'tool',
                    name: message.name ?? 'Bot',
                    tool: tool.name,
                    detail: tool.detail ?? '',
                    command: tool.command,
                    output: tool.output,
                    at: message.at,
                  }),
                }, label)
              }
              return h('span', {
                key: `${tool.name}-${index}`,
                className: tool.ok === false ? 'gc-tool gc-tool-error' : 'gc-tool',
                title: tool.detail ?? '',
              }, label)
            }),
          ) : undefined,
          message.error === true && tools.every(tool => tool.ok !== false) && typeof onError === 'function'
            ? h('button', {
              type: 'button',
              className: 'gc-model-error',
              onClick: () => onError({
                kind: 'model',
                name: message.name ?? 'Bot',
                detail: message.errorDetail ?? (message.text ?? '').slice(0, 200),
                text: message.text ?? '',
                at: message.at,
              }),
            }, `⚠ ${t('modelError')}`)
            : undefined,
          agentLogs.length === 0 ? undefined : h('div', { className: 'gc-msg-log' },
            h(LogSummary, {
              t,
              logs: agentLogs, groupId,
              onOpen: () => { if (typeof onOpenLogs === 'function') onOpenLogs(agentLogs) },
            }),
          ),
          h(MessageActions, { t, message, copied, forking, onCopy, onFork, onEdit: mine ? onEdit : undefined }),
        ),
      )
    }

    function TaskSummary({ summary }) {
      if (!summary?.items?.length) return null
      const { startedAt, endedAt, items } = summary
      const elapsed = new Date(endedAt).getTime() - new Date(startedAt).getTime()
      const duration = endedAt && elapsed >= 0 ? ` · ${Math.floor(elapsed / 60000)}分${Math.floor(elapsed / 1000) % 60}秒` : ''
      const interrupted = items.some(item => item.status === 'interrupted')
      const unconfirmed = items.some(item => ['silent', 'tools-only'].includes(item.status))
      return h('section', { className: 'gc-task-summary', 'aria-label': '本轮任务汇总' },
        h('strong', {}, `本轮协作${endedAt ? '已结束' : '进行中'}${duration}`),
        items.map(({ name, status, round, kind, detail }, index) => h('div', {
          key: index, className: 'gc-task-item', 'data-warning': failedLog(status) ? 'yes' : undefined,
        }, h('span', {}, `${name || kind || '成员'}${round ? ` · 第 ${round} 轮` : ''}`),
        h('span', {}, phaseLabel[status] ?? '结果待确认'), detail ? h('small', {}, detail) : undefined)),
        interrupted ? h('p', {}, '普通机器人执行中断，可能已有文件修改，请核对结果后手动重新发送。') : undefined,
        unconfirmed ? h('p', {}, '存在未回复的回合，请先核对执行记录，不自动重试。') : undefined)
    }

    /** The whole panel: room list, transcript, composer and settings. */
    function GroupChatPanel(props) {
      const t = props.t
      const [data, setData] = useState(undefined)
      const [selectedId, setSelectedId] = useState(undefined)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [mentionIndex, setMentionIndex] = useState(0)
      const [journals, setJournals] = useState({})
      const [localWarning, setLocalWarning] = useState('')
      const [uploadCounts, setUploadCounts] = useState({})
      const [archiveNote, setArchiveNote] = useState('')
      const [historyBusy, setHistoryBusy] = useState('')
      const [away, setAway] = useState(false)
      const [newCount, setNewCount] = useState(0)
      const [transmitting, setTransmitting] = useState({})
      const flights = useRef(new Set())
      const deletedRooms = useRef(new Set())
      const journalsRef = useRef({})
      const roomViews = useRef(new Map())
      const limits = useRef({})
      const fileInputRef = useRef(null)
      const archiveInput = useRef(null)
      const baseline = useRef(undefined)
      const stream = useRef([])
      const highWater = useRef(0)
      const selectedRef = useRef(undefined)
      selectedRef.current = selectedId
      const [copiedId, setCopiedId] = useState('')
      const [forkingId, setForkingId] = useState('')
      const [editor, setEditor] = useState(undefined)
      const [editorError, setEditorError] = useState('')
      const [busyAction, setBusyAction] = useState('')
      const [errorDetail, setErrorDetail] = useState(undefined)
      const [failedOpen, setFailedOpen] = useState(false)
      const [logsModal, setLogsModal] = useState(undefined)
      const [previewImage, setPreviewImage] = useState(undefined)
      const [fileMenu, setFileMenu] = useState(undefined)
      const [updateOpen, setUpdateOpen] = useState(false)
      const scrollRef = useRef(null)
      const inputRef = useRef(null)

      const models = data?.models ?? []
      const update = data?.state?.update
      const groups = data?.state?.groups ?? []
      const group = groups.find(candidate => candidate.id === selectedId)
      const serverAgentPending = Array.isArray(group?.agentPending)
        ? group.agentPending.map(pending => pending.memberId).filter(Boolean)
        : []
      const activeAgentIds = [...new Set(serverAgentPending)]
      const serverRunning = isBusy(group)
      const readOnly = data?.state?.readOnly === true
      const sending = !!transmitting[selectedId]
      const uploading = !!uploadCounts[selectedId]
      const journal = journals[selectedId]
      const composer = journal?.draft ?? emptyComposer()
      const { text: draft, attachments, editMessageId, editTailId, resetSessions = false } = composer
      const queued = journal?.queue ?? []
      const approvals = group?.approvals ?? []
      const isFailedLog = message => (message.agentLog === true || message.role === 'log')
        && (failedLog(message.status) || String(message.text ?? '').includes('执行中断或失败'))
      const logsForMessage = new Map()
      const pairedLogIds = new Set()
      const failedLogIds = new Set()
      if (group !== undefined) {
        const pendingByMember = new Map()
        for (const message of group.messages) {
          if (message.agentLog === true || message.role === 'log') {
            if (isFailedLog(message)) {
              failedLogIds.add(message.id)
              continue
            }
            if (message.memberId !== undefined) {
              const pending = pendingByMember.get(message.memberId) ?? []
              pending.push(message)
              pendingByMember.set(message.memberId, pending)
            }
            continue
          }
          if (message.role === 'bot' && message.memberId !== undefined && pendingByMember.has(message.memberId)) {
            const logs = pendingByMember.get(message.memberId)
            pendingByMember.delete(message.memberId)
            if (logs.length > 0) logsForMessage.set(message.id, logs)
            for (const log of logs) pairedLogIds.add(log.id)
          }
        }
      }
      const failedLogs = (group?.messages ?? []).filter(isFailedLog).reverse()
      const visibleMessages = group === undefined
        ? []
        : group.messages.filter(message => message.agentLog !== true && message.role !== 'log')
      if (group !== undefined) {
        for (let index = group.messages.length - 1; index >= 0; index -= 1) {
          const log = group.messages[index]
          if (['running', 'stopping'].includes(log.status) || (log.agentLog !== true && log.role !== 'log') || pairedLogIds.has(log.id) || failedLogIds.has(log.id)) continue
          const owner = [...visibleMessages].reverse().find(message => message.role === 'bot' && message.memberId === log.memberId)
          if (owner === undefined) continue
          const existing = logsForMessage.get(owner.id) ?? []
          existing.push(log)
          logsForMessage.set(owner.id, existing)
          pairedLogIds.add(log.id)
        }
      }
      const shownLogIds = new Set([...logsForMessage.values()].flat().map(log => log.id))
      const liveOrphanLogs = group === undefined
        ? []
        : group.messages.filter(message => (message.agentLog === true || message.role === 'log')
          && ['running', 'stopping'].includes(message.status)
          && !shownLogIds.has(message.id))

      useEffect(() => {
        if (fileMenu === undefined) return undefined
        const close = event => {
          if (event.target?.closest?.('.gc-context-menu') !== null && event.target?.closest?.('.gc-context-menu') !== undefined) return
          setFileMenu(undefined)
        }
        const onKey = event => { if (event.key === 'Escape') close() }
        document.addEventListener('pointerdown', close, true)
        document.addEventListener('scroll', close, true)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('pointerdown', close, true)
          document.removeEventListener('scroll', close, true)
          document.removeEventListener('keydown', onKey)
        }
      }, [fileMenu])

      const applyPayload = useCallback(payload => {
        if (!payload?.state) return false
        const revision = payload.state.revision
        if (!Number.isFinite(revision)) {
          setError('群聊后台版本不兼容，请升级到 0.18.2 并刷新页面。')
          return false
        }
        if (revision <= (baseline.current?.state.revision ?? 0)) return false
        if (stream.current.length >= 1024 && revision < stream.current[0].revision) return false
        baseline.current = mergeSnapshot(baseline.current, payload)
        highWater.current = Math.max(highWater.current, revision)
        stream.current = stream.current.filter(event => event.revision > revision)
        const next = stream.current.reduce(reduceEvent, baseline.current)
        // Keep an in-progress normal bot bubble even if the Host doesn't
        // snapshot transient tokens; final or idle snapshots remove it.
        setData(current => {
          if (!current) return next
          const groups = next.state.groups.map(room => mergeRoom(current.state.groups.find(old => old.id === room.id), room))
          return { ...next, state: { ...next.state, groups } }
        })
        setSelectedId(current => next.state.groups.some(room => room.id === current) ? current : next.state.groups[0]?.id)
        return true
      }, [])

      const refresh = useCallback(async (forRoom = selectedRef.current) => {
        try {
          const requested = limits.current[forRoom] ?? PAGE
          const payload = await api({ action: 'state', limits: forRoom ? { [forRoom]: requested } : {} })
          const applied = applyPayload(payload)
          if (applied && !forRoom) setError('')
          return applied ? payload : undefined
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
          return undefined
        } finally {
          setLoading(false)
        }
      }, [applyPayload])

      useEffect(() => { void refresh() }, [refresh])

      useEffect(() => {
        const open = groupId => {
          const room = groups.find(candidate => candidate.id === groupId)
          if (room === undefined) return false
          setSelectedId(groupId)
          if (!readOnly && room.unread === true) markRead(groupId)
          return true
        }
        const pending = window.sessionStorage.getItem('gc-open-group')
        if (pending !== null && open(pending)) {
          window.sessionStorage.removeItem('gc-open-group')
        }
        const onOpen = event => open(String(event.detail ?? ''))
        window.addEventListener('dsh-group-chat-open-group', onOpen)
        return () => window.removeEventListener('dsh-group-chat-open-group', onOpen)
      }, [groups])

      useEffect(() => {
        let source
        let timer
        let fetching = false
        let again = false
        const sync = () => {
          if (fetching) { again = true; return }
          clearTimeout(timer)
          timer = setTimeout(async () => {
            fetching = true
            await refresh()
            fetching = false
            if (again && source.readyState !== 2) { again = false; sync() }
          }, 100)
        }
        try {
          source = new EventSource('/group-chat/events')
        } catch {
          return undefined
        }
        const onChat = event => {
          try {
            const payload = JSON.parse(event.data)
            if (!Number.isFinite(payload.revision) || payload.revision <= highWater.current) return
            highWater.current = payload.revision
            stream.current.push(payload)
            if (stream.current.length > 1024) stream.current.shift()
            if (['schedule', 'agent-end', 'approval-resolved', 'turn-end'].includes(payload.type)) sync()
            setData(current => reduceEvent(current, payload))
          } catch {
            // A malformed event is ignored; the next POST state is authoritative.
          }
        }
        source.addEventListener('open', sync)
        source.addEventListener('chat', onChat)
        return () => {
          clearTimeout(timer)
          source.removeEventListener('open', sync)
          source.removeEventListener('chat', onChat)
          source.close()
        }
      }, [])

      const rememberView = node => {
        if (!node || !group) return
        const pinned = nearBottom(node)
        const top = node.getBoundingClientRect().top
        const rows = !pinned && node.querySelectorAll('[data-message-id]')
        let first
        if (rows) {
          let low = 0, high = rows.length
          while (low < high) {
            const mid = (low + high) >>> 1
            if (rows[mid].getBoundingClientRect().bottom <= top) low = mid + 1
            else high = mid
          }
          first = rows[low]
        }
        roomViews.current.set(group.id, {
          pinned, scrollTop: node.scrollTop, tail: visibleMessages.at(-1)?.id,
          anchor: first ? first.dataset.messageId : undefined,
          offset: first ? first.getBoundingClientRect().top - top : 0,
        })
        setAway(!pinned)
        if (pinned) setNewCount(0)
      }
      React.useLayoutEffect(() => {
        const node = scrollRef.current
        if (!node || !group) return
        const view = roomViews.current.get(group.id)
        if (!view || view.pinned) {
          node.scrollTop = node.scrollHeight
          rememberView(node)
          return
        }
        const anchor = view.anchor && node.querySelector(`[data-message-id="${window.CSS.escape(view.anchor)}"]`)
        if (anchor) node.scrollTop += anchor.getBoundingClientRect().top - node.getBoundingClientRect().top - view.offset
        else node.scrollTop = view.scrollTop
        const last = visibleMessages.findIndex(message => message.id === view.tail)
        if (last >= 0 && last < visibleMessages.length - 1) setNewCount(n => n + visibleMessages.length - last - 1)
        view.tail = visibleMessages.at(-1)?.id
        setAway(true)
      }, [selectedId, group?.messages, group?.agentTurns, loading])
      useEffect(() => { setNewCount(0); setLogsModal(undefined); setFailedOpen(false) }, [selectedId])
      const loadOlder = async () => {
        const id = group.id
        const length = group.messages.filter(message => !message.streaming && !message.temporary).length
        limits.current[id] = Math.min(group.messageCount, length + PAGE)
        setHistoryBusy(id)
        try {
          const result = await refresh(id)
          if (!result && selectedRef.current === id && (baseline.current?.state.groups.find(room => room.id === id)?.messages.length ?? 0) <= length) await refresh(id)
        } finally { setHistoryBusy('') }
      }
      const jumpToBottom = () => {
        const node = scrollRef.current
        if (!node) return
        node.scrollTop = node.scrollHeight
        rememberView(node)
      }

      // A single durable transaction moves draft -> pending -> sending -> accepted.
      // Reloaded 'sending' records are ambiguous and require explicit confirmation.
      const publish = useCallback((id, value) => {
        journalsRef.current = { ...journalsRef.current, [id]: value }
        setJournals(journalsRef.current)
      }, [])
      const commit = useCallback((id, change, allowVolatileDraft = false) => {
        if (deletedRooms.current.has(id)) return false
        let updated
        try {
          const current = journalsRef.current[id]
          const stored = readJournal(id)
          updated = change(current?.volatile ? { ...stored, draft: current.draft } : stored)
          if (!updated) return false
          window.localStorage.setItem(JOURNAL + id, JSON.stringify(updated))
          publish(id, updated)
          if (typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('gc-journal', { detail: id }))
          return true
        } catch (failure) {
          if (updated && allowVolatileDraft) publish(id, { ...updated, volatile: true })
          setLocalWarning(`本地保存失败，暂不投递未保存的消息。${failure.message}`)
          return false
        }
      }, [publish])
      useEffect(() => {
        const load = id => {
          try { publish(id, readJournal(id)) }
          catch (failure) { setLocalWarning(failure.message) }
        }
        try { migrateQueue() } catch (failure) { setLocalWarning(failure.message) }
        const onStorage = event => {
          if (event.key?.startsWith(JOURNAL)) load(event.key.slice(JOURNAL.length))
        }
        // A previous panel can finish a request after this instance mounts.
        const onJournal = event => {
          const id = event.detail
          if (!journalsRef.current[id]?.volatile && JSON.stringify(journalsRef.current[id]) !== window.localStorage.getItem(JOURNAL + id)) load(id)
        }
        window.addEventListener('storage', onStorage)
        window.addEventListener('gc-journal', onJournal)
        return () => {
          window.removeEventListener('storage', onStorage)
          window.removeEventListener('gc-journal', onJournal)
        }
      }, [publish])
      const ids = JSON.stringify(groups.map(room => room.id).sort())
      useEffect(() => {
        for (const id of JSON.parse(ids)) {
          if (journalsRef.current[id]) continue
          try { publish(id, readJournal(id)) } catch (failure) { setLocalWarning(failure.message) }
        }
      }, [ids, publish])
      const changeDraft = change => commit(selectedId, current => ({ ...current, draft: change(current.draft) }), true)
      const setDraft = value => changeDraft(previous => ({ ...previous, text: typeof value === 'function' ? value(previous.text) : value }))
      const setAttachments = change => changeDraft(previous => ({ ...previous, attachments: change(previous.attachments) }))
      const replaceDraft = next => {
        if (uploading || ((draft || attachments.length) && !window.confirm('替换本群当前草稿和附件？'))) return false
        return changeDraft(() => next)
      }

      const mentionMatch = /(?:^|[^\w.+%/\\@-])@([^\s@`/\\]*)$/.exec(draft)
      const mentionQuery = mentionMatch === null ? undefined : mentionMatch[1]
      const mentionCandidates = useMemo(() => {
        if (mentionQuery === undefined || group === undefined) return []
        const query = mentionQuery.toLowerCase()
        return group.members.filter(member => member.name.toLowerCase().includes(query))
      }, [mentionQuery, group])

      useEffect(() => {
        setMentionIndex(0)
      }, [mentionQuery])

      /** Open an external URL through the Host's default browser. */
      const openUrl = url => {
        setFileMenu(undefined)
        void api({ action: 'open-url', url })
          .catch(failure => setError(failure instanceof Error ? failure.message : String(failure)))
      }

      /** Invoke one file-menu operation. */
      const fileMenuAction = async (action, item) => {
        setFileMenu(undefined)
        try {
          if (action === 'open-url') {
            openUrl(item.url)
            return
          }
          if (action === 'copy-url') {
            await copyToClipboard(item.url)
            return
          }
          if (action === 'copy-path') {
            const payload = await api({ action: 'resolve-path', groupId: item.groupId, path: item.path })
            await copyToClipboard(payload.path)
            return
          }
          if (action === 'open') {
            await api({ action: 'open-path', groupId: item.groupId, path: item.path })
            return
          }
          if (action === 'open-with') {
            await api({ action: 'open-with', groupId: item.groupId, path: item.path })
            return
          }
          if (action === 'reveal') {
            await api({ action: 'reveal-path', groupId: item.groupId, path: item.path })
          }
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      }

      // The original transcript stays intact until send(editMessageId) is accepted.
      const editUserMessage = message => {
        if (!group || message.role !== 'user' || readOnly) return
        if (sending || serverRunning || queued.length) { setError('请先等待本群发送队列和当前回合结束。'); return }
        if (replaceDraft({ text: message.text ?? '', attachments: message.attachments ?? [], editMessageId: message.id, editTailId: tailId(group), resetSessions: false })) inputRef.current?.focus()
      }

      /** Answer one Agent approval request from the group panel. */
      const decideApproval = async (approval, outcome) => {
        try {
          await api({ action: 'approval-decision', id: approval.id, outcome })
          await refresh()
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      }

      /** Open one local file or directory from a message link. */
      const openPath = (groupId, path) => {
        void api({ action: 'open-path', groupId, path })
          .catch(failure => setError(failure instanceof Error ? failure.message : String(failure)))
      }

      /** Persist the plugin update mode. */
      const saveUpdateMode = async mode => {
        try {
          const payload = await api({ action: 'set-update-mode', mode })
          applyPayload(payload)
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      }

      /** Check GitHub for a newer release. */
      const checkUpdate = async () => {
        try {
          const payload = await api({ action: 'check-update' })
          applyPayload(payload)
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      }

      /** Download and install the latest release. */
      const installUpdate = async () => {
        try {
          const payload = await api({ action: 'apply-update' })
          applyPayload(payload)
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      }

      /** Clear one room's unread marker when the user opens it. */
      const markRead = groupId => {
        setData(current => current === undefined ? current : {
          ...current,
          state: {
            ...current.state,
            groups: current.state.groups.map(candidate => candidate.id === groupId
              ? { ...candidate, unread: false }
              : candidate),
          },
        })
        void api({ action: 'read', groupId }).then(payload => applyPayload(payload)).catch(() => {})
      }

      /** Select a room and mark it read. */
      const selectRoom = roomId => {
        setSelectedId(roomId)
        const room = data?.state.groups.find(candidate => candidate.id === roomId)
        if (!readOnly && room?.unread === true) markRead(roomId)
      }

      const updateItem = (id, requestId, change) => commit(id, current => ({ ...current,
        queue: current.queue.map(item => item.requestId === requestId ? change(item) : item).filter(Boolean),
      }))
      const deliver = async item => {
        const { groupId, requestId, text, mentions, attachments, editMessageId, editTailId, resetSessions } = item
        if (flights.current.has(groupId)) return
        const claimed = commit(groupId, current => {
          if (current.queue[0]?.requestId !== requestId || current.queue[0].phase !== 'waiting') return
          return { ...current, queue: [{ ...item, phase: 'sending' }, ...current.queue.slice(1)] }
        })
        if (!claimed) return
        flights.current.add(groupId)
        setTransmitting(current => ({ ...current, [groupId]: requestId }))
        try {
          const payload = await api({ action: 'send', scheduler: 1, requestId, groupId, text, mentions, attachments, editMessageId, editTailId, resetSessions })
          applyPayload(payload)
          updateItem(groupId, requestId, () => undefined)
        } catch (failure) {
          const busy = failure.code === 'GROUP_BUSY'
          const result = await refresh(groupId)
          const room = result?.state.groups.find(candidate => candidate.id === groupId)
          if (room?.messages.some(message => message.requestId === requestId && message.role === 'user')) {
            updateItem(groupId, requestId, () => undefined)
          } else {
            const wait = busy && isBusy(room) && !editMessageId
            updateItem(groupId, requestId, entry => ({ ...entry, phase: wait ? 'waiting' : 'failed', reason: wait ? '' : failure.message }))
          }
        } finally {
          flights.current.delete(groupId)
          setTransmitting(current => ({ ...current, [groupId]: undefined }))
        }
      }

      /** Upload files to the room and hold them until send. */
      const uploadFiles = async files => {
        const list = [...files]
        if (list.length === 0) return
        if (!group || readOnly || uploading) return
        const id = group.id
        setUploadCounts(current => ({ ...current, [id]: (current[id] ?? 0) + 1 }))
        setError('')
        try {
          for (const file of list) {
            if (file.size > 50 * 1024 * 1024) {
              setError(t('attachmentTooLarge'))
              continue
            }
            const response = await fetch('/group-chat/upload', {
              method: 'POST',
              headers: {
                'content-type': file.type || 'application/octet-stream',
                'x-file-name': encodeURIComponent(file.name || 'file'),
              },
              body: file,
            })
            const payload = await response.json().catch(() => undefined)
            if (!response.ok || payload?.attachment === undefined) {
              throw new Error(payload?.error ?? `上传失败（${response.status}）`)
            }
            commit(id, current => ({ ...current, draft: { ...current.draft, attachments: [...current.draft.attachments, payload.attachment] } }), true)
          }
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setUploadCounts(current => ({ ...current, [id]: current[id] - 1 }))
          if (fileInputRef.current !== null) fileInputRef.current.value = ''
        }
      }

      /** Upload pasted or dropped clipboard files. */
      const filesFromTransfer = event => {
        const transfer = event.clipboardData ?? event.dataTransfer
        if (transfer === undefined) return []
        return [...transfer.items]
          .filter(item => item.kind === 'file')
          .map(item => item.getAsFile())
          .filter(file => file !== null)
      }

      const send = () => {
        if (!group || readOnly || uploading || !journal) return
        if (data.scheduler !== 1) { setError('请先升级群聊后台并刷新页面。'); return }
        const text = draft.trim() || (attachments.length ? t('attachmentOnly') : '')
        if (!text) return
        if (attachments.length > 10) { setError('每条消息最多 10 个附件。'); return }
        const { mentions, invalid } = parseMentions(text, group.members)
        if (invalid.length) { setError(`未识别的点名：${invalid.slice(0, 3).join('、')}。请从成员列表选择，并在名称后加空格或标点。`); return }
        if (group.mode === 'mention' && !mentions.length) { setError(t('mentionRequired')); return }
        if (editMessageId) {
          if (serverRunning || queued.length || sending) { setError(t('stopBeforeEdit')); return }
          if (!editTailId || tailId(group) !== editTailId) { setError('编辑期间群聊历史已变化，请核对后重新选择原消息。'); return }
          if (!window.confirm(`${t('editMessageConfirm')} ${resetSessions ? '将重置所有 Agent 会话。' : 'Agent 仍可记得之前的任务。'}`)) return
        }
        const entry = { requestId: crypto.randomUUID(), groupId: group.id, text, mentions, attachments, editMessageId,
          ...(editMessageId ? { editTailId, resetSessions } : {}), phase: 'waiting' }
        if (commit(group.id, current => {
          if (JSON.stringify(current.draft) !== JSON.stringify(composer)) {
            setError('本群草稿已变化，请核对后重新发送。')
            publish(group.id, current)
            return
          }
          return { draft: emptyComposer(), queue: [...current.queue, entry] }
        })) { setError(''); inputRef.current?.focus() }
      }

      useEffect(() => {
        if (readOnly || data?.scheduler !== 1) return
        for (const room of groups) {
          const head = journals[room.id]?.queue[0]
          if (!head || flights.current.has(room.id)) continue
          if (head.requestId && room.messages.some(message => message.role === 'user' && message.requestId === head.requestId)) {
            updateItem(room.id, head.requestId, () => undefined)
          } else if (head.phase === 'waiting' && !isBusy(room)) void deliver(head)
        }
      }, [journals, data, readOnly, transmitting])

      const removeQueued = item => {
        if (window.confirm('从本地发件箱移除这条消息？不会取消已提交的任务。')) updateItem(item.groupId, item.requestId, () => undefined)
      }
      const editQueued = item => {
        if (uploading || ((draft || attachments.length) && !window.confirm('替换当前草稿？'))) return
        if (item.phase !== 'waiting' && !window.confirm('此消息可能已经送达。编辑后发送将视为新请求，请先核对历史。')) return
        commit(item.groupId, current => ({ draft: { text: item.text, attachments: item.attachments ?? [], editMessageId: item.editMessageId,
          editTailId: item.editTailId, resetSessions: item.resetSessions },
          queue: current.queue.filter(entry => entry.requestId !== item.requestId) }))
        inputRef.current?.focus()
      }
      const runQueuedNow = item => {
        if (item.editMessageId && serverRunning) { setError(t('stopBeforeEdit')); return }
        if (item.editMessageId && !window.confirm(`${t('editMessageConfirm')} ${item.resetSessions ? '将重置所有 Agent 会话。' : 'Agent 仍可记得之前的任务。'}`)) return
        if (item.phase === 'waiting' && serverRunning && !window.confirm('停止本群当前任务并优先发送这条消息？')) return
        const updated = commit(item.groupId, current => ({ ...current,
          queue: current.queue.some(entry => entry.requestId === item.requestId)
            ? [{ ...item, phase: 'waiting', reason: '' }, ...current.queue.filter(entry => entry.requestId !== item.requestId)]
            : current.queue,
        }))
        if (updated && item.phase === 'waiting' && serverRunning) void stop()
      }

      /** Copy one message (including a live Agent stream) to the clipboard. */
      const copyMessage = async message => {
        const content = `${message.text ?? ''}${(message.stream ?? '').length > 0 ? `\n${message.stream}` : ''}`
        if (content.length === 0) return
        const ok = await copyToClipboard(content)
        if (!ok) {
          setError(t('copyFailed'))
          return
        }
        setCopiedId(message.id)
        setTimeout(() => setCopiedId(current => current === message.id ? '' : current), 1600)
      }

      /** Branch a new room from the history up to this message. */
      const forkMessage = async message => {
        if (group === undefined || forkingId !== '') return
        setForkingId(message.id)
        setError('')
        try {
          const payload = await api({ action: 'fork-group', groupId: group.id, messageId: message.id })
          applyPayload(payload)
          setSelectedId(payload.groupId)
        } catch (failure) {
          setError(failure instanceof Error ? failure.message : String(failure))
        } finally {
          setForkingId('')
        }
      }

      const stop = async () => {
        if (group === undefined) return
        try {
          const payload = await api({ action: 'stop', groupId: group.id })
          applyPayload(payload)
        } catch (failure) {
          await refresh(group.id)
          setError(failure instanceof Error ? failure.message : String(failure))
        }
      }

      const archiveAction = async (action, file) => {
        if (busyAction || readOnly) return
        setBusyAction(action)
        setArchiveNote('')
        try {
          let archive
          if (action === 'import') {
            if (!file || !window.confirm('导入将另建群聊副本，不覆盖已有群聊。副本不绑定原 Agent 会话。继续？')) return
            if (file.size > 32 * 1024 * 1024) throw new Error('仅支持不超过 32 MiB 的 JSON 文件。')
            archive = JSON.parse(await file.text())
          }
          const payload = await api({ action, archive })
          if (action === 'export') {
            const url = URL.createObjectURL(new Blob([JSON.stringify(payload.archive)], { type: 'application/json' }))
            const link = document.createElement('a')
            link.href = url
            link.download = `group-chat-${Date.now()}.json`
            link.click()
            setTimeout(() => URL.revokeObjectURL(url), 30000)
          } else if (action === 'import') {
            applyPayload(payload)
            setArchiveNote('已导入为新群聊副本。')
          } else setArchiveNote(`备份已保存：${payload.path}`)
        } catch (failure) { setArchiveNote(`操作失败：${failure.message}`) }
        finally { setBusyAction('') }
      }

      const reviewRun = message => {
        if (group === undefined) return
        const normalMembers = group.members.filter(member => member.isAgent !== true)
        const mentions = normalMembers.map(member => `@${member.name}`).join(' ')
        const subject = String(message.name ?? 'Agent').replace(/ 执行过程$/, '')
        setDraft(`${mentions.length > 0 ? `${mentions} ` : ''}请检查 ${subject} 的执行过程，指出问题、风险或遗漏；不要重复执行。`)
        inputRef.current?.focus()
      }





      const openCreate = () => {
        setEditorError('')
        const chinese = String(navigator.language ?? '').toLowerCase().startsWith('zh')
        const first = defaultRoute(models, 0)
        const second = defaultRoute(models, 1)
        setEditor({
          mode: 'create',
          initial: {
            name: chinese ? '新群聊' : 'New group',
            mode: 'lead',
            workspace: data?.defaultRoot ?? '',
            toolsEnabled: true,
            allowShell: false,
            botMentions: true,
            autoApprove: false,
            maxBotTurns: 3,
            members: [
              {
                id: 'new-a', name: chinese ? '小深' : 'Alex', emoji: '🐳', color: '#3b82f6',
                provider: first.provider, model: first.model, isLead: true,
                isAgent: false, sessionId: '',
                replyRounds: 1,
                persona: chinese
                  ? '理性、直接，擅长把复杂问题拆成可执行的步骤。'
                  : 'Pragmatic and direct; turns messy problems into concrete next steps.',
              },
              {
                id: 'new-b', name: chinese ? '小析' : 'Sam', emoji: '🦊', color: '#8b5cf6',
                provider: second.provider, model: second.model, isLead: false,
                isAgent: false, sessionId: '',
                replyRounds: 1,
                persona: chinese
                  ? '怀疑派，喜欢指出风险和反例，但会给替代方案。'
                  : 'Skeptical; spots risks and counterexamples, but always offers an alternative.',
              },
            ],
          },
        })
      }

      const openEdit = () => {
        if (group === undefined) return
        setEditorError('')
        setEditor({
          mode: 'edit',
          initial: {
            id: group.id,
            name: group.name,
            mode: group.mode,
            workspace: group.workspace ?? '',
            toolsEnabled: group.toolsEnabled !== false,
            allowShell: group.allowShell === true,
            botMentions: group.botMentions !== false,
            autoApprove: group.autoApprove === true,
            maxBotTurns: group.maxBotTurns ?? 3,
            members: group.members.map(member => ({ ...member })),
          },
        })
      }

      const saveEditor = async input => {
        if (editor === undefined) return
        if (editor.mode === 'edit' && input.workspace.trim() !== editor.initial.workspace.trim()
          && editor.initial.members.some(member => member.isAgent && member.sessionId)
          && !window.confirm('更改群工作目录会为 Agent 重建会话，原会话与群聊历史仍保留。继续？')) return
        setBusyAction('save')
        try {
          const payload = editor.mode === 'create'
            ? await api({ action: 'create', group: input })
            : await api({ action: 'update', groupId: editor.initial.id, group: input })
          applyPayload(payload)
          setSelectedId(payload.groupId)
          setEditor(undefined)
        } catch (failure) {
          throw failure
        } finally {
          setBusyAction('')
        }
      }

      const manageRoom = async (action, resetSessions) => {
        const id = editor?.initial.id ?? group?.id
        if (!id || readOnly || busyAction) return
        if (flights.current.has(id) || uploadCounts[id]) { setEditorError('请等待本群上传或投递完成。'); return }
        const room = journalsRef.current[id]
        if (action === 'delete' && (room?.queue.length || room?.draft.text || room?.draft.attachments.length)
          && !window.confirm('此群还有草稿、附件或未发消息，删除群聊也会删除本地发件箱。继续？')) return
        if (action !== 'delete' && room?.queue.length) { setEditorError('请先核对并处理本群发件箱，避免旧任务在清理后自动发送。'); return }
        setBusyAction(action)
        try {
          const payload = await api({ action, groupId: id, resetSessions })
          applyPayload(payload)
          if (action === 'delete') {
            deletedRooms.current.add(id)
            try { window.localStorage.removeItem(JOURNAL + id) }
            catch (error) { setLocalWarning(`群已删除，但本地草稿清理失败：${error.message}`) }
            const remaining = { ...journalsRef.current }
            delete remaining[id]
            journalsRef.current = remaining
            setJournals(remaining)
            roomViews.current.delete(id)
            delete limits.current[id]
          } else if (action === 'clear' && room?.draft.editMessageId) {
            commit(id, current => ({ ...current, draft: { text: current.draft.text, attachments: current.draft.attachments } }))
          }
          setEditor(undefined)
        } catch (failure) {
          setEditorError(failure instanceof Error ? failure.message : String(failure))
        } finally { setBusyAction('') }
      }
      const deleteGroup = () => manageRoom('delete')
      const clearGroup = resetSessions => manageRoom('clear', resetSessions)
      const resetGroup = () => manageRoom('reset-sessions')

      const selectMention = member => {
        setDraft(current => applyMention(current, member.name))
        inputRef.current?.focus()
      }

      const onComposerKey = event => {
        if (event.isComposing || event.nativeEvent?.isComposing) return
        if (mentionCandidates.length > 0) {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            setMentionIndex(current => (current + 1) % mentionCandidates.length)
            return
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault()
            setMentionIndex(current => (current - 1 + mentionCandidates.length) % mentionCandidates.length)
            return
          }
          if (event.key === 'Escape') {
            event.preventDefault()
            setDraft(current => current.replace(/@([^\s@]*)$/, ''))
            return
          }
          if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault()
            const member = mentionCandidates[Math.min(mentionIndex, mentionCandidates.length - 1)]
            if (member !== undefined) selectMention(member)
            return
          }
        }
        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
          event.preventDefault()
          void send()
        }
      }

      if (loading) {
        return h(React.Fragment, {},
          h('style', {}, CSS),
          h('div', { className: 'gc-root gc-root-center' },
            h('div', { className: 'gc-spinner', 'aria-label': t('loading') }),
            h('p', { className: 'gc-muted' }, t('loading')),
          ),
        )
      }

      if (data === undefined) {
        return h(React.Fragment, {},
          h('style', {}, CSS),
          h('div', { className: 'gc-root gc-root-center' },
            h('p', { className: 'gc-muted', role: 'alert' }, error.length > 0 ? error : t('error')),
            h('button', { type: 'button', className: 'gc-btn gc-btn-primary', onClick: () => { void refresh() } }, t('retry')),
          ),
        )
      }

      return h('div', { className: 'gc-root' },
        h('style', {}, CSS),
        h('aside', { className: 'gc-side' },
          h('div', { className: 'gc-side-head' },
            h('div', {},
              h('h1', { className: 'gc-brand' }, t('title')),
              h('p', { className: 'gc-brand-sub' }, t('subtitle')),
            ),
            h('button', {
              type: 'button',
              className: 'gc-icon-btn',
              'aria-label': t('refresh'),
              title: t('refresh'),
              onClick: () => { void refresh() },
            }, h(Glyph, { name: 'refresh' })),
          ),
          h('button', { type: 'button', className: 'gc-new', disabled: readOnly, onClick: openCreate },
            h(Glyph, { name: 'plus', size: 18 }), t('newGroup')),
          h('div', { className: 'gc-room-list', 'aria-label': t('title') },
            groups.length === 0
              ? h('p', { className: 'gc-list-empty' }, t('emptyTitle'))
              : groups.map(room => {
                const last = room.messages[room.messages.length - 1]
                return h('button', {
                  key: room.id,
                  type: 'button',
                  'aria-current': room.id === selectedId ? 'page' : undefined,
                  className: room.id === selectedId ? 'gc-room gc-room-active' : 'gc-room',
                  onClick: () => selectRoom(room.id),
                },
                  h('span', { className: 'gc-room-avatar' },
                    room.members.slice(0, 3).map(member => h(Avatar, {
                      key: member.id, emoji: member.emoji, color: member.color, size: 26,
                    }))),
                  h('span', { className: 'gc-room-text' },
                    h('span', { className: 'gc-room-name' },
                      room.name,
                      room.unread === true
                        ? h('span', { className: 'gc-room-unread', 'aria-label': t('unread') })
                        : undefined,
                    ),
                    h('span', { className: 'gc-room-last' }, last === undefined ? t('emptyChat') : `${last.name}：${last.text}`),
                  ),
                )
              }),
          ),
          h('div', { className: 'gc-archive' },
            h('button', { type: 'button', className: 'gc-link', disabled: !!busyAction || readOnly, onClick: () => archiveAction('backup') }, '备份'),
            h('button', { type: 'button', className: 'gc-link', disabled: !!busyAction || readOnly, onClick: () => archiveAction('export') }, '导出 JSON'),
            h('button', { type: 'button', className: 'gc-link', disabled: !!busyAction || readOnly, onClick: () => archiveInput.current?.click() }, '导入副本'),
            h('input', { ref: archiveInput, type: 'file', accept: '.json,application/json', hidden: true, onChange: event => {
              const file = event.target.files?.[0]
              event.target.value = ''
              void archiveAction('import', file)
            } }),
          ),
          archiveNote ? h('p', { className: 'gc-side-foot', style: { overflowWrap: 'anywhere' }, role: 'status' }, archiveNote) : undefined,
          h('p', { className: 'gc-side-foot' }, t('tokens')),
        ),
        h('main', { className: 'gc-main' },
          readOnly || data.state.storageWarning ? h('div', { className: 'gc-error', role: 'alert' },
            `${readOnly ? '只读模式：已暂停投递。' : ''}${data.state.storageWarning ?? ''}`) : undefined,
          localWarning ? h('div', { className: 'gc-error', role: 'alert' }, localWarning) : undefined,
          group === undefined
            ? h('div', { className: 'gc-empty' },
              h('div', { className: 'gc-empty-art' }, h(Glyph, { name: 'chat', size: 64 })),
              h('h2', {}, t('emptyTitle')),
              h('p', {}, t('emptyBody')),
              h('button', { type: 'button', className: 'gc-btn gc-btn-primary', disabled: readOnly, onClick: openCreate },
                h(Glyph, { name: 'plus' }), t('newGroup')),
            )
            : h(React.Fragment, {},
              h('header', { className: 'gc-head' },
                h('div', { className: 'gc-head-main' },
                  h('h2', { className: 'gc-head-title' }, group.name),
                  h('div', { className: 'gc-head-meta' },
                    h('span', { className: 'gc-mode-badge' }, modeLabel(t, group.mode)),
                    group.toolsEnabled ? h('span', { className: 'gc-mode-badge gc-badge-tool' }, t('toolsBadge')) : undefined,
                    group.allowShell ? h('span', { className: 'gc-mode-badge gc-badge-tool' }, t('shellBadge')) : undefined,
                    group.botMentions ? h('span', { className: 'gc-mode-badge gc-badge-tool' }, t('mentionsBadge')) : undefined,
                    group.members.some(member => member.isAgent === true)
                      ? h('span', { className: 'gc-mode-badge gc-badge-agent' }, `${t('agentBadge')} ${group.members.filter(member => member.isAgent === true).length}`)
                      : undefined,
                    h('span', { className: 'gc-dot' }),
                    h('span', {}, `${group.members.length} ${t('members')}`),
                    h('span', { className: 'gc-dot' }),
                    h('span', {}, `${t('lead')}：${(group.members.find(member => member.isLead) ?? group.members[0]).name}`),
                    h('span', { className: 'gc-head-people' },
                      group.members.map(member => h(Avatar, {
                        key: member.id, emoji: member.emoji, color: member.color, size: 22,
                      }))),
                  ),
                ),
                h('div', { className: 'gc-head-actions' },
                  h('button', {
                    type: 'button',
                    className: update?.status === 'available' ? 'gc-version-chip gc-version-new' : 'gc-version-chip',
                    title: t('updateTitle'),
                    onClick: () => setUpdateOpen(true),
                  }, `v${update?.current ?? '0.11.0'}`),
                  failedLogs.length > 0 ? h('button', {
                    type: 'button',
                    className: 'gc-fail-chip',
                    title: t('failedLogs'),
                    onClick: () => setFailedOpen(true),
                  }, `⚠ ${t('failedLogs')} · ${failedLogs.length}`) : undefined,
                  h('button', { type: 'button', className: 'gc-icon-btn', 'aria-label': t('refresh'), title: t('refresh'), onClick: () => { void refresh() } }, h(Glyph, { name: 'refresh' })),
                  h('button', { type: 'button', className: 'gc-icon-btn', 'aria-label': t('settings'), title: t('settings'), disabled: readOnly, onClick: openEdit }, h(Glyph, { name: 'settings' })),
                ),
              ),
              error.length > 0 ? h('div', { className: 'gc-error', role: 'alert' },
                h('span', {}, error),
                h('button', { type: 'button', className: 'gc-link', 'aria-label': t('close'), onClick: () => setError('') }, '×'),
              ) : undefined,
              h('div', { key: group.id, className: 'gc-transcript', ref: scrollRef, role: 'log', 'aria-live': away ? 'off' : 'polite',
                onScroll: event => rememberView(event.currentTarget) },
                group.messageCount > group.messages.filter(message => !message.streaming && !message.temporary).length
                  ? h('button', { type: 'button', className: 'gc-link gc-history', disabled: !!historyBusy, onClick: loadOlder },
                    historyBusy === group.id ? '正在加载…' : `加载更早的消息 · 共 ${group.messageCount} 条记录`) : undefined,
                visibleMessages.length === 0
                  ? h('div', { className: 'gc-chat-empty' },
                    h('p', {}, t('emptyChat')),
                    h('div', { className: 'gc-suggestions' },
                      group.members.map(member => h('button', {
                        key: member.id,
                        type: 'button',
                        className: 'gc-suggestion',
                        onClick: () => { setDraft(`@${member.name} `); inputRef.current?.focus() },
                      }, `@${member.name}`)),
                    ),
                  )
                  : visibleMessages.map(message => {
                    const agentLogs = logsForMessage.get(message.id) ?? []
                    return h(MessageRow, {
                      key: message.id, t, message, models, onReview: reviewRun, onError: setErrorDetail,
                      onCopy: copyMessage, onFork: forkMessage, copied: copiedId === message.id, forking: forkingId === message.id,
                      onEdit: !readOnly && message.role === 'user' ? editUserMessage : undefined,
                      onOpenLogs: logs => setLogsModal(logs),
                      agentLogs,
                      groupId: group.id,
                      onOpenFile: path => openPath(group.id, path),
                      onPreviewImage: image => setPreviewImage(image),
                      onOpenExternal: url => openUrl(url),
                      onContextMenu: (event, item) => setFileMenu({
                        ...item,
                        groupId: group.id,
                        x: Math.min(event.clientX, window.innerWidth - 240),
                        y: Math.min(event.clientY, window.innerHeight - 220),
                      }),
                    })
                  }),
                liveOrphanLogs.length > 0 ? h('div', { className: 'gc-log-stack' },
                  liveOrphanLogs.map(log => h(LogCard, {
                    key: log.id,
                    t,
                    message: log, groupId: group?.id,
                    onReview: reviewRun,
                    onCopy: copyMessage,
                    onFork: forkMessage,
                    copied: copiedId === log.id,
                    forking: forkingId === log.id,
                  })),
                ) : undefined,
                group.agentTurns?.length ? h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', padding: '8px 0' }, role: 'status' },
                  group.agentTurns.map(turn => {
                    const member = group.members.find(item => item.id === turn.memberId)
                    const label = phaseLabel[turn.status] ?? '结果待确认'
                    const retry = !readOnly && !sending && !serverRunning && ['error', 'stopped', 'limited'].includes(turn.status)
                    return h('span', { key: turn.id, title: turn.detail, style: { fontSize: '12px', padding: '4px 8px', border: '1px solid currentColor', borderRadius: '8px' } },
                      `${member?.name ?? 'Agent'} · 第 ${turn.round} 轮 · ${label}`,
                      turn.detail ? h('span', { className: 'gc-error-detail' }, ` · ${turn.detail}`) : undefined,
                      retry ? h('button', { type: 'button', className: 'gc-btn gc-btn-ghost', onClick: async () => {
                        try {
                          if (turn.status === 'limited' && !window.confirm('任务可能已产生结果，请先核对以免重复执行。确认重试？')) return
                          applyPayload(await api({ action: 'retry-agent', groupId: group.id, turnId: turn.id }))
                        } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)) }
                      } }, '单独重试') : undefined)
                  })) : undefined,
                h(TaskSummary, { summary: group.taskSummary }),
                serverRunning && !sending && activeAgentIds.length === 0 && !group.agentTurns?.some(turn => turn.status === 'preparing') ? h('div', { className: 'gc-typing' },
                  h('span', { className: 'gc-typing-dots' }, h('i'), h('i'), h('i')),
                  h('span', {}, `${t('sending')}…`),
                ) : undefined,
                activeAgentIds.length > 0 ? h('div', { className: 'gc-typing' },
                  h('span', { className: 'gc-typing-dots' }, h('i'), h('i'), h('i')),
                  h('span', {}, `${group.members.filter(member => activeAgentIds.includes(member.id)).map(member => member.name).join('、')} ${t('agentRunning')}…`),
                ) : undefined,
              ),
              away ? h('button', { type: 'button', className: 'gc-link gc-history', onClick: jumpToBottom },
                newCount > 0 ? `↓ ${newCount} 条新消息` : '↓ 回到底部') : undefined,
              h('div', { className: 'gc-composer-wrap' },
                mentionCandidates.length > 0 ? h('div', { className: 'gc-mention-pop', role: 'listbox', id: 'gc-mention-list', 'aria-label': t('mentionTitle') },
                  mentionCandidates.map((member, index) => h('button', {
                    key: member.id,
                    id: `gc-mention-${member.id}`,
                    type: 'button',
                    role: 'option',
                    'aria-selected': index === Math.min(mentionIndex, mentionCandidates.length - 1),
                    className: index === Math.min(mentionIndex, mentionCandidates.length - 1) ? 'gc-mention-row gc-mention-active' : 'gc-mention-row',
                    onClick: () => selectMention(member),
                  },
                    h(Avatar, { emoji: member.emoji, color: member.color, size: 24 }),
                    h('span', { className: 'gc-mention-name' }, member.name),
                    h('span', { className: 'gc-mention-model' }, modelLabel(models, member.provider, member.model)),
                  )),
                ) : undefined,
                h('div', { className: 'gc-composer' },
                  editMessageId ? h('div', { className: 'gc-queue-row' },
                    h('span', { className: 'gc-queue-text' }, '编辑历史消息 · 不会撤销文件修改'),
                    h('label', {}, h('input', { type: 'checkbox', checked: resetSessions, onChange: event => {
                      const checked = event.target.checked
                      changeDraft(previous => ({ ...previous, resetSessions: checked }))
                    } }), '重置 Agent 会话'),
                    h('button', { type: 'button', className: 'gc-link', disabled: uploading, onClick: () => changeDraft(emptyComposer) }, '取消编辑')) : undefined,
                  queued.length ? h('div', { className: 'gc-queue' }, queued.map(item => {
                    const active = transmitting[group.id] === item.requestId
                    const retry = item.phase !== 'waiting' && !active
                    const phase = active ? '投递中' : retry ? (item.phase === 'failed' ? '投递失败' : '未确认送达') : '等待发送'
                    return h('div', { key: item.requestId, className: 'gc-queue-row' },
                      h('span', { className: 'gc-queue-text', title: [item.reason, item.text].filter(Boolean).join(' · ') },
                        `${phase}${item.editMessageId ? ' · 编辑' : ''} · ${item.reason || item.text}`),
                      !active ? h('button', { type: 'button', className: 'gc-queue-action', disabled: uploading, onClick: () => editQueued(item) }, t('edit')) : undefined,
                      !active ? h('button', { type: 'button', className: 'gc-queue-action', disabled: readOnly || sending,
                        onClick: () => runQueuedNow(item) }, retry ? '重试' : t('runNow')) : undefined,
                      !active ? h('button', { type: 'button', className: 'gc-queue-action gc-queue-delete', onClick: () => removeQueued(item) }, t('delete')) : undefined,
                    )
                  })) : undefined,
                  attachments.length > 0 ? h('div', { className: 'gc-attachments' },
                    attachments.map(item => h('span', { key: item.id, className: 'gc-attachment' },
                      item.kind === 'image'
                        ? h('img', { className: 'gc-attachment-thumb', src: `/group-chat/file?groupId=${encodeURIComponent(group.id)}&path=${encodeURIComponent(item.path)}`, alt: item.name })
                        : h('span', { className: 'gc-attachment-icon', 'aria-hidden': true }, '📄'),
                      h('span', { className: 'gc-attachment-name', title: item.name }, item.name),
                      h('button', {
                        type: 'button',
                        className: 'gc-attachment-remove',
                        'aria-label': t('removeAttachment'),
                        onClick: () => setAttachments(current => current.filter(candidate => candidate.id !== item.id)),
                      }, '×'),
                    )),
                  ) : undefined,
                  h('input', {
                    ref: fileInputRef,
                    type: 'file',
                    multiple: true,
                    style: { display: 'none' },
                    onChange: event => { void uploadFiles(event.target.files ?? []) },
                  }),
                  h('textarea', {
                    ref: inputRef, disabled: !journal,
                    className: 'gc-composer-input',
                    rows: 2,
                    value: draft,
                    maxLength: MAX_USER_MESSAGE,
                    placeholder: t('placeholder'),
                    onChange: event => setDraft(event.target.value),
                    onKeyDown: onComposerKey,
                    onPaste: event => {
                      const files = filesFromTransfer(event)
                      if (files.length === 0) return
                      event.preventDefault()
                      void uploadFiles(files)
                    },
                    onDragOver: event => {
                      if (event.dataTransfer?.types?.includes('Files')) event.preventDefault()
                    },
                    onDrop: event => {
                      const files = filesFromTransfer(event)
                      if (files.length === 0) return
                      event.preventDefault()
                      void uploadFiles(files)
                    },
                    'aria-label': t('placeholder'),
                    'aria-autocomplete': 'list',
                    'aria-expanded': mentionCandidates.length > 0,
                    'aria-controls': mentionCandidates.length > 0 ? 'gc-mention-list' : undefined,
                    'aria-activedescendant': mentionCandidates.length > 0
                      ? `gc-mention-${mentionCandidates[Math.min(mentionIndex, mentionCandidates.length - 1)]?.id}`
                      : undefined,
                  }),
                  h('div', { className: 'gc-composer-bar' },
                    h('span', { className: 'gc-composer-hint' }, `${draft.length} / ${MAX_USER_MESSAGE} · Enter ↵`),
                    h('div', { className: 'gc-composer-actions' },
                      h('button', {
                        type: 'button',
                        className: 'gc-icon-btn',
                        title: t('attachFile'),
                        'aria-label': t('attachFile'),
                        disabled: readOnly || uploading,
                        onClick: () => fileInputRef.current?.click(),
                      }, uploading ? '…' : '📎'),
                      (serverRunning || activeAgentIds.length > 0) ? h('button', { type: 'button', className: 'gc-btn gc-btn-ghost',
                        disabled: group.agentTurns?.some(turn => turn.status === 'stopping'), onClick: () => { void stop() } },
                        h(Glyph, { name: 'stop' }), group.agentTurns?.some(turn => turn.status === 'stop-failed') ? '再次停止' : t('stop')) : undefined,
                      h('button', {
                        type: 'button',
                        className: 'gc-btn gc-btn-primary',
                        disabled: readOnly || !journal || (draft.trim().length === 0 && attachments.length === 0) || uploading,
                        onClick: () => { void send() },
                      }, h(Glyph, { name: 'send' }), t('send')),
                    ),
                  ),
                ),
              ),
            ),
        ),
        approvals.length > 0 ? h(Modal, {
          t,
          title: t('approvalTitle'),
          onClose: () => { void decideApproval(approvals[0], 'cancelled') },
        }, h('div', { className: 'gc-approval-body' },
          h('p', { className: 'gc-approval-line' },
            `${approvals[0].memberName ?? ''} ${t('approvalWants')} `,
            h('strong', {}, approvals[0].toolName ?? ''),
          ),
          approvals[0].reason ? h('pre', { className: 'gc-approval-reason' }, approvals[0].reason) : undefined,
          h('div', { className: 'gc-approval-actions' },
            h('button', { type: 'button', className: 'gc-btn gc-btn-primary', onClick: () => { void decideApproval(approvals[0], 'allowed-once') } }, t('approvalAllow')),
            h('button', { type: 'button', className: 'gc-btn gc-btn-ghost', onClick: () => { void decideApproval(approvals[0], 'rejected') } }, t('approvalReject')),
            h('button', { type: 'button', className: 'gc-btn gc-btn-ghost', onClick: () => { void decideApproval(approvals[0], 'cancelled') } }, t('cancel')),
          ),
        )) : undefined,
        updateOpen ? h(Modal, {
          t,
          title: t('updateTitle'),
          onClose: () => setUpdateOpen(false),
        }, h('div', { className: 'gc-update-body' },
          h('p', { className: 'gc-update-version' },
            `${t('currentVersion')} v${update?.current ?? '0.11.0'}${update?.latest ? ` · ${t('latestVersion')} v${update.latest}` : ''}`),
          update?.pendingRestart === true ? h('p', { className: 'gc-update-note' }, t('updatePendingRestart')) : undefined,
          update?.status === 'error' ? h('p', { className: 'gc-form-error' }, update.error) : undefined,
          h('label', { className: 'gc-update-option' },
            h('input', { type: 'radio', name: 'gc-update-mode', checked: (update?.mode ?? 'notify') === 'notify', onChange: () => { void saveUpdateMode('notify') } }),
            h('span', {}, h('strong', {}, t('updateNotify')), h('small', {}, t('updateNotifyHint'))),
          ),
          h('label', { className: 'gc-update-option' },
            h('input', { type: 'radio', name: 'gc-update-mode', checked: update?.mode === 'auto', onChange: () => { void saveUpdateMode('auto') } }),
            h('span', {}, h('strong', {}, t('updateAuto')), h('small', {}, t('updateAutoHint'))),
          ),
          h('label', { className: 'gc-update-option' },
            h('input', { type: 'radio', name: 'gc-update-mode', checked: update?.mode === 'off', onChange: () => { void saveUpdateMode('off') } }),
            h('span', {}, h('strong', {}, t('updateOff')), h('small', {}, t('updateOffHint'))),
          ),
          h('div', { className: 'gc-update-actions' },
            h('button', { type: 'button', className: 'gc-btn gc-btn-ghost', onClick: () => { void checkUpdate() } }, t('checkUpdate')),
            update?.status === 'available'
              ? h('button', { type: 'button', className: 'gc-btn gc-btn-primary', onClick: () => { void installUpdate() } }, t('installUpdate'))
              : undefined,
            h('button', { type: 'button', className: 'gc-btn gc-btn-ghost', onClick: () => setUpdateOpen(false) }, t('close')),
          ),
        )) : undefined,
        logsModal === undefined ? undefined : h(Modal, {
          t,
          title: `${t('agentLogs')} · ${logsModal.length}`,
          onClose: () => setLogsModal(undefined),
        }, logsModal.map(log => h(LogCard, {
          key: log.id,
          t,
          message: log, groupId: group?.id,
          onReview: reviewRun,
          onCopy: copyMessage,
          onFork: forkMessage,
          copied: copiedId === log.id,
          forking: forkingId === log.id,
        }))),
        failedOpen ? h(Modal, {
          t,
          title: `${t('failedLogs')} · ${failedLogs.length}`,
          onClose: () => setFailedOpen(false),
        }, h('div', { className: 'gc-failed-body gc-failed-modal-body' },
          failedLogs.map(log => h(LogCard, {
            key: log.id,
            t,
            message: log, groupId: group?.id,
            onReview: reviewRun,
            onCopy: copyMessage,
            onFork: forkMessage,
            copied: copiedId === log.id,
            forking: forkingId === log.id,
          })),
        )) : undefined,
        fileMenu === undefined ? undefined : h('div', {
          className: 'gc-context-menu',
          role: 'menu',
          style: { left: `${fileMenu.x}px`, top: `${fileMenu.y}px` },
          onPointerDown: event => event.stopPropagation(),
        },
          fileMenu.kind === 'url' ? [
            h('button', { key: 'open', type: 'button', role: 'menuitem', onClick: () => fileMenuAction('open-url', fileMenu) }, t('openLink') || '打开链接'),
            h('button', { key: 'copy', type: 'button', role: 'menuitem', onClick: () => fileMenuAction('copy-url', fileMenu) }, t('copyLink') || '复制链接'),
          ] : [
            h('button', { key: 'open', type: 'button', role: 'menuitem', onClick: () => fileMenuAction('open', fileMenu) }, t('openFile') || '打开'),
            h('button', { key: 'with', type: 'button', role: 'menuitem', onClick: () => fileMenuAction('open-with', fileMenu) }, t('openWith') || '用其他应用打开…'),
            h('button', { key: 'reveal', type: 'button', role: 'menuitem', onClick: () => fileMenuAction('reveal', fileMenu) }, t('revealFile') || '在资源管理器中显示'),
            h('button', { key: 'copy', type: 'button', role: 'menuitem', onClick: () => fileMenuAction('copy-path', fileMenu) }, t('copyPath') || '复制绝对路径'),
          ],
        ),
        previewImage === undefined ? undefined : h('div', {
          className: 'gc-image-preview',
          role: 'dialog',
          'aria-label': t('image'),
          onClick: () => setPreviewImage(undefined),
        },
          h('img', {
            className: 'gc-image-preview-img',
            src: previewImage.src,
            alt: previewImage.alt,
            onClick: event => event.stopPropagation(),
          }),
          h('button', {
            type: 'button',
            className: 'gc-image-preview-close',
            'aria-label': t('close'),
            onClick: () => setPreviewImage(undefined),
          }, '×'),
        ),
        h(ErrorDialog, { t, detail: errorDetail, onClose: () => setErrorDetail(undefined) }),
        editor === undefined ? undefined : h(GroupEditor, {
          t,
          initial: editor.initial,
          models,
          defaultRoot: data?.defaultRoot ?? '',
          pickDirectory: props.pickDirectory,
          testRoute: props.testRoute,
          busy: busyAction !== '',
          serverError: editorError,
          onCancel: () => setEditor(undefined),
          onSave: saveEditor,
          onDelete: deleteGroup,
          onClear: clearGroup,
          onReset: resetGroup,
        }),
      )
    }

    /** Sidebar icon shown beside the panel entry. */
    function GroupChatIcon() {
      return h('span', { className: 'gc-sidebar-entry' },
        h('svg', {
          viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none',
          stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
          'aria-hidden': true, style: { display: 'block' },
        },
          h('path', { d: 'M21 11.5a8 8 0 01-8 8H7l-4 2 1.2-4.2A8 8 0 018 4h5a8 8 0 018 7.5z' }),
          h('path', { d: 'M8.5 10h7M8.5 13.5h4' }),
        ),
      )
    }

    const CSS = `
      .gc-root { display: flex; height: 100%; width: 100%; min-height: 0; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #1f2328); font-size: var(--dsh-content-font-size, 13px); }
      .gc-root * { box-sizing: border-box; }
      .gc-sidebar-entry { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; }
      .gc-sidebar-unread { position: absolute; top: 0; right: 0; z-index: 1; width: 8px; height: 8px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 0 1.5px var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base, #fff)); }
      .gc-sidebar-unread-svg { display: none; }
      .gc-sidebar-has-unread .gc-sidebar-unread-svg { display: inline; }
      .gc-sidebar-label-dot { display: inline-block; flex: none; width: 8px; height: 8px; margin-left: 6px; border-radius: 50%; background: #22c55e; vertical-align: middle; }
      .gc-sidebar-has-label .gc-sidebar-unread-svg { display: none; }
      .gc-root-center { flex-direction: column; align-items: center; justify-content: center; gap: 12px; }
      .gc-side { width: 268px; flex: none; display: flex; flex-direction: column; min-height: 0; padding: 18px 12px 10px; border-right: 1px solid var(--dsw-alias-border-l1, #e5e7eb); background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base, #fafafa)); }
      .gc-side-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 0 6px 14px; }
      .gc-brand { margin: 0; font-size: 15px; font-weight: 650; letter-spacing: .01em; }
      .gc-brand-sub { margin: 5px 0 0; font-size: 11px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-new { display: flex; align-items: center; gap: 8px; width: 100%; height: 34px; padding: 0 10px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: var(--dsw-radius-md, 8px); background: var(--dsw-alias-bg-layer-1, #fff); color: var(--dsw-alias-label-primary, #1f2328); font: inherit; font-weight: 600; cursor: pointer; }
      .gc-new:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-room-list { display: flex; flex-direction: column; gap: 2px; margin-top: 12px; overflow: auto; min-height: 0; }
      .gc-list-empty { margin: 12px 6px; color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 12px; }
      .gc-room { display: flex; align-items: center; gap: 9px; width: 100%; padding: 8px 8px; border: 0; border-radius: var(--dsw-radius-md, 8px); background: transparent; color: inherit; text-align: left; font: inherit; cursor: pointer; }
      .gc-room:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-room-active { background: var(--dsw-alias-card-fill-hover, #eceff3); }
      .gc-room-avatar { position: relative; display: flex; flex: none; width: 34px; height: 28px; }
      .gc-room-avatar .gc-avatar { position: absolute; top: 0; box-shadow: 0 0 0 2px var(--dsw-alias-bg-base, #fff); }
      .gc-room-avatar .gc-avatar:nth-child(2) { left: 9px; }
      .gc-room-avatar .gc-avatar:nth-child(3) { left: 18px; }
      .gc-room-text { display: flex; flex-direction: column; min-width: 0; gap: 2px; }
      .gc-room-name { font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .gc-room-unread { display: inline-block; width: 8px; height: 8px; margin-left: 6px; border-radius: 50%; background: #22c55e; vertical-align: middle; }
      .gc-room-last { font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 178px; }
      .gc-side-foot { margin: auto 6px 0; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1, #e5e7eb); font-size: 10px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .gc-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 20px; border-bottom: 1px solid var(--dsw-alias-border-l1, #e5e7eb); }
      .gc-head-main { min-width: 0; }
      .gc-head-title { margin: 0; font-size: 15px; font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .gc-head-meta { display: flex; align-items: center; gap: 7px; margin-top: 5px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-head-people { display: flex; gap: 2px; margin-left: 4px; }
      .gc-head-people .gc-avatar { box-shadow: 0 0 0 2px var(--dsw-alias-bg-base, #fff); }
      .gc-head-actions { display: flex; gap: 4px; flex: none; align-items: center; }
      .gc-version-chip { padding: 4px 7px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-tertiary, #8a8f98); font: inherit; font-size: 10px; cursor: pointer; }
      .gc-version-new { border-color: #f59e0b; color: #b45309; background: #fffbeb; }
      .gc-update-body { display: flex; flex-direction: column; gap: 10px; }
      .gc-update-version { margin: 0; font-size: 12px; color: var(--dsw-alias-label-secondary, #5b6068); }
      .gc-update-note { margin: 0; padding: 7px 9px; border-radius: 7px; background: #fffbeb; color: #b45309; font-size: 11px; }
      .gc-update-option { display: flex; gap: 9px; padding: 9px 10px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 8px; cursor: pointer; }
      .gc-update-option span { display: flex; flex-direction: column; gap: 2px; }
      .gc-update-option strong { font-size: 12px; }
      .gc-update-option small { color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 10px; line-height: 1.5; }
      .gc-update-actions { display: flex; gap: 8px; justify-content: flex-end; padding-top: 4px; }
      .gc-approval-body { display: flex; flex-direction: column; gap: 10px; }
      .gc-approval-line { margin: 0; font-size: 13px; line-height: 1.5; }
      .gc-approval-reason { margin: 0; max-height: 260px; overflow: auto; padding: 9px 10px; border-radius: 7px; background: #fffbeb; color: #92400e; font-size: 11px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
      .gc-approval-actions { display: flex; gap: 8px; justify-content: flex-end; }
      .gc-fail-chip { display: inline-flex; align-items: center; gap: 3px; padding: 4px 8px; border: 1px solid #fecaca; border-radius: 999px; background: #fef2f2; color: #b91c1c; font: inherit; font-size: 10px; font-weight: 650; cursor: pointer; white-space: nowrap; }
      .gc-fail-chip:hover { background: #fee2e2; }
      .gc-failed-modal-body { max-height: 60vh; padding: 0; }
      .gc-mode-badge { padding: 2px 7px; border-radius: 999px; background: var(--dsw-alias-card-fill, #f2f3f5); color: var(--dsw-alias-label-secondary, #5b6068); font-size: 10px; font-weight: 600; }
      .gc-dot { width: 3px; height: 3px; border-radius: 50%; background: var(--dsw-alias-label-tertiary, #b6bac0); }
      .gc-task-summary { margin: 8px 0; padding: 10px 12px; border: 1px solid color-mix(in srgb, currentColor 16%, transparent); border-radius: 10px; font-size: 12px; line-height: 1.6; overflow-wrap: anywhere; }
      .gc-task-item { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0 10px; margin-top: 3px; }
      .gc-task-item small { grid-column: 1 / -1; font-size: inherit; opacity: .85; }
      .gc-task-item[data-warning=yes], .gc-task-summary p { color: var(--dsw-alias-label-danger, #be6414); margin: 5px 0 0; }
      .gc-archive { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; padding: 8px 0; }
      .gc-history { align-self: center; flex: none; padding: 6px; }
      .gc-transcript > * { flex-shrink: 0; }
      .gc-transcript { flex: 1; min-height: 0; overflow: auto; padding: 20px 22px 8px; display: flex; flex-direction: column; gap: 14px; }
      .gc-msg { display: flex; gap: 10px; align-items: flex-start; max-width: 100%; }
      .gc-msg-mine { flex-direction: row-reverse; }
      .gc-msg-main { display: flex; flex-direction: column; gap: 4px; max-width: min(680px, 82%); }
      .gc-msg-mine .gc-msg-main { align-items: flex-end; }
      .gc-msg-head { display: flex; align-items: baseline; gap: 7px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-msg-name { font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary, #5b6068); }
      .gc-msg-model { font-size: 10px; color: var(--dsw-alias-label-tertiary, #9aa0a8); }
      .gc-msg-time { font-size: 10px; color: var(--dsw-alias-label-caption, #a8adb5); }
      .gc-bubble { padding: 9px 12px; border-radius: 12px; border-top-left-radius: 3px; background: var(--dsw-alias-card-fill, #f4f5f7); line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
      .gc-image-link { display: inline-block; max-width: 100%; }
      .gc-msg-image { display: block; max-width: min(100%, 380px); max-height: 300px; margin: 4px 0; border-radius: 8px; object-fit: contain; background: var(--dsw-alias-card-fill, #f4f5f7); }
      .gc-text-link { color: #2563eb; text-decoration: underline; text-underline-offset: 2px; }
      .gc-file-link { display: inline; padding: 0; border: 0; background: none; color: #2563eb; font: inherit; line-height: inherit; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
      .gc-image-preview { position: fixed; inset: 0; z-index: 80; display: flex; align-items: center; justify-content: center; padding: 36px; background: rgba(15, 18, 24, .78); cursor: zoom-out; }
      .gc-image-preview-img { max-width: 92vw; max-height: 88vh; border-radius: 8px; box-shadow: 0 18px 60px rgba(0,0,0,.45); cursor: default; }
      .gc-image-preview-close { position: absolute; top: 16px; right: 20px; width: 34px; height: 34px; border: 0; border-radius: 50%; background: rgba(255,255,255,.15); color: #fff; font-size: 22px; line-height: 1; cursor: pointer; }
      .gc-context-menu { position: fixed; z-index: 90; display: flex; flex-direction: column; min-width: 210px; padding: 5px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 9px; background: var(--dsw-alias-bg-elevated, #fff); box-shadow: 0 10px 32px rgba(0,0,0,.18); }
      .gc-context-menu button { display: block; width: 100%; padding: 8px 10px; border: 0; border-radius: 6px; background: transparent; color: #1f2329 !important; -webkit-text-fill-color: #1f2329; font: inherit; font-size: 12px; text-align: left; cursor: pointer; }
      .gc-context-menu button:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-msg-mine .gc-bubble { border-top-left-radius: 12px; border-top-right-radius: 3px; }
      .gc-bubble-error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 10%, transparent); color: var(--dsw-alias-state-error-primary, #d93025); border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 30%, transparent); }
      .gc-system { align-self: center; max-width: 80%; padding: 3px 9px; border-radius: 999px; background: var(--dsw-alias-card-fill, #f2f3f5); color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 10px; text-align: center; }
      .gc-message-attachments { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 4px; }
      .gc-message-attachment, .gc-message-attachment-image { padding: 0; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 7px; background: var(--dsw-alias-card-fill, #f7f8fa); color: inherit; font: inherit; cursor: pointer; overflow: hidden; }
      .gc-message-attachment { display: inline-flex; align-items: center; gap: 5px; padding: 5px 8px; font-size: 11px; }
      .gc-message-attachment-image img { display: block; max-width: 220px; max-height: 160px; object-fit: cover; }
      .gc-system-wrap { display: flex; flex-direction: column; align-items: center; gap: 2px; }
      .gc-msg-log { display: flex; flex-direction: column; margin-top: 6px; width: 100%; }
      .gc-msg-actions { display: flex; align-items: center; gap: 2px; margin-top: 2px; opacity: 0; transition: opacity .12s ease; }
      .gc-msg:hover .gc-msg-actions, .gc-msg:focus-within .gc-msg-actions, .gc-system-wrap:hover .gc-msg-actions, .gc-log:hover .gc-msg-actions { opacity: 1; }
      .gc-msg-mine .gc-msg-actions { justify-content: flex-end; }
      .gc-msg-action { width: 24px; height: 22px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-tertiary, #8a8f98); font: inherit; cursor: pointer; }
      .gc-msg-action:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); color: var(--dsw-alias-label-secondary, #5b6068); }
      .gc-msg-action:disabled { cursor: default; opacity: .5; }
      .gc-log .gc-msg-actions { padding: 0 10px 6px; margin-top: 0; opacity: .55; }
      .gc-log:hover .gc-msg-actions { opacity: 1; }
      .gc-chat-empty { margin: auto; text-align: center; color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 12px; }
      .gc-suggestions { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin-top: 10px; }
      .gc-suggestion { padding: 4px 9px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary, #5b6068); font: inherit; font-size: 11px; cursor: pointer; }
      .gc-suggestion:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-composer-wrap { position: relative; padding: 10px 18px 16px; }
      .gc-queue { max-height: 150px; overflow: auto; display: flex; flex-direction: column; gap: 4px; margin: 0 0 6px; }
      .gc-attachments { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 6px; }
      .gc-attachment { display: inline-flex; align-items: center; gap: 5px; max-width: 240px; padding: 4px 6px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 7px; background: var(--dsw-alias-card-fill, #f7f8fa); font-size: 11px; }
      .gc-attachment-thumb { width: 28px; height: 28px; border-radius: 4px; object-fit: cover; }
      .gc-attachment-icon { width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; border-radius: 4px; background: #fff; }
      .gc-attachment-name { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
      .gc-attachment-remove { border: 0; background: transparent; color: #8a8f98; font-size: 15px; line-height: 1; cursor: pointer; }
      .gc-queue-row { display: flex; align-items: center; gap: 6px; padding: 5px 7px; border: 1px solid color-mix(in srgb, #f59e0b 30%, transparent); border-radius: 7px; background: color-mix(in srgb, #f59e0b 10%, transparent); font-size: 11px; }
      .gc-queue-text { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: #8a5a12; }
      .gc-queue-action { flex: none; padding: 2px 5px; border: 0; border-radius: 4px; background: transparent; color: #2563eb; font: inherit; font-size: 10px; cursor: pointer; }
      .gc-queue-action:hover { background: rgba(37, 99, 235, .1); }
      .gc-queue-delete { color: #b91c1c; }
      .gc-errors { border-top: 1px solid var(--dsw-alias-border-l1, #e5e7eb); background: #fffaf3; max-height: 280px; display: flex; flex-direction: column; flex: none; }
      .gc-errors-head { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 7px 18px; border: 0; background: transparent; color: #b45309; font: inherit; font-size: 11px; font-weight: 650; cursor: pointer; }
      .gc-errors-toggle { color: #b45309; }
      .gc-errors-body { overflow: auto; overscroll-behavior: contain; padding: 0 18px 10px; display: flex; flex-direction: column; gap: 7px; }
      .gc-error-row { border: 1px solid #f3d9b5; border-radius: 8px; background: #fff; padding: 7px 9px; }
      .gc-error-title { font-size: 11px; font-weight: 650; color: #92400e; margin-bottom: 3px; }
      .gc-error-detail { font-size: 11px; color: #b45309; overflow-wrap: anywhere; }
      .gc-error-diagnosis { display: flex; flex-direction: column; gap: 3px; margin-bottom: 8px; padding: 8px 10px; border: 1px solid #fecaca; border-radius: 7px; background: #fef2f2; color: #991b1b; font-size: 12px; }
      .gc-error-diagnosis strong { font-size: 12px; }
      .gc-error-diagnosis span { color: #b91c1c; line-height: 1.5; }
      .gc-error-pre { margin: 5px 0 0; padding: 6px 8px; max-height: 110px; overflow: auto; border-radius: 5px; background: #f8fafc; color: #334155; font-family: var(--dsw-font-family-code, ui-monospace, monospace); font-size: 10px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
      .gc-error-output { color: #7f1d1d; background: #fef2f2; }
      .gc-error-note { margin: 2px 0 0; color: #92400e; font-size: 10px; line-height: 1.5; }
      .gc-model-error { margin-top: 4px; padding: 2px 7px; border: 1px solid #fecaca; border-radius: 999px; background: #fef2f2; color: #b91c1c; font: inherit; font-size: 10px; cursor: pointer; }
      .gc-tool-button { border: 1px solid #fecaca; cursor: pointer; font: inherit; }
      .gc-modal-backdrop { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(2, 6, 15, .66); }
      .gc-modal.gc-error-modal { width: min(720px, 92vw); max-height: 82vh; display: flex; flex-direction: column; border: 1px solid #3a4048; border-radius: 12px; background: #1b1f24; color: #e5e7eb; box-shadow: 0 24px 64px rgba(0,0,0,.45); overflow: hidden; }
      .gc-error-modal .gc-modal-head { display: flex; align-items: center; gap: 8px; padding: 10px 14px; border-bottom: 1px solid #3a4048; background: #15181c; }
      .gc-error-modal .gc-modal-title { flex: 1; min-width: 0; color: #fbbf24; font-size: 12px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .gc-modal-close { width: 26px; height: 26px; border: 0; border-radius: 6px; background: transparent; color: #cbd5e1; font-size: 18px; line-height: 1; cursor: pointer; }
      .gc-modal-close:hover { background: rgba(148, 163, 184, .16); color: #fff; }
      .gc-error-modal .gc-modal-body { overflow: auto; padding: 12px 14px 16px; display: flex; flex-direction: column; gap: 8px; color: #dbe3ee; }
      .gc-error-modal .gc-error-detail { font-size: 11px; color: #fcd34d; overflow-wrap: anywhere; }
      .gc-error-modal .gc-error-pre { margin: 5px 0 0; padding: 7px 9px; max-height: 160px; overflow: auto; border: 1px solid #333a44; border-radius: 5px; background: #111418; color: #e5e7eb; font-family: var(--dsw-font-family-code, ui-monospace, monospace); font-size: 10px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
      .gc-error-modal .gc-error-output { color: #fecaca; border-color: #4c2626; background: #241416; }
      .gc-error-modal .gc-error-block { display: flex; flex-direction: column; gap: 3px; }
      .gc-error-modal .gc-error-label { color: #94a3b8; font-size: 10px; font-weight: 650; text-transform: uppercase; letter-spacing: .04em; }
      .gc-error-modal .gc-error-note { margin: 2px 0 0; color: #fcd34d; font-size: 10px; line-height: 1.5; }
      .gc-composer { border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 12px; background: var(--dsw-alias-bg-layer-1, #fff); padding: 8px 8px 6px 12px; box-shadow: 0 1px 2px rgba(0,0,0,.03); }
      .gc-composer:focus-within { border-color: var(--dsw-alias-state-business-primary, #2563eb); box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary, #2563eb); }
      .gc-composer-input { width: 100%; resize: none; border: 0; outline: 0; background: transparent; color: inherit; font: inherit; line-height: 1.55; min-height: 44px; max-height: 180px; }
      .gc-composer-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; }
      .gc-composer-hint { font-size: 10px; color: var(--dsw-alias-label-caption, #a8adb5); }
      .gc-composer-actions { display: flex; align-items: center; gap: 6px; }
      .gc-mention-pop { position: absolute; left: 18px; right: 18px; bottom: calc(100% - 2px); max-height: 220px; overflow: auto; padding: 5px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 10px; background: var(--dsw-alias-bg-layer-1, #fff); box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0,0,0,.14)); z-index: 3; }
      .gc-mention-row { display: flex; align-items: center; gap: 9px; width: 100%; padding: 6px 8px; border: 0; border-radius: 7px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
      .gc-mention-row:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-mention-active { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-mention-name { font-weight: 600; }
      .gc-mention-model { margin-left: auto; font-size: 10px; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-typing { display: flex; align-items: center; gap: 9px; padding: 2px 2px; font-size: 11px; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-typing-dots { display: inline-flex; gap: 3px; }
      .gc-typing-dots i { width: 4px; height: 4px; border-radius: 50%; background: currentColor; animation: gc-blink 1.1s infinite ease-in-out; }
      .gc-typing-dots i:nth-child(2) { animation-delay: .15s; }
      .gc-typing-dots i:nth-child(3) { animation-delay: .3s; }
      @keyframes gc-blink { 0%, 80%, 100% { opacity: .25; } 40% { opacity: 1; } }
      .gc-error { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 8px 18px 0; padding: 7px 10px; border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 8%, transparent); color: var(--dsw-alias-state-error-primary, #d93025); font-size: 11px; }
      .gc-link { border: 0; background: transparent; color: inherit; font-size: 15px; cursor: pointer; padding: 0 3px; }
      .gc-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 40px; text-align: center; }
      .gc-empty-art { width: 92px; height: 92px; display: grid; place-items: center; border-radius: 26px; background: var(--dsw-alias-card-fill, #f2f3f5); color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-empty h2 { margin: 4px 0 0; font-size: 17px; font-weight: 650; }
      .gc-empty p { margin: 0; max-width: 430px; color: var(--dsw-alias-label-tertiary, #8a8f98); line-height: 1.7; font-size: 12px; }
      .gc-avatar { display: inline-grid; place-items: center; flex: none; border-radius: 50%; background: color-mix(in srgb, currentColor 12%, transparent); border: 1.5px solid #8b8b8b; overflow: hidden; line-height: 1; }
      .gc-icon-btn { display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary, #5b6068); cursor: pointer; }
      .gc-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-icon-btn:disabled { opacity: .35; cursor: default; }
      .gc-danger { color: var(--dsw-alias-state-error-primary, #d93025); }
      .gc-danger-text { color: var(--dsw-alias-state-error-primary, #d93025); }
      .gc-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 12px; border: 1px solid transparent; border-radius: 7px; font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; }
      .gc-btn-sm { height: 26px; padding: 0 9px; font-size: 11px; }
      .gc-btn-primary { background: var(--dsw-alias-state-business-primary, #2563eb); color: var(--dsw-alias-label-primary-foreground, #fff); }
      .gc-btn-primary:hover { filter: brightness(1.06); }
      .gc-btn-primary:disabled { opacity: .45; cursor: default; filter: none; }
      .gc-btn-ghost { border-color: var(--dsw-alias-border-l2, #d8dbe0); background: transparent; color: var(--dsw-alias-label-secondary, #5b6068); }
      .gc-btn-ghost:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-spinner { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--dsw-alias-border-l2, #d8dbe0); border-top-color: var(--dsw-alias-state-business-primary, #2563eb); animation: gc-spin .8s linear infinite; }
      @keyframes gc-spin { to { transform: rotate(360deg); } }
      .gc-muted { color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 12px; }
      .gc-overlay { position: fixed; inset: 0; z-index: 80; display: grid; place-items: center; background: var(--dsw-alias-bg-mask-1, color-mix(in srgb, #000 38%, transparent)); backdrop-filter: var(--dsw-mask-blur, blur(2px)); padding: calc(24px + var(--dsh-frame-chrome-top, 0px)); }
      .gc-overlay-dismiss { position: absolute; inset: 0; border: 0; background: transparent; cursor: default; }
      .gc-modal { position: relative; z-index: 1; max-height: calc(100vh - 64px); display: flex; flex-direction: column; border-radius: 14px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); background: var(--dsw-alias-bg-layer-1, #fff); box-shadow: var(--dsw-elevation-prominent, 0 24px 64px rgba(0,0,0,.24)); }
      .gc-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 15px 18px 12px; }
      .gc-modal-title { margin: 0; font-size: 15px; font-weight: 650; }
      .gc-modal-body { overflow: auto; padding: 0 18px 8px; display: flex; flex-direction: column; gap: 10px; }
      .gc-modal-foot { padding: 10px 18px 15px; border-top: 1px solid var(--dsw-alias-border-l1, #e5e7eb); }
      .gc-modal-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; }
      .gc-spacer { flex: 1; }
      .gc-field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
      .gc-workspace-row { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .gc-workspace-row .gc-input { flex: 1; min-width: 0; text-overflow: ellipsis; }
      .gc-workspace-pick { flex: none; height: 30px; }
      .gc-label { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary, #5b6068); }
      .gc-input, .gc-select, .gc-textarea { width: 100%; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 7px; background: var(--dsw-alias-bg-base, #fff); color: inherit; font: inherit; font-size: 12px; padding: 7px 9px; outline: 0; }
      .gc-input:focus, .gc-select:focus, .gc-textarea:focus { border-color: var(--dsw-alias-state-business-primary, #2563eb); box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary, #2563eb); }
      .gc-input-lg { height: 36px; font-size: 14px; font-weight: 600; }
      .gc-textarea { resize: vertical; line-height: 1.55; }
      .gc-persona { min-height: 54px; }
      .gc-form-error { margin: 0; padding: 7px 9px; border-radius: 7px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 9%, transparent); color: var(--dsw-alias-state-error-primary, #d93025); font-size: 11px; }
      .gc-form-warn { margin: 0; padding: 7px 9px; border-radius: 7px; background: color-mix(in srgb, var(--dsw-alias-state-warn-label, #a15c00) 10%, transparent); color: var(--dsw-alias-state-warn-label, #a15c00); font-size: 11px; }
      .gc-mode-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
      .gc-mode { display: flex; flex-direction: column; gap: 3px; padding: 9px 10px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 9px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
      .gc-mode strong { font-size: 12px; }
      .gc-mode span { font-size: 10px; color: var(--dsw-alias-label-tertiary, #8a8f98); line-height: 1.45; }
      .gc-mode-active { border-color: var(--dsw-alias-state-business-primary, #2563eb); box-shadow: 0 0 0 1px var(--dsw-alias-state-business-primary, #2563eb) inset; background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #2563eb) 6%, transparent); }
      .gc-advanced { display: flex; flex-direction: column; gap: 9px; margin-top: 4px; padding: 11px; border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); border-radius: 10px; background: var(--dsw-alias-card-fill, #fafbfc); }
      .gc-toggle-stack { display: flex; flex-direction: column; gap: 2px; }
      .gc-toggle { display: flex; align-items: flex-start; gap: 9px; padding: 6px 4px; border-radius: 7px; cursor: pointer; }
      .gc-toggle:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-toggle input { margin: 2px 0 0; width: 15px; height: 15px; accent-color: var(--dsw-alias-state-business-primary, #2563eb); flex: none; }
      .gc-toggle-disabled { opacity: .5; cursor: default; }
      .gc-toggle-copy { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .gc-toggle-copy strong { font-size: 12px; font-weight: 600; }
      .gc-toggle-hint { font-size: 10px; line-height: 1.45; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-select-small { width: 72px; }
      .gc-badge-tool { background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #2563eb) 9%, transparent); color: var(--dsw-alias-state-business-primary, #2563eb); }
      .gc-bubble-streaming { border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); }
      .gc-caret { display: inline-block; width: 6px; height: 14px; margin-left: 2px; vertical-align: -2px; border-radius: 1px; background: currentColor; opacity: .65; animation: gc-caret 1s step-end infinite; }
      @keyframes gc-caret { 50% { opacity: 0; } }
      .gc-thinking { display: inline-flex; gap: 3px; align-items: center; padding: 2px 0; }
      .gc-thinking i { width: 4px; height: 4px; border-radius: 50%; background: currentColor; opacity: .4; animation: gc-blink 1.1s infinite ease-in-out; }
      .gc-thinking i:nth-child(2) { animation-delay: .15s; }
      .gc-thinking i:nth-child(3) { animation-delay: .3s; }
      .gc-tools { display: flex; flex-wrap: wrap; gap: 4px; }
      .gc-tool { display: inline-flex; align-items: center; max-width: 100%; padding: 2px 7px; border-radius: 999px; background: var(--dsw-alias-card-fill, #f2f3f5); color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .gc-tool-error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 9%, transparent); color: var(--dsw-alias-state-error-primary, #d93025); }
      .gc-log { align-self: stretch; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 10px; background: var(--dsw-alias-card-fill, #f7f8fa); overflow: hidden; }
      .gc-log-stack { display: flex; flex-direction: column; gap: 6px; padding-top: 8px; border-top: 1px dashed var(--dsw-alias-border-l2, #d8dbe0); }
      .gc-log-summary { display: inline-flex; align-items: center; gap: 5px; align-self: flex-start; padding: 3px 8px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-tertiary, #8a8f98); font: inherit; font-size: 10px; cursor: pointer; }
      .gc-log-summary:hover { background: var(--dsw-alias-interactive-bg-hover, #f2f3f5); }
      .gc-failed-summary { position: sticky; top: 0; z-index: 3; align-self: stretch; border: 1px solid #fecaca; border-radius: 10px; background: color-mix(in srgb, #ef4444 6%, var(--dsw-alias-card-fill, #fff)); overflow: hidden; }
      .gc-failed-head { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 8px 11px; border: 0; background: transparent; color: #b91c1c; font: inherit; font-size: 11px; font-weight: 650; cursor: pointer; }
      .gc-failed-chevron { color: #b91c1c; }
      .gc-failed-body { display: flex; flex-direction: column; gap: 6px; max-height: 420px; overflow: auto; padding: 0 8px 8px; }
      .gc-log-stack-head { font-size: 10px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-log-error { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #d93025) 35%, transparent); }
      .gc-log-head { display: flex; align-items: center; gap: 7px; padding: 7px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1, #e5e7eb); font-size: 11px; cursor: pointer; user-select: none; }
      .gc-log-head:focus-visible { outline: 2px solid var(--dsw-focus-ring-color, #2563eb); outline-offset: -2px; }
      .gc-log-badge { padding: 1px 6px; border-radius: 999px; background: color-mix(in srgb, #8b5cf6 13%, transparent); color: #7c3aed; font-size: 10px; font-weight: 600; }
      .gc-log-title { font-weight: 600; color: var(--dsw-alias-label-secondary, #5b6068); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .gc-log-status { margin-left: auto; font-size: 10px; color: var(--dsw-alias-label-tertiary, #8a8f98); white-space: nowrap; }
      .gc-review-link { flex: none; font-size: 10px; color: var(--dsw-alias-state-business-primary, #2563eb); }
      .gc-log-toggle { color: var(--dsw-alias-label-tertiary, #8a8f98); font-size: 12px; width: 14px; text-align: center; flex: none; }
      .gc-log-body { margin: 0; padding: 8px 10px; max-height: 260px; overflow: auto; overscroll-behavior: contain; font-size: 11px; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--dsw-alias-label-secondary, #5b6068); font-family: var(--dsw-font-family-code, ui-monospace, monospace); }
      .gc-log-diagnosis { display: flex; flex-direction: column; gap: 2px; margin: 6px 10px 9px; padding: 7px 9px; border: 1px solid #fecaca; border-radius: 7px; background: #fef2f2; color: #991b1b; font-size: 11px; }
      .gc-log-diagnosis small { color: #b91c1c; opacity: .8; overflow-wrap: anywhere; }
      .gc-section-head { display: flex; align-items: center; justify-content: space-between; margin-top: 4px; }
      .gc-section-title { font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      .gc-member-card { display: flex; flex-direction: column; gap: 8px; padding: 11px; border: 1px solid var(--dsw-alias-border-l1, #e5e7eb); border-radius: 10px; background: var(--dsw-alias-card-fill, #fafbfc); }
      .gc-member-agent { border-color: color-mix(in srgb, var(--dsw-alias-state-business-primary, #2563eb) 45%, var(--dsw-alias-border-l1, #e5e7eb)); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #2563eb) 4%, var(--dsw-alias-card-fill, #fafbfc)); }
      .gc-chip-agent { border-color: var(--dsw-alias-state-business-primary, #2563eb); color: var(--dsw-alias-state-business-primary, #2563eb); }
      .gc-badge-agent { background: color-mix(in srgb, #8b5cf6 12%, transparent); color: #7c3aed; }
      .gc-member-options { display: flex; align-items: center; gap: 8px; }
      .gc-field-compact { flex-direction: row; align-items: center; gap: 7px; }
      .gc-field-compact .gc-select { width: 66px; }
      .gc-member-row { display: grid; grid-template-columns: 64px minmax(100px, 1fr) minmax(130px, 1.2fr) auto; gap: 8px; align-items: end; }
      .gc-field-emoji { width: 64px; }
      .gc-input-emoji { text-align: center; font-size: 17px; padding: 5px 4px; }
      .gc-member-actions { display: flex; align-items: center; gap: 3px; padding-bottom: 1px; }
      .gc-chip { height: 26px; padding: 0 8px; border: 1px solid var(--dsw-alias-border-l2, #d8dbe0); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-tertiary, #8a8f98); font: inherit; font-size: 10px; font-weight: 600; cursor: pointer; white-space: nowrap; }
      .gc-chip-active { border-color: var(--dsw-alias-state-business-primary, #2563eb); color: var(--dsw-alias-state-business-primary, #2563eb); background: color-mix(in srgb, var(--dsw-alias-state-business-primary, #2563eb) 8%, transparent); }
      .gc-hint { margin: 0; font-size: 10px; line-height: 1.5; color: var(--dsw-alias-label-tertiary, #8a8f98); }
      @media (pointer: coarse) {
        .gc-input, .gc-select, .gc-textarea, .gc-composer-input { font-size: 16px; }
      }
      @media (max-width: 860px) {
        .gc-side { width: 212px; }
        .gc-brand-sub { display: none; }
        .gc-member-row { grid-template-columns: 56px 1fr; }
        .gc-field-model { grid-column: 1 / -1; }
        .gc-member-actions { grid-column: 1 / -1; justify-content: flex-end; }
        .gc-mode-grid { grid-template-columns: 1fr; }
        .gc-msg-main { max-width: 88%; }
      }
      .gc-chip-route-ok { border-color: #22c55e; color: #15803d; background: #f0fdf4; }
      .gc-route-result { margin-top: 6px; padding: 7px 9px; border-radius: 7px; font-size: 11px; line-height: 1.5; }
      .gc-route-result-ok { background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; }
      .gc-route-result-error { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
      .gc-route-raw { display: block; margin-top: 3px; opacity: .75; font-size: 10px; overflow-wrap: anywhere; }
    `

    return {
      inject: ['slots', 'locale', 'sessions', 'remote', 'remote.session', 'workspaces', 'uiWorkspace', 'layout', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'group-chat: dictionaries')
        const t = ctx.locale.bind(NS)
        window.addEventListener('error', event => {
          reportClientError(`window.error: ${event.message ?? ''}\n${event.error?.stack ?? ''}`)
        })
        window.addEventListener('unhandledrejection', event => {
          reportClientError(`unhandledrejection: ${event.reason?.stack ?? event.reason ?? ''}`)
        })
        const openExternal = url => {
          try {
            if (ctx.get('sidebarRightTabs')?.get('browser') !== undefined) {
              ctx.sidebarRight.openTab('browser', { params: { url } })
              return
            }
          } catch {
            // Fall through to a normal browser window.
          }
          window.open(url, '_blank', 'noopener,noreferrer')
        }
        /** Open the harness directory picker and return the chosen absolute path. */
        const pickDirectory = () => ctx.uiWorkspace.pickDirectory()
        // A best-effort readiness mark: the Host exposes the timestamp, so an
        // installation can prove the browser half actually activated.
        void api({ action: 'client-ready', userAgent: navigator.userAgent, version: '0.18.2' }).catch(() => {})
        ctx.effect(() => {
          let source
          try {
            source = new EventSource('/group-chat/events')
          } catch {
            return undefined
          }
          const onChat = event => {
            try {
              const payload = JSON.parse(event.data)
              if (payload.type !== 'open-target' || payload.target === undefined) return
              if (payload.target.kind === 'session' && typeof payload.target.sessionId === 'string') {
                const workspace = (typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined) ?? ctx.uiWorkspace
                if (typeof workspace?.openSession === 'function') workspace.openSession(payload.target.sessionId)
                const layout = (typeof ctx.get === 'function' ? ctx.get('layout') : undefined) ?? ctx.layout
                if (typeof layout?.selectPanel === 'function') layout.selectPanel(null)
              }
              if (payload.target.kind === 'group' && typeof payload.target.groupId === 'string') {
                window.sessionStorage.setItem('gc-open-group', payload.target.groupId)
                window.dispatchEvent(new CustomEvent('dsh-group-chat-open-group', { detail: payload.target.groupId }))
                const layout = (typeof ctx.get === 'function' ? ctx.get('layout') : undefined) ?? ctx.layout
                if (typeof layout?.selectPanel === 'function') layout.selectPanel(PANEL_ID)
              }
            } catch {
              // Ignore malformed events.
            }
          }
          source.addEventListener('chat', onChat)
          return () => {
            source.removeEventListener('chat', onChat)
            source.close()
          }
        }, 'group-chat: open notification target')
        ctx.slots.inject('main', () => ctx.slots.register({          name: 'main',
          key: PANEL_ID,
          locale: NS,
          inject: () => ({ t, pickDirectory, openExternal, testRoute }),
        }, GroupChatPanel))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          locale: NS,
          label: () => t('panel'),
        }, GroupChatIcon))
      },
    }
  },
})
