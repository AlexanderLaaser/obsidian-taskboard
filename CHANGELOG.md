# Changelog

## Unreleased

- **Heads-up (format change):** **Project** replaces Related: a task has at most one, a plain name or a link to a note. It is stored as `project`. Existing files are not migrated: without that property, the first entry of `related` (or the older `category`) is shown as the project. Changing or removing the project writes `project` and leaves the old lines as they are. The setting that switched Related off now switches Project off.
- A project is shown as a `#` and its name in the accent colour instead of a purple pill. Long names are cut off; the tooltip has the full one.
- The status pill is gone: a circle in front of each card shows the status. A click ticks the task off, another reopens it; the right-click menu has every status. The circle in front of a task link works the same way.
- Writing notes in an open task sets it to In Progress.
- The time on a card is green while it is still to come and red once it has passed (not on done tasks). It reads `14:30 Uhr - Title`.
- Priority on the cards has a larger, clearer icon: a double arrow in the text colour, the same for every level.
- Quick add: `#Word`, `#"Two words"` and `#[[Note]]` set the project. Only the first one in a line counts, like with `!priority`.
- Project filter: a button next to the search limits Home, Planner and Board to one or more projects, with search, favourites and the number of tasks that are not done. New tasks get the project while exactly one is chosen.
- Claude Code skill: `--project` (once) replaces `--related`; update your copy if you installed it.
- **Heads-up:** the status On Hold is gone; the statuses are Open, In Progress and Done. Existing On Hold tasks become open on the next load, in all configured vaults: they keep their date and content, and their files move from `On Hold` to `Open`. The empty `On Hold` folder stays; you can delete it.
- Board: the columns are Backlog, Open, In Progress and Done. Backlog holds the open tasks without a due date, Open those with one. Dropping a task on Backlog clears its date; dropping or creating one in Open plans it for today unless it has a date.
- Claude Code skill: `on-hold` is no longer a status; update your copy if you installed it.
- Due date with an optional end date: a task can go over several days, with a time for start and end. The task dialog shows the range as text; the date picker has the switches **End date** and **Include time**, and is a sheet at the bottom of the screen on phones. New optional properties `targetEndDate` and `targetEndTime`, only written when set.
- Planner and Home list such a task on every day from start to end, and it is overdue only after its end. Dragging it between planner days moves the whole range; the menu, Home and the backlog make the chosen day its start. Task links and search show the range; reminders fire for the start only.
- Planner: cards have a handle on the left edge of their first day and on the right edge of their last one (top and bottom where the days are stacked). Drag it over other days to change the start or end; the days show the new range while dragging, it is saved on release, and Escape cancels. Times stay as they are, and back on one day the end date is removed unless an end time after the start time needs it.
- Planner: the weekly view shows its days like the monthly view, with a row of weekday names above the columns and only the day number in each cell. On phones and in narrow panes, where the days are stacked, both views show weekday and day number in each day ("Mon 28").
- Home, Planner and Board: cards show their status as a stripe on the left edge, in the colour of the status pill, instead of a coloured background. Overdue cards stay red all over, without a stripe, and now also keep their red on hover in every theme.
- iPhone: while the board is open, the **+** in Obsidian's bottom bar creates a task, so the board's own + is hidden there. In other tabs it works as usual.
- Phones: round icon buttons instead of ovals, and a shorter head in the Planner (Weekends and Backlog are icons).
- All commands have an icon, for example for Obsidian's bottom bar on phones.

## 1.3.1

- Home, Planner and Board: cards have a light background in the colour of their status (In Progress orange, On Hold blue, Done green); open cards stay grey, overdue ones red.
- The status colours of pills and column heads are stronger, and In Progress is a terracotta orange, the same in every theme.
- Related pills have a stronger fill, so they stand out on the coloured cards.

## 1.3.0

- **Target date** and **target time** are now called **Due date** and **Due time**. The properties in the files stay `targetDate` and `targetTime`.
- **Heads-up (format change):** task files are marked with `type: task` (first property) instead of the tag `task`. Existing files are updated automatically on the next load, in all configured vaults; other tags and properties stay. Files whose `type` is something else are not tasks and are left alone. If you find tasks by the tag (searches, Dataview, own tooling), switch to `type`.
- Claude Code skill: writes `type: task` instead of the tag; update your copy if you installed it.
- Tasks are identified by their id everywhere, and equal titles are fine: new task files are named after the id (`t-20261230-a1b2.md`) instead of the title, so there are no more `-2` / `-3` files, and changing a title no longer renames the file. Existing files keep their names.
- The current task title is shown on task links (reading view and Live Preview, whatever the link text says), in Obsidian's file explorer, and in the tab and headings of an opened task file. Display only; rename fields still show the file name.
- Task files carry their title in the standard `aliases` property, so the quick switcher and `[[` find them by title. Your own aliases stay (a list with comments or in an unusual YAML notation is left untouched); existing files get theirs with their next save.
- Claude Code skill: same file names, ids and aliases as the plugin.
- Task links in notes: the round icon in front shows the status in its colour and replaces the status label behind the link; a click offers all statuses. Related has the same font size as the text and the pill shape of the task dialog; the date shows the calendar icon of the Due date property instead of an emoji.
- "In Progress" is a stronger orange on Home, Planner, Board and in the task dialog.
- Planner: **Weekends** and **Backlog** look like the side panel button on Home: grey, with icon and text in the accent colour while on.
- Board: cards and column heads have no status icon, and cards no longer show the vault; drag a card or use the right-click menu to change its status.
- Board: the column heads are filled with the colour of their status.
- Home: the side panel (Overdue, Tomorrow, backlog) is hidden at first, and its button has a fixed place next to the search button. The section "Also in progress" is gone; the Board shows these tasks.
- **Related** replaces Category: a list of customers, projects, notes (wikilinks, clickable) and tags per task, with suggestions, chips and a multi-select context menu. Quick add takes `#Word`, `#"Two words"` and `#[[Note]]`, several per line. Existing task files are not migrated: `category` is shown as Related and only replaced when you change it. The Category feature setting now controls Related.
- Related in the task dialog works like a list property: Obsidian's suggestion list, plain text or note links; links are underlined and clickable, there and on the board.
- Claude Code skill: `--related` (repeatable) replaces `--category`; values are no longer capitalised.
- Deleting a task moves its file to `Tasks/Items/Deleted` (in the vault it came from) instead of the trash; links to it keep working in the open vault.
- Task dialog: the delete button is a trash icon.
- Command **Restore deleted task**: puts a deleted task back where it was.
- Command **New task**: opens the dialog for a new task from any view; assign a hotkey under *Settings → Hotkeys*.
- Command **Search tasks** and a search button next to the plus button: a picker that searches only tasks (title, Related and notes; all statuses and configured vaults) and opens the chosen one. Assign a hotkey under *Settings → Hotkeys*.
- Plus button (tooltip **New task**) next to the Home / Planner / Board tabs, on all three views (Home presets today).
- The `Outbox` folder is only created once another vault is configured in the settings. An existing one stays, with its tasks.
- Home: removed the greeting, the date and the quick-add row with its shortcut hint.
- Task dialog: opening a task that is not done shows a `## YYYY-MM-DD` heading for today at the end of the notes, with the cursor below it; it is saved only once you edit the notes.
- Task dialog: due date and due time share one field; task links show both in one chip (📅 24.12.2026 14:30).
- Task dialog: a click on the due date or time opens one popup with a month calendar and the time (24 h; minutes in steps of ten plus the quarters) instead of the browser's two pickers. Typing into the field still works, also for times like 14:37; Space or Alt+↓ moves into the popup, Escape closes it.
- Quick add: a time right behind the date sets the due time (`@24.12. 14:30`, `@tomorrow 9:00`). `%time` keeps working.
- Home and Board: the time in front of a task title is as large as the title.
- Calmer look on Home, Planner, Board and in the task dialog: colours follow the Obsidian theme, cards are grey and stand out from the page (lighter than it in dark mode, darker in light mode), without a border or coloured strip. Open tasks are grey instead of red; status and priority have their own icon per level.
- One way to change the status everywhere: click it and choose. Home, the Planner (week and month) and the backlog panel have the status pill, task links the status icon. The Board has neither, its columns show the status.
- Planner: the cards no longer show the vault, and those in the backlog panel no Related.
- Overdue tasks (planned for an earlier day and not done) have a red background on Home, Planner and Board.

## 1.2.1

- Finished `[] Title` lines in notes become tasks without pressing Enter (e.g. text written by a voice or sync tool): a listener converts them shortly after the note changes, when the cursor leaves the line or when you switch to another note; the line with the cursor is left alone while you type. Setting **Convert task lines automatically** (on by default). Enter keeps working as before.

## 1.2.0

### Added
- Task links in notes: `[] Title` (or `-[] Title`) + Enter creates a task and turns the line into a link to it (not inside code blocks); the command **Create task from selection** does the same for the selection or the current line (a `- [ ] text` checkbox is replaced). The task keeps a `source` link to its note.
- Task links show a round check in front (click = done / reopen, done is struck through; a list item that starts with the link hides its bullet) and behind it the status label (click = next status) plus chips: 📅 date (24.12.2026), ⏰ time, ⏫ / 🔼 / 🔽 priority and the category as on the board. A click on the link opens the task in Taskboard; Ctrl/Cmd+click opens the file. Works in reading view and Live Preview.
- Quick add in notes: `@date` (ISO, German `24.12.`, US `12/24`, today/tomorrow), `%time` (`%14:30`, `%9`), `!high|medium|low` (or `!h|m|l`) and `#category` set the task's fields; missing, unknown or switched-off tokens stay in the title.
- Settings: the name of the `Tasks` folder is configurable (an existing folder is renamed); the Claude skill follows it. Each other vault can have its own folder name (per device).
- "Open source note" in the task menu.

### Changed
- Renaming a task renames its file too (links follow), and links in notes that showed the old title show the new one.
- Task links and quick add respect the feature settings (priority, category, target time).
- Planner: the weekends toggle is remembered while switching views.

## 1.1.0

**Heads-up (storage change):** task files now live in one subfolder per status. Existing flat files in `Tasks/Items` are migrated automatically on first load; if you read or write task files with your own tooling, update the paths.

### Added
- Task files are stored in `Tasks/Items/Open`, `In Progress`, `On Hold` and `Done` and move when the status changes. The Outbox stays flat.
- Reminders: a native system notification (macOS, Windows) before a task's target time; lead time configurable (default 15 minutes), once per task, only for tasks of the vault that is open. Works while Obsidian is running; on mobile as an in-app notice.
- Claude Code skill `taskboard-create-tasks` (with a dependency-free helper script) creates tasks from chat. It finds the tasks folder via the plugin's Task location setting, detects the vault name itself and capitalises categories.
- Settings: switch optional features (priority, category, target time, time tracking, reminders) on or off.
- Home: "New task" button; "Show all" for overdue tasks (the 3 most recent are shown by default); side panel toggle, Today uses the full width when the side panel has nothing planned.
- Planner: "Weekends" toggle, on by default.

### Changed
- Home layout: Today and Done today on the left; Overdue, Tomorrow, Also in progress and backlog on the right (titles and meta only).
- Home: overdue and tomorrow tasks are dragged onto Today instead of using a Today button; the "mark as done" checkbox is gone (use the status), the timer takes its place; long descriptions in Today are collapsed with Show more / Show less (full height, no scrollbar).
- The vault is only shown when more than one vault is configured.
- Category tags use one uniform colour, independent of the status.
- Slightly smaller task titles on cards and in Home.
- Tasks without a vault in their file are assigned to the open vault.

### Fixed
- Reminders no longer fire twice (concurrent checks, and two vaults that both load the same task).

## 1.0.0

First public release.

- Home, Planner (weekly and monthly) and Board views; every task is a Markdown file with frontmatter.
- Task dialog with the native Obsidian editor for notes, quick add (`#category !high @14:30`), right-click menu.
- Target date and optional target time; day lists sort by time first, then priority.
- Time tracking with play/pause per task; several timers can run at once.
- Multiple vaults: tasks for another vault are written straight to it on desktop, or parked in an outbox and delivered on the next sync.
