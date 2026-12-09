# Changelog

All notable changes to this project are documented here.

## v0.13.3

- Remove the 400-message per-room history cap; all messages are retained in `state.json`.
- Keep prompt history bounded separately at 400,000 characters.

## v0.13.2

- Persist the local send queue in localStorage so messages sent during a run survive a refresh.
- When the Host rejects a manual send because the room is still running, enqueue the message instead of dropping the optimistic bubble.

## v0.13.1

- Fix the route-test helper being scoped inside the panel while the sidebar slot injection referenced it, which broke the group-chat entry.

## v0.13.0

- Add a per-member “Test route” action in the group settings, backed by a minimal provider/model request.
- Show availability, latency, or a classified failure with a hint.
- Store Agent turn error details and classify model failures in error dialogs and execution logs.

## v0.12.10

- Add ssh quoting/EOF guidance to normal-bot system prompts and Agent prompts.
- Tell models to move complex remote commands into a script instead of retrying broken quotes.

## v0.12.9

- Expose each room's `running` and `agentPending` state from the Host.
- Keep the Agent-running line, live execution log and stop button visible after a client refresh.
- Treat server-side running state as busy for send/edit/queue decisions.

## v0.12.8

- Fix the “typing” line falling back to the room's first member when only an Agent was mentioned; it now shows a generic sending status until that Agent starts.

## v0.12.7

- Cancel bound Agent sessions with `session.cancel()` when stopping or when an Agent turn times out.
- Let stop close any running Agent execution log for the room.

## v0.12.6

- Clear a member's bound DSH session when a reload finds its Agent log stuck in `running`.
- Add a “Reset session” action in the member editor for manual recovery.

## v0.12.5

- Attach every completed Agent log to its corresponding bot message instead of one global stack.
- Each bot message shows one compact execution-log row; orphan logs attach to the member's last message.

## v0.12.4

- Collapse completed Agent execution logs into one compact row per message/stack.
- Open the full log list in a dialog; running logs remain expanded.

## v0.12.3

- Raise the per-message limit to 200,000 characters.
- Raise the per-message prompt slice to 200,000 and the history budget to 400,000 characters.

## v0.12.2

- Raise the user-message limit from 8,000 to 100,000 characters.
- Show a live character counter in the composer.
- Let bot and Agent prompts read the full user message; raise the history budget to 200,000 characters.

## v0.12.1

- Paste images/files from the clipboard directly into the composer.
- Drag and drop files onto the composer to upload them.

## v0.12.0

- Add composer attachment upload for images and files (50 MB each).
- Show attachments in user bubbles; images preview and files open locally.
- Persist attachments on user messages and include their absolute paths in normal-bot and Agent prompts.
- Queued and edited messages retain their attachments.

## v0.11.0

- Add GitHub release checks with configurable notify / auto-update / off modes.
- Auto update downloads the release zip, verifies the published SHA256 digest, extracts and copies it into the plugin directory.
- Show update status and pending-restart state in a header dialog.
- Add queued-message edit/run-now/delete and post-stop user-message editing.

## v0.10.0

- Add edit action on user messages: truncate that message and all later replies, then restore its text to the composer.
- Show queued messages as rows with edit, run-now and delete actions.
- Keep the queue when stopping; “run now” stops the current run and promotes that queued message.
- Add a Host `truncate` action guarded against a running room.

## v0.9.7

- Run Explorer selection through `Start-Process -ArgumentList '/select,"<path>"'` so paths with spaces select correctly.

## v0.9.6

- Fix the default-open action: PowerShell `Start-Process` uses `-FilePath`, not `-LiteralPath`.
- Open directories directly and select files in Explorer for “Show in Explorer”.

## v0.9.5

- Make context-menu labels explicit and force readable menu colors.
- Keep Chinese fallbacks for locale lookup failures.

## v0.9.4

- Add a right-click context menu for images and file links.
- Menu actions: open, open with another app, reveal in Explorer, copy absolute path.
- Open external links through a Host `open-url` action instead of relying on renderer popups.
- Add `open-url`, `open-with`, `reveal-path` and `resolve-path` Host actions.

## v0.9.3

- Open external links through the DSH right-sidebar browser tab when available, with `window.open` fallback.

## v0.9.2

- Clicking an inline image opens a full-screen lightbox.
- External Markdown links open through an explicit `window.open` handler instead of relying on native anchor navigation.
- Keep the OS-default open path for local files.

## v0.9.1

- Render Markdown links and images in group messages.
- Add an authenticated file-preview route for inline images and PDFs.
- Add an `open-path` action so links open local files with the OS default app.
- Resolve relative paths against the room workspace and ignore `#L…` line anchors when locating a file.

## v0.9.0

- Toast activation now records a click target and opens the finished DSH session.
- Group notification clicks open the corresponding group room.
- Keep the toast process alive long enough to receive Windows activation events.

## v0.8.6

- Show failures only through the header `⚠ 执行失败 · N` button and its detail dialog.
- Remove the in-transcript failure line.

## v0.8.5

- Add a header failure button with a detail dialog.

## v0.8.4

- Treat Agent logs containing `执行中断或失败` as failures even when their persisted status is `done`.
- Exclude those logs from the normal execution stack and keep them in the collapsible summary.

## v0.8.3

- Keep a compact latest-failure summary when no current-round failure can be matched, instead of hiding every failure.
- Still show all failures from the latest user round when they exist.

## v0.8.2

- Hide every failed Agent log from the regular execution stack, including unpaired historical failures.
- Only the latest round's failures remain in the collapsible summary row.

## v0.8.1

- Keep only failed Agent runs from the latest user round.
- Collapse all those failures into one expandable summary row instead of one card per failure.

## v0.8.0

- Add per-member reply rounds (1–5).
- All-member mode now runs rounds in A1 → B1 → A2 → B2 order; later rounds see earlier replies.
- Apply the same round order to normal bots and Agent members.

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
