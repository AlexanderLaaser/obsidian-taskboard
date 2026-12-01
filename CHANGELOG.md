# Changelog

## Unreleased

- Skill: finds the tasks folder from any path in the vault (using the plugin's Task location setting) and detects the vault name itself; tasks without a vault in their file are assigned to the open vault.
- Task files are now stored in one subfolder per status: `Tasks/Items/Open`, `In Progress`, `On Hold`, `Done`. They move automatically when the status changes; existing flat files are migrated on load. The Outbox stays flat.
- Reminders: tasks with a target time send a notification before they start (lead time configurable, default 15 minutes).
- Claude Code skill `taskboard-create-tasks` (with a dependency-free helper script) to create tasks from chat.
- Settings: optional features (priority, category, target time, time tracking, reminders) can be switched off; the vault is only shown when more than one vault is configured; coloured category tags; Home shows Today and Done today on the left, Overdue and Tomorrow on the right.

## 1.0.0

First public release.

- Home, Planner (weekly and monthly) and Board views; every task is a Markdown file with frontmatter.
- Task dialog with the native Obsidian editor for notes, quick add (`#category !high @14:30`), right-click menu.
- Target date and optional target time; day lists sort by time first, then priority.
- Time tracking with play/pause per task; several timers can run at once.
- Multiple vaults: tasks for another vault are written straight to it on desktop, or parked in an outbox and delivered on the next sync.
