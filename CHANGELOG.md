# Changelog

All notable changes to this project are documented here.

## v0.7.4

- Add per-room unread dots in the group chat room list.
- Persist the unread flag on the Host and clear it when a room is opened.
- Revert the unreliable stateful sidebar-icon badge; the DSH sidebar icon slot cannot host hooks/state.

## v0.7.3

- Add a green unread dot to the Group chats sidebar icon after a room turn finishes.
- Clear the dot when the panel opens or the icon is clicked.

## v0.7.2

- Notify for any root DSH session turn end, not only group-chat turns.
- Notify when an Agent asks a `user-questions` question and waits for the user's choice.
- Notifications use DSH's Windows toast identity and taskbar badge; background-only notifications avoid interrupting a focused DSH window.

## v0.7.1

- Add a Windows tray/balloon notification fallback in the Host (`NotifyIcon`), because the DSH renderer may deny the Web Notification permission.
- Keep the browser notification as a secondary fallback.

## v0.7.0

- Show a Windows/Electron desktop notification when all bots in a room turn have finished.
- The notification includes the room name and the last reply preview; clicking it focuses the room.
- Request notification permission on the first send.

## v0.6.9

- Wait for each Agent's `agent-end` (`turn/end`) before starting the next Agent, so Agent runs are truly sequential instead of merely queueing prompts together.
- Render each Agent execution log under the corresponding final message card; only unpaired running/interrupted logs remain in the fallback log area.
- Deduplicate corrupted room members with repeated ids/names on load.

## v0.6.8

- Run Agent members sequentially in all-member mode instead of starting every Agent at once.
- Refresh the room after each Agent reply before building the next Agent's prompt, so later Agents can read earlier replies.

## v0.6.7

- Preserve the real failure reason when a bot produced partial text before failing; the model-error dialog now shows that reason instead of only the partial reply.
- Keep `errorDetail` across persistence and SSE turn-end updates.

## v0.6.6

- Add a 180-second timeout to each normal-bot model round so a stuck provider cannot block the whole room forever.
- Stop now clears the local send queue and Agent pending state, and marks pending Agent logs as interrupted.
- Stop also resets the composer state so a follow-up message can be sent immediately.

## v0.6.5

- Add Copy and Fork controls under every room message (including system messages and Agent execution logs).
- Fork creates a new room up to the selected message, keeps the member configuration, clears later messages, and resets Agent sessions so the branch is independent.

## v0.6.4

- Add an error-details panel below the composer for recent tool and model failures.
- Store the failed command, exit code, and output tail for `run_command` failures, and show them in the panel.

## v0.6.3

- Allow composing and sending while a room is busy; messages are queued and delivered after the current Agent or bot run.
- Raise the normal-bot tool-round budget to 32 so long file-reading/batch work is not cut off at six rounds.
- Show a queue indicator above the composer.

## v0.6.2

- Replace the free-text workspace field with a DSH directory-picker interaction: choose a folder, see the selected absolute path, and clear it.
- The directory input is read-only; the picker uses the harness's native or browse backend.

## v0.6.1

- Collapse/expand execution-log cards; expanded content scrolls inside a fixed-height area.
- Better reading experience for long Agent runs without affecting the room transcript.

## v0.6.0

- Stream Agent output token by token into the room's execution-log card.
- Create Agent sessions without workspace attachment and archive them after each turn, so they no longer occupy the workspace sidebar.
- Require DSH connection authentication for every API request, including local scripts; unauthenticated requests return 401.

## v0.5.1

- Render Agent execution logs in a dedicated **Agent execution log** section below the room messages, independent of the normal message renderer.
- Keep tool calls and results together in one card per Agent turn.
- Add **Ask the room to review** to prefill a review request for the normal bots.
- Migrate historical execution logs so they remain visible after upgrades.

## v0.5.0

- Add in-room Agent execution logs: tool calls and results stream into the room.
- Normal bots receive the execution log in their room context.
- Auto-unarchive Agent sessions before a turn; mark blocked or failed turns as errors.
- Add a review action on execution cards.

## v0.4.0

- Add hybrid Agent members: mark a member as **Run as Agent** to bind a real DSH session.
- Agent members use the profile's tools, MCP servers, subagents, and command execution.
- Agent sessions appear in the workspace sidebar and are reused across turns.
- Auto-approval uses the profile's default permission preset; use only in trusted workspaces.

## v0.3.0

- Add a one-shot **Run plan** handoff to a real DSH Agent session.
- Add execution-plan prompting and Agent session creation.

## v0.2.0

- Add workspace file tools: list, read, write, search.
- Add optional command execution with a per-room switch.
- Add SSE token streaming.
- Add bot-to-bot `@` follow-up discussions with a reply cap.

## v0.1.0

- Initial multi-model group chat plugin.
- Rooms, members, personas, per-member models, lead/everyone/mention reply modes.
- Local persistence, settings, clear, delete, and stop.
