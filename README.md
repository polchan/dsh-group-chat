# DSH Group Chat / 多模型群聊

[中文](#中文) | [English](#english) · [GitHub](https://github.com/polchan/dsh-group-chat) · [Releases](https://github.com/polchan/dsh-group-chat/releases) · [MIT](LICENSE)

> **v0.18.2** · DeepSeek Harness `0.2.2-rc.5` · Web GUI · Windows tested
>
> 多位不同模型的机器人共享一个群聊房间：流式回复、工作区文件工具、`@` 点名、机器人互相 `@` 讨论；还可以把成员标记为 **Agent**，让它在真实 DSH 会话里使用完整工具、MCP、子代理和命令。Agent 的执行过程会作为日志卡片出现在群聊里，普通 Bot 也能看到并检查。
>
> Several model-backed bots share one room: streaming replies, workspace file tools, `@` mentions, and bot-to-bot discussions. Mark a member as an **Agent** to run it in a real DSH session with full tools, MCP, subagents, and commands. Its execution log appears in the room so normal bots can review it.

---

## 中文

### 功能

- **成员即模型**：1–6 位机器人，各有名字、emoji 头像、人设和 provider/model，可以混用不同厂商的模型。
- **发送队列**：Agent 或普通 Bot 还在生成时，可以继续输入并发送；消息会在当前执行结束后按顺序自动发出。
- **复制 / 分叉**：每条消息下方都有「复制」和「分叉」。分叉会以该消息为终点复制群历史，创建一个成员配置相同的新群，后续消息清空，Agent 会话重新开始。
- **点名校验**：请以空格、标点或行尾结束成员名，例如 `@小析 请核对`。未知名称和部分匹配不会回退到全员执行。代码片段中的 @ 不用于点名。
- **本轮汇总**：新消息会展示 Agent 和普通机器人的回合状态。无正式回复与仅执行工具分别标记，不当作成功。重载后未完成的普通机器人任务会标记中断，不自动重放，先核对文件再决定是否重新点名。
- **历史与记忆**：编辑期间若新增消息，需重新选择原消息。清空或编辑可选择重置 Agent 绑定，也可保留群历史单独重置绑定。原 DSH 会话及文件不会被删除或回滚，新会话仍可看到当前保留的群聊上下文。删除群后移除本地对应草稿与发件箱。
- **长日志**：超过 12,000 字符的新增插件执行日志按回合另存到群数据目录的 `agent-logs`，按需读取。只包含群聊采集的日志，工具结果等仍按摘要保存。旧版已省略的部分无法补回。导出、分叉及 JSON 备份只含日志尾部，迁移时请另行保留日志目录；清空历史不会物理擦除已备份的记录或扩展日志。
- **后台调度**：Host 持久化当前消息的 Agent 轮次，关闭面板或刷新不影响后续成员。准备或执行失败后继续下一位；本轮结束后可单独重试失败或停止的轮次。已提交但结果不明的任务不自动重放。普通 Bot 的 @ 仅能追加普通 Bot。
- **原任务重试**：失败、停止或达到输出上限时，保留首次提交的群聊输入。单独重试不回滚 DSH 会话历史、文件或已产生的操作，请先核对结果。
- **独立发件箱**：按群保存草稿、附件引用与待发送记录，在当前网页来源的本地存储中保留至确认。网络错误后可用原请求编号重试；若界面关闭，尚未提交的发件箱记录等待再次打开。不同端口或浏览器不共享本地存储。
- **历史和备份**：默认每群加载最近 100 条，可向前加载。自动备份保留最近 5 份有效历史版本；手动备份单独保存。主存档异常时尝试恢复，不能安全恢复则只读。导入 JSON（≤32 MiB）只创建副本，解除会话绑定并关闭自动批准与 Shell；导出含历史和附件路径，不含附件文件本身。
- **Agent 顺序与普通 Bot 并行**：全员模式下 Agent 成员仍逐个执行，后一个会等前一个 `turn/end` 后才启动；普通 Bot 由 Host 在后台执行，不再用长 HTTP 请求阻塞 Agent 启动。每个 Agent 的执行记录显示在对应最终消息的卡片下方。
- **执行状态按 turn 对齐**：Agent 日志记录 `turn/start` 的 turn 号，只有同一 turn 的 `turn/end` 才能结束记录；避免排队 turn/旧 turn 提前把状态改错。
- **工具轮数上限**：普通 Bot 每回合最多 100 轮工具调用（原 32）；Agent 使用 DSH Agent 循环。
- **群聊 Agent 工作区归属**：注册群工作目录为 DSH Workspace，并用 `sessionController.create({ workspaceId })` 在创建时直接挂入；Host 启动时也会把已绑定的旧会话通过 `attachSession` 自动迁移；回合结束后归档，不再落入「未分组」。
- **自动审批开关**：群设置可开启「自动审批」；群内 Agent 的审批请求自动允许一次，不再弹窗。
- **群聊审批优先**：关闭自动审批时，审批拦截优先于原生 UI，只在群聊里弹。
- **群聊审批弹窗**：Agent 在群里请求审批时，群聊面板弹出「允许一次 / 拒绝 / 取消」，审批结果回传 DSH 会话。
- **完整历史**：不再把群聊历史截断到 400 条；所有消息都持久化保存（模型 prompt 仍按 400k 字符预算裁剪）。
- **队列持久化**：运行中发送的消息写入 localStorage，刷新后仍保留，可编辑/立即执行/删除。
- **模型自检**：成员设置里的「测试通道」会对所选 provider/model 发一次最小请求，显示可用/延迟，或分类后的失败原因。
- **错误解释**：模型/Agent 失败会分类为模型通道不可用、上游站点错误、认证、限流、上下文超限、超时、网络等，并显示处理建议和原始错误。
- **远程命令提示**：复杂 ssh 命令先写脚本再 scp，引号/EOF 错误不要原样重试。
- **刷新后运行状态**：Host 返回 `running` / `agentPending`；刷新后仍显示 Agent 执行提示、实时日志和停止按钮。
- **会话恢复**：重载只接管 RPC、会话和 DSH 回合匹配的任务。更改群工作目录时保留原会话和群聊记录，下次执行时在新目录重新绑定。
- **执行记录收纳**：每条 Bot 消息下方对应一条「⚙ Agent 执行记录 · N」，点击弹窗查看；不再把所有记录合并到底部，运行中的记录保持展开。
- **插件更新**：标题栏版本按钮可设置「仅通知 / 自动更新 / 关闭」；自动更新会下载 GitHub Release、校验 SHA256、安装并提示重启。
- **编辑历史消息**：✎ 恢复文本和附件，不立即删除历史。确认发送后，先备份再一次性替换该消息及其后续记录；请求失败可在发件箱重试。
- **运行中的消息队列**：运行期间发送的消息进入队列，可编辑、立即执行或删除；停止不会清空队列。
- **文件/图片链接**：Bot 回复里的 Markdown 链接、`![图片](路径)` 和相对路径可点击；图片在消息内预览，文件用系统默认程序打开。
- **点击通知跳转**：点击「DSH · 会话完成」Toast 会打开对应会话；点击「群聊」Toast 会打开对应群聊房间。
- **全局完成/提问通知**：DSH 任意根会话回合结束时，如果 DSH 不在前台，就弹 DSH 原生通知并亮任务栏绿点；Agent 通过 `ask_user_question` 等待选择时也会提示。
- **失败执行收纳**：只保留最近一轮回复中失败的 Agent 记录；聊天区不显示失败卡片，标题栏右侧「⚠ 执行失败 · N」按钮打开详情。
- **群聊列表未读点**：未读房间名称后面显示绿色小圆点；打开该房间后清除。
- **停止与超时**：停止当前轮次及剩余成员，不清空后续排队消息。等待 DSH 确认，15 秒仍未确认会提示再次停止。普通 Bot 单次请求超时 180 秒；Agent 准备上限 90 秒，运行时不按时长截断。
- **错误详情弹窗**：点击红色工具/模型错误标签，可查看失败命令、退出码和 stderr 输出。
- **流式回复**：模型 token 通过 SSE 实时推到气泡里，不用等整段生成完。
- **工作区文件工具**：Bot 可以列目录、读文件、写文件、按文本搜索；全部限制在群聊设置的「工作目录」内。
- **可选命令执行**：打开后 Bot 可以在工作目录运行 PowerShell；默认关闭。
- **三种回复方式**：主管回复、全员回复、仅 `@` 回复；消息里 `@` 到的成员优先接话。
- **机器人互相 @**：机器人回复里 `@` 另一位成员时，对方会自动接话；可设置连续回复上限（1–8，默认 3）。
- **Agent 成员**：把某位成员勾选为「作为 Agent 运行」，它会绑定一个真实 DSH 会话，拥有当前 profile 的工具、MCP、子代理和命令能力；会话在回合结束后自动归档，不长期占用工作区。
- **群内执行过程**：Agent 的工具调用和结果会实时写入群聊里的「执行过程」卡片；普通 Bot 的上下文包含这段日志，可以立即审查。
- **停止生成**：随时中断当前这一轮讨论。
- **本地持久化**：群聊、成员、消息和工具调用记录保存在本机。
- **设置面板**：改群名、模式、成员、模型、人设、工作目录、工具开关和讨论上限。

### 安装

**从 GitHub（推荐）**

1. 克隆仓库：
   ```powershell
   git clone https://github.com/polchan/dsh-group-chat.git
   ```
2. 打开 DSH Web GUI → 左侧 **Plugins** → **Add plugin**，选择克隆下来的 `dsh-group-chat/` 目录，或直接粘贴仓库 URL。
3. 确认 `Group chat` / `多模型群聊` bundle 已启用。
4. 刷新页面，左侧出现「群聊」入口。

也可以从 [Releases](https://github.com/polchan/dsh-group-chat/releases) 下载 zip，解压后按上面第 2 步安装。

> DSH 以链接方式安装本地目录，**不要移动或删除克隆/解压后的目录**，否则插件会失效。包名 `@local/dsh-group-chat` 是本地 bundle 名，不是 npm 发布名。

### 使用

1. 点「群聊」→「新建群聊」。
2. 给群起名字，编辑默认成员（名字、头像、模型、人设），可继续添加成员。
3. 选回复方式；需要文件/命令能力时打开「工具与讨论」里的开关，并用「选择目录」按钮通过系统/内置目录选择器设置工作目录。
4. 创建后在输入框说话；输入 `@` 可点名，Enter 发送，Shift+Enter 换行。
5. 右上角齿轮打开设置；生成中可点「停止」。

### 回复方式

| 模式 | 行为 |
|---|---|
| 主管回复 | 只由标为「主管」的机器人回答 |
| 全员回复 | 每位机器人各回答一条 |
| 仅 @ 回复 | 只有被 `@名字` 点到的机器人回答 |

无论当前模式，消息里 `@` 到的成员都会优先收到这条消息。机器人回复里 `@` 其他成员会触发后续发言，受「连续回复上限」约束。

### 工具与权限

- **文件工具**：`list_files`、`read_file`、`write_file`、`search_files`。
- **命令工具**：`run_command`，仅当该群开启「允许执行命令」时提供。
- **工作目录**：每个群单独设置；留空时使用当前工作区（DSH 最近使用的 workspace）。
- **边界**：文件工具拒绝绝对路径逃逸和 `..` 逃逸；但命令执行本身不受工作目录限制，打开前请确认这是你信任的工作区。
- **审批**：插件不会为每次文件写入/命令单独弹审批；请只在你愿意让 Bot 改动的目录里开启写文件和命令能力。

### 流式与机器人讨论

- 浏览器通过 `/group-chat/events`（SSE）接收 `turn-start`、`delta`、`tool`、`turn-end` 事件。
- 一轮用户消息会按队列依次执行首轮回复和机器人 `@` 触发的后续回复。
- 「连续回复上限」包含首轮；首轮全员回复不会被截断，额外讨论受上限约束。
- 达到上限后，后续 `@` 不再自动接话，界面会显示一条提示。

### Agent 成员（混合架构）

普通成员走插件内的轻量模型；勾选「作为 Agent 运行」的成员走真实 DSH 会话。

1. 在成员编辑里勾选 Agent 并保存（只记录标记，不立即建会话）。
2. 该成员第一次发言时，插件按成员模型创建真实 DSH 会话，并把它绑定到成员；有群工作目录时会先注册 Workspace，再用 `sessionController.create({ workspaceId })` 直接挂入，回合结束后尝试归档。
3. 群聊把当前上下文和任务作为 prompt 送进会话；回合开始前自动取消归档，结束后再归档，因此不会长期占用工作区侧边栏。
4. Agent 使用真实工具、MCP、子代理和命令执行任务；输出在群聊执行记录卡片里逐字流式显示。
5. 最终的完整回复、工具步骤和结果回传到群聊；同一个会话持续复用，后续消息继续进入这个会话。
6. 每轮执行会生成一张「执行过程」卡片，包含工具调用/结果；这些卡片集中在消息列表下方的「AGENT 执行记录」区域，避免和普通消息混淆。点卡片上的「请群友检查」会把审查请求填入输入框，发给普通 Bot。

**权限**：Agent 成员继承当前 profile 的权限预设（本机 desktop profile 当前是 `workspace-write` / ask），是否自动批准取决于 profile 和群里的「自动审批」开关。请只在你信任的工作区启用 Agent 成员。

**限制**：

- Agent 成员的输出在执行记录卡片里逐字流式显示；最终完整回复作为群消息回传，工具标签是回合内工具名汇总。
- Agent 成员与普通成员之间的互相 `@` 连锁暂时不会自动路由。
- 删除成员或群聊不会删除已创建的 DSH 会话；这些会话通常处于归档状态，可在归档列表中手动清理。
- 选择成员模型会同时更新 DSH 的默认模型设置（DSH 的 `selectModel` 行为）。

### 数据与接口

- 状态文件：`$DSH_HOME/group-chat/state.json`（默认 `~/.dsh/group-chat/state.json`）。
- 不保存 API Key；使用 DSH「设置 → 模型」里已配置的模型和凭据。
- 接口：`POST /group-chat/api`（操作）、`GET /group-chat/events`（SSE）。
- 浏览器请求要求同源并通过 DSH 连接认证；跨站请求、`text/plain` 简单请求和无认证请求都会被拒绝。所有接口（包括本地脚本）现在都必须携带 DSH 连接认证。

### 边界

- 普通群聊 Bot 是「带本插件工具的模型调用」，不是完整 DSH Agent；勾选「作为 Agent 运行」的成员才是真实 DSH 会话，拥有当前 profile 的完整工具、MCP、子代理和命令能力；Agent 输出在群聊执行记录里流式显示，会话在空闲时自动归档。
- 目前面向 Web GUI；Electron 以 `file://` 加载时不应直接使用这些相对路径接口。
- 群聊历史不设条数上限；每次回复最多携带最近约 80 条 / 400,000 字符上下文。
- 回复非逐字持久化：流式内容在浏览器里实时显示，最终以完整消息落盘。
- 不跨设备同步；多实例共享同一个 `~/.dsh` 会互相覆盖状态文件，不建议。
- 每条回复都会消耗模型 token；「全员回复」会并发/连续调用所有相关成员。

### 常见问题

| 现象 | 原因 / 处理 |
|---|---|
| 没有「群聊」入口 | 刷新页面；确认 Plugins 里 bundle 已启用；确认本地目录还在 |
| 流式不出现 | 只用最终消息也可用；检查是否通过 DSH Web URL 打开（而非 file://），以及浏览器是否拦截 SSE |
| 工具调用全失败 | 检查群设置里的工作目录是否为存在的绝对路径；读文件是否超过 1 MB；写文件是否超过 400 KB |
| 命令工具不可用 | 该群未开启「允许执行命令」，或未开启文件工具 |
| 回复是错误气泡 | 检查「设置 → 模型」的模型/凭据；错误信息会显示在气泡里 |
| 请求 401/403 | 请从 DSH 打印的已认证 Web URL 打开页面；不要用脚本直接打接口 |

### 文件结构

| 文件 | 作用 |
|---|---|
| `index.js` | Host 半：状态、模型调用、工具循环、SSE、讨论队列 |
| `client.js` | 浏览器半：侧边栏入口、群聊面板、设置、流式渲染 |
| `cordis.patch.yml` | 安装到 profile 的 Loader 补丁 |
| `locale/zh.json`、`locale/en.json` | 插件管理页的标题/描述 |
| `docs/DETAIL.md` | 更详细的中文说明 |
| `icon.svg` | 插件图标 |
| `CHANGELOG.md` | 版本变更记录 |
| `LICENSE` | MIT 许可证 |

### 开发

```powershell
node --check index.js
node --check client.js
```

无构建步骤：Host 是普通 ESM，Client 是 `window.__ModuleLoader__.load` 浏览器模块；React 由宿主提供。

---

## English

### Features

- **Members are models**: 1–6 bots, each with a name, emoji avatar, persona, and provider/model. Mix vendors freely.
- **Message queue**: while an Agent or normal bot is still running, keep typing and sending; queued messages are delivered in order after the current run finishes.
- **Copy / Fork**: every message has Copy and Fork. Fork copies the room history up to that message into a new room with the same members, clears later messages, and starts fresh Agent sessions.
- **Sequential discussion and nested logs**: in all mode, each Agent waits for the previous Agent's `turn/end` before starting. Each Agent's execution log is rendered under its own final message card.
- **Compact execution logs**: each bot message carries its own `⚙ Agent execution log · N` row that opens a dialog; logs are no longer merged into one global stack.
- **Message limit**: 200,000 characters per message with a live counter; bot/Agent prompts can read the full user message (400,000-character history budget).
- **Send images/files**: use 📎, paste an image from the clipboard, or drag files into the composer; images preview in the bubble and files open on click. Member prompts include absolute attachment paths, so Agent members can read them with DSH tools.
- **Plugin updates**: the header version button offers notify / auto-update / off; auto update downloads the GitHub release, verifies SHA256, installs it and asks for a restart.
- **Edit after stop**: clicking ✎ on a user message (while idle) removes that message and all later replies, then puts the text back in the composer.
- **Queued messages while running**: messages sent during a run can be edited, run now, or deleted; stopping keeps the queue.

- **File/image context menu**: open, open with another app, reveal in Explorer, copy absolute path; external links can be opened or copied.
- **File/image links**: Markdown links, `![image](path)` and relative paths in bot replies are clickable; images preview inline and files open with the OS default app.
- **Click-to-open notifications**: clicking a `DSH · 会话完成` toast opens that session; clicking a group toast opens the corresponding room.
- **Global completion/question notifications**: when any root DSH session finishes while DSH is unfocused, show a DSH-native toast and taskbar badge; notify when an Agent waits for `ask_user_question` input.
- **Compressed failed runs**: only failed Agent executions from the latest reply round are kept, collapsed into one expandable `⚠ Failed runs · N` row.
- **Room unread dot**: an unread room shows a green dot after its name in the room list; opening the room clears it.
- **Stop and timeout**: Stop keeps later messages in the outbox and waits for DSH cancellation confirmation. A normal bot request times out after 180 seconds.
- **Error details**: click a red tool/model error tag to inspect the failed command, exit code, and stderr output.
- **Streaming replies**: tokens arrive over SSE and render into the bubble while the model is still generating.
- **Workspace file tools**: list, read, write, and search files, all scoped to the group's workspace root.
- **Optional command execution**: bots may run PowerShell in the workspace when explicitly enabled; off by default.
- **Three reply modes**: lead bot, everyone, or mentions only. A mentioned member always gets priority.
- **Bot-to-bot @**: when a bot @mentions another member, that member continues the discussion, bounded by a reply cap (1–8, default 3).
- **Agent members**: mark a member as **Run as Agent**; it binds a real DSH session with the profile's tools, MCP, subagents, and commands. The session is archived after each turn, so it does not occupy the workspace sidebar.
- **In-room execution log**: the Agent's tool calls and results stream into an execution card in the room. Normal bots receive that log in their context and can review it immediately.
- **Stop**: interrupt the current discussion at any time.
- **Local persistence**: rooms, members, messages, and tool calls stay on this machine.
- **Settings panel**: edit name, mode, members, models, personas, workspace, tool switches, and the reply cap.

### Install

**From GitHub (recommended)**

1. Clone the repository:
   ```powershell
   git clone https://github.com/polchan/dsh-group-chat.git
   ```
2. Open the DSH Web GUI → **Plugins** → **Add plugin**, choose the cloned `dsh-group-chat/` directory, or paste the repository URL.
3. Confirm the `Group chat` bundle is enabled.
4. Refresh the page; a **Group chats** entry appears in the sidebar.

You can also download the zip from [Releases](https://github.com/polchan/dsh-group-chat/releases) and install the extracted directory.

> DSH links a local directory instead of copying it. Do not move or delete the cloned/extracted directory after installation. The package name `@local/dsh-group-chat` is a local bundle name, not an npm publication name.

### Usage

1. Open **Group chats** → **New group**.
2. Name the room, edit the default members (name, avatar, model, persona), and add up to six members.
3. Choose a reply mode. To use files or commands, expand **Tools & discussion**, enable the switches, and set the workspace with the **Choose folder** button (system or built-in directory picker).
4. Chat in the composer. Type `@` to mention a member; Enter sends, Shift+Enter inserts a newline.
5. Open the gear for settings; use **Stop** while generating.

### Reply modes

| Mode | Behavior |
|---|---|
| Lead bot | Only the bot marked as lead replies |
| Everyone | Every bot answers once |
| Mentions only | Only bots explicitly @mentioned reply |

A mentioned member always takes the message regardless of mode. A bot that @mentions another member triggers a follow-up turn, bounded by the reply cap.

### Tools and permissions

- **File tools**: `list_files`, `read_file`, `write_file`, `search_files`.
- **Command tool**: `run_command`, offered only when **Allow command execution** is on.
- **Workspace**: per room; empty uses the harness's most recent workspace.
- **Scope**: file tools reject absolute-path and `..` escapes. Command execution itself is not restricted to the workspace, so only enable it in a directory you trust.
- **Approvals**: the plugin does not prompt per file write or command. Only enable write and shell in a workspace where you are comfortable letting bots change files.

### Streaming and bot discussion

- The browser receives `turn-start`, `delta`, `tool`, and `turn-end` events over `/group-chat/events` (SSE).
- One user message runs a queue: the initial replies, then any follow-up turns triggered by bot @mentions.
- The reply cap includes the initial replies; an "everyone" first round is never truncated, while extra discussion is capped.
- Once the cap is reached, later @mentions no longer auto-continue, and the UI shows a notice.

### Agent members (hybrid)

Normal members use the plugin's lightweight model calls; a member marked **Run as Agent** uses a real DSH session.

1. Toggle **Run as Agent** in the member editor and save (the flag alone creates no session yet).
2. On that member's first turn, the plugin creates a real DSH session with the member's model and binds it; the session uses the configured workspace and is archived after the turn when idle.
3. The room sends the current context and task as its prompt. The session is unarchived before the turn and archived after it, so it does not stay in the workspace sidebar.
4. The Agent uses the real tools, MCP servers, subagents, and commands; its output streams token by token into the room's execution-log card.
5. The final reply, tool steps, and results flow back into the room. The same session is reused for later messages.
6. Each run creates an execution-log card with tool calls/results. Cards are grouped in an **Agent execution log** section below the message list. **Ask the room to review** fills the composer with a review request for the normal bots.

**Permissions**: Agent members inherit the current profile's permission preset (the desktop profile here uses `workspace-write` / ask). Automatic approval depends on the profile and the room's **Auto-approve** switch. Only enable Agent members in a workspace you trust.

**Limits**:

- Agent output streams token by token inside the execution-log card; the final reply is also posted as a room message, and tool tags summarize the tools used in the turn.
- Bot-to-bot `@` routing between Agent and normal members is not automatic yet.
- Deleting a member or room does not delete the created DSH sessions; they are usually archived and can be cleaned up from the archived list.
- Selecting a member model also updates DSH's default model setting (DSH `selectModel` behavior).

### Data and endpoints

- State file: `$DSH_HOME/group-chat/state.json` (default `~/.dsh/group-chat/state.json`).
- No API keys are stored; the plugin uses models and credentials already configured under **Settings → Models**.
- Endpoints: `POST /group-chat/api` for actions, `GET /group-chat/events` for SSE.
- Browser requests must be same-origin and pass the DSH connection authentication. Cross-site requests, `text/plain` simple requests, and unauthenticated requests are rejected. Every endpoint now requires DSH connection authentication, including local scripts.

### Limits

- Normal room bots are **model calls with this plugin's tools**, not full DSH agents. A member marked **Run as Agent** *is* a real DSH session with the profile's tools, MCP, subagents, and commands; its output streams into the room's execution log, and the session is archived while idle.
- The UI targets the Web GUI. A `file://` Electron load should not use these relative endpoints directly.
- Room history has no message cap; each request carries roughly the latest 80 messages / 400,000 characters of context.
- Streaming is browser-live; the durable message is written only when the turn finishes.
- No cross-device sync. Two instances sharing one `~/.dsh` overwrite each other's state file.
- Every reply consumes model tokens; "everyone" mode calls every relevant member.

### Troubleshooting

| Symptom | Cause / fix |
|---|---|
| No Group chats entry | Refresh; confirm the bundle is enabled in Plugins; confirm the linked directory still exists |
| No streaming | Final messages still work; open the authenticated DSH Web URL (not `file://`) and check that the browser allows SSE |
| All tool calls fail | Check that the room's workspace is an existing absolute path; files are limited to 1 MB read and 400 KB write |
| Command tool unavailable | **Allow command execution** is off, or file tools are off |
| Error bubble | Check the model route and credentials under **Settings → Models**; the reason is shown in the bubble |
| 401/403 | Open the authenticated DSH Web URL; do not call the API directly from scripts |

### Files

| File | Purpose |
|---|---|
| `index.js` | Host half: state, model calls, tool loop, SSE, discussion queue |
| `client.js` | Browser half: sidebar entry, room panel, settings, streaming render |
| `cordis.patch.yml` | Loader patch installed into the profile |
| `locale/zh.json`, `locale/en.json` | Plugin-manager title/description |
| `docs/DETAIL.md` | Longer Chinese notes |
| `icon.svg` | Plugin icon |
| `CHANGELOG.md` | Release history |
| `LICENSE` | MIT license |

### Development

```powershell
node --check index.js
node --check client.js
```

No build step: the Host half is plain ESM; the Client half is a `window.__ModuleLoader__.load` browser module with React supplied by the host.

## License

MIT © 2026 polchan. See [LICENSE](LICENSE).
