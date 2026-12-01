# Changelog

## Unreleased

- Task files are now stored in one subfolder per status: `Tasks/Items/Open`, `In Progress`, `On Hold`, `Done`. They move automatically when the status changes; existing flat files are migrated on load. The Outbox stays flat.

## 1.0.0

First public release.

- Home, Planner (weekly and monthly) and Board views; every task is a Markdown file with frontmatter.
- Task dialog with the native Obsidian editor for notes, quick add (`#category !high @14:30`), right-click menu.
- Target date and optional target time; day lists sort by time first, then priority.
- Time tracking with play/pause per task; several timers can run at once.
- Multiple vaults: tasks for another vault are written straight to it on desktop, or parked in an outbox and delivered on the next sync.
