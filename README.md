# Taskboard

A task board for Obsidian with Home, weekly and monthly Planner, and a Kanban Board. Every task is a plain Markdown file in your vault, so your data stays yours.

## Features

- **Home:** your daily overview. Today and Done today on the left; Overdue, Tomorrow and backlog suggestions on the right. The plus button (tooltip **New task**) next to the tabs works on all views (on Home it presets today; on the iPhone, Obsidian's own **+** takes its place). Drag overdue and tomorrow tasks onto Today (or use **Move all to today**); long descriptions collapse with *Show more*. The side panel on the right is hidden at first; the panel button next to the search button shows and hides it.
- **Planner:** weekly and monthly view, drag tasks onto days (a task over several days appears on each of them and moves as a whole), drag the edge of a card over other days to change its start or end, tick a task off with the circle on the card, backlog panel, weekends can be hidden.
- **Board:** Backlog, Open, In Progress, Done; drag between columns. Backlog holds the open tasks without a due date, Open those with one: a task dropped on Open without a date is planned for today, one dropped on Backlog loses its date.
- **Status at a glance:** cards are grey with a stripe on the left edge in the colour of their status (Open grey, In Progress orange, Done green), and the circle in front of the title shows it too: a click ticks the task off, another reopens it. Writing notes in an open task starts it (In Progress); every status is also in the right-click menu. Tasks whose due date (or end date) has passed and that are not done are red all over, without a stripe.
- **Tasks:** priority, project (a name or a linked note), due date with an optional end date for tasks over several days, optional times for both (all in one date picker, a sheet at the bottom of the screen on phones; days sort by time, then priority), notes with the native Obsidian editor.
- **Project filter:** the filter button limits Home, Planner and Board to one or more [projects](#project), with favourites on top.
- **Search:** the magnifier button next to the tabs, or the command **Taskboard: Search tasks** from any view (assign a hotkey under *Settings → Hotkeys*), searches only your tasks: title, project and notes, in all statuses and configured vaults. Several words must all match; title matches come first. Enter or a click opens the task.
- **Reminders:** tasks with a due time send a system notification shortly before (default 15 minutes), for tasks over several days only before the start. Only for tasks of the open vault and only while Obsidian is running; on mobile they appear as in-app notices.
- **Tasks from notes:** the command **Taskboard: Create task from selection** (assign a hotkey under *Settings → Hotkeys*), or type `-[] Call Anna` and press Enter (a checkbox without the space is not Markdown, so no existing checklist is touched) turns the selected text, or the current line, into a task and replaces it with a link to the task file. In front of the link sits a round icon in the colour of the status, live in reading view and Live Preview; a click on it ticks the task off or reopens it, a right-click offers all statuses (Open, In Progress, Done), and done tasks are struck through. Clicking the link opens the task in Taskboard; Ctrl/Cmd+click opens the task file as a note instead. The task remembers its source note (`source:` in the frontmatter; *Open source note* in the right-click menu).
- **Restore:** deleted tasks go to a `Deleted` folder; the command **Taskboard: Restore deleted task** brings them back.
- **Fits your theme:** colours follow the active Obsidian theme, dark and light (only the orange of In Progress is fixed).
- **Time tracking:** play/pause on tasks planned for today (or running over today), several timers at once (starting one sets the task to In progress), stored as `timeSpent` (seconds) in the frontmatter.

## Views

Taskboard opens as one tab with three views of the same tasks. Click a task to edit it; the search button finds tasks by title, project and notes. You can also create and follow tasks right in your notes, and use the board [on the iPhone](#on-the-iphone).

**Home:** what matters today. Today's tasks are sorted by time, then priority, with a progress bar for what you finished; the side panel (here switched on) shows overdue and tomorrow's tasks and backlog suggestions.

![Home with the side panel](docs/images/home.png)

**Planner:** your week or month. Drag tasks onto days; the backlog panel at the bottom holds undated tasks.

![Planner, weekly view with the backlog panel](docs/images/planner.png)

**Board:** Kanban columns by status, with the undated open tasks in Backlog; drag cards between them, or change the status in the right-click menu.

![Board](docs/images/board.png)

**Tasks in notes:** a link to a task shows its status, due date, priority and project. Click the round icon to tick the task off (right-click for every status), or the link to open the task.

![Task links in a note](docs/images/note-links.png)

## Install

**With BRAT (recommended for now):** [BRAT](https://github.com/TfTHacker/obsidian42-brat) (Beta Reviewers Auto-update Tester) is a community plugin that installs plugins straight from a GitHub repository and keeps them updated. Install it from *Settings → Community plugins*, run *BRAT: Add a beta plugin* and enter `AlexanderLaaser/obsidian-taskboard`.

**Manually:**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/AlexanderLaaser/obsidian-taskboard/releases/latest).
2. Put them into `<your vault>/.obsidian/plugins/taskboard/`.
3. Reload Obsidian and enable **Taskboard** under *Settings → Community plugins*.

Open it with the ribbon icon or the command **Taskboard: Open board**. The command **Taskboard: New task** opens the dialog for a new task from any view (assign a hotkey under *Settings → Hotkeys*). Requires Obsidian 1.6.6 or newer; works on desktop and mobile (see [On the iPhone](#on-the-iphone)).

## On the iPhone

Taskboard runs in the Obsidian app for iOS, with the same Home, Planner and Board. Your tasks arrive with whatever syncs your vault; for the plugin itself, the sync has to include community plugins, or install it on the phone with BRAT.

<img src="docs/images/iphone.png" alt="Planner on the iPhone" width="300">

- **Open the board:** current Obsidian versions show no ribbon icons on the iPhone. Add **Taskboard: Open board** to the bottom bar under *Settings → Interface → Navigation*, or run it from the command palette.
- **Create a task:** while the board is open, tap the **+** in Obsidian's bottom bar (on Home it presets today). The board's own plus button is hidden there. In other tabs the **+** works as usual.
- **Layout:** the days of the Planner are stacked, and Weekends and Backlog are icon buttons.
- **Limits:** reminders appear as in-app notices only while Obsidian is open, and tasks for other vaults wait in the outbox until your desktop delivers them (see [Multiple vaults](#multiple-vaults)). Dragging by touch is untested, for whole cards and for the handles that change start and end (on the top and bottom edge of a card); change the day in the task dialog and the status with the circle or in the dialog.

Obsidian has no official interface for its **+** button. If an update removes what Taskboard relies on, the board shows its own plus button again. On Android the board always keeps its own.

## Where tasks live

Tasks are Markdown files in `Tasks/Items/<Status>/…`, one subfolder per status (`Open`, `In Progress`, `Done`); a file moves when its status changes, and the frontmatter `status` is the source of truth. Parked tasks for other vaults sit in `Tasks/Outbox`; the plugin creates that folder only once another vault is configured, and never deletes it. Files from earlier versions that lie directly in `Tasks/Items` are moved into their status folder on the next load; tasks with the former status On Hold become open, keep their date and move to `Open`. Under *Settings → Taskboard → Task location* you can choose the folder that contains `Tasks`; changing it moves the folder.

A task is identified by its `id`, and its file is named after it (`t-20261129-a1b2.md`), so any number of tasks can have the same title and changing a title never renames a file. The title lives in the frontmatter, and you see it everywhere: on links in notes (reading view and Live Preview, whatever the link text says; put the cursor on the link to edit the Markdown), in Obsidian's file explorer, and in the tab and headings of an opened task file. It is also kept in the standard `aliases` property, so the quick switcher and `[[` find tasks by title; aliases you add yourself stay (a list with comments or in an unusual YAML notation is left exactly as it is, without the title). Files from earlier versions keep their names (`Write report-2.md`), show their title in the same places and get the alias the next time they are saved.

Deleting a task moves its file, unchanged, to `Tasks/Items/Deleted` of the vault it lives in (tasks deleted from the Outbox go to `Tasks/Items/Deleted/Outbox`). Deleted tasks are not shown on the board. The command **Taskboard: Restore deleted task** moves one back to where it was deleted from. Links in the open vault keep pointing to the file. Nothing is removed automatically; delete files in that folder to get rid of them.

`Tasks/Items/In Progress/t-20261129-a1b2.md`:

```markdown
---
type: task
id: t-20261129-a1b2
title: Write report
status: in-progress
priority: high
vault: work
project: "[[Project plan]]"
targetDate: 2026-12-01
targetTime: "14:30"
targetEndDate: 2026-12-03
targetEndTime: "16:00"
timeSpent: 1800
aliases:
  - "Write report"
---
Notes go here.
```

`targetDate` and `targetTime` are the start, `targetEndDate` and `targetEndTime` the optional end; times and end are only written when set. An end that is invalid or before the start is ignored but stays in the file until you edit the due date.

`type: task` marks a file as a task. A file in these folders whose `type` is anything else is not a task: it is not shown and never changed. Files from earlier versions, which had the tag `task` instead, are updated on the next load: `type: task` becomes the first property and the `task` tag is removed, everything else stays as it is. A file with an `id` but no `type` still counts as a task and is updated the same way.

## Multiple vaults

Each task has a **Vault** field (for example `private` or `work`), so one board can plan across several vaults.

1. In *Settings → Taskboard*, set a **Vault name** for the current vault.
2. Under **Other vaults**, add the name and the folder path of each other vault (on desktop, with the folder button). The path is the folder that contains its tasks folder; if that folder is not named like yours, enter its name in the second field (empty = same name as here). Paths and names are stored per device.

How a task reaches its vault:

| Situation | What happens |
| --- | --- |
| Task is for the open vault | Saved in its `Tasks/Items`. |
| Desktop, other vault configured | Written straight into that vault's `Tasks/Items`. |
| Mobile, or other vault not reachable | Saved in the open vault's `Tasks/Outbox` and shown as "awaiting delivery". |
| Later, on a desktop with the other vault configured | The outbox is delivered automatically; tasks in an outbox that are addressed to the open vault are imported. |

With Obsidian Sync (or any sync tool) the outbox travels along, so a task created on your phone for another vault arrives there the next time your desktop runs.

## Claude Code skill

The repo ships a [Claude Code](https://claude.com/claude-code) skill that creates tasks from chat, so Claude never has to hand-write the frontmatter. Install it by copying `.claude/skills/taskboard-create-tasks` to `~/.claude/skills/`, or just run Claude Code inside a clone of this repo. It needs Node 20 or newer. It finds your tasks folder through the plugin's *Task location* setting (Claude asks only if it cannot) and detects the vault name itself.

Example prompt: *"Add tasks: call the dentist tomorrow at 14:30 (high), renew passport, and send the invoice by Friday."*

## Project

A task has at most one **Project**: a plain name or a link to a note, which does not have to exist yet. It is stored in the frontmatter; wikilinks are quoted:

```yaml
project: "[[Project plan]]"
```

In the task dialog, type and press Enter to set a plain name, or pick a note from the suggestions to set a link. Choosing another project replaces the current one, there and in the right-click menu. Tasks show their project as `# Name`; a linked note opens on click, in the dialog and in all views.

Earlier versions had a list called `related`, and before that `category`. Existing files are not migrated: without a `project` property, the first entry of `related` (or the `category`) counts as the project. When you change or remove the project, `project` is written and the old lines stay as they are. Once `project` is in the file, even empty, it alone counts.

**Filter:** the filter button next to the search button limits Home, Planner and Board to the tasks of one or more projects. The list shows the projects your tasks use, with the number of tasks that are not done; star your favourites to keep them on top. `Client`, `[[Client]]` and `[[Client|Alias]]` count as the same project. While exactly one project is chosen, new tasks get it. The filter is not saved, and the search always covers all tasks.

## Quick add

In `[] Title` (or `-[] Title`) + Enter (and in *Create task from selection*) you can add fields to the line: `@date` (e.g. `@2026-12-24`, `@24.12.`, `@12/24/2026`, `@tomorrow`), optionally with a time right behind it (`@tomorrow 14:30`), `%time` for a time on its own (e.g. `%14:30`, `%9`), `!high` / `!medium` / `!low` (or `!h`, `!m`, `!l`) and `#Word`, `#"Two words"` or `#[[Note name]]` for the project (the first one counts). Example: `[] Write offer @24.12. 14:00 !high #Client`. Missing or unrecognised tokens are ignored.

Without Enter: finished `[] …` lines are converted automatically shortly after the note changes, for example when a voice or sync tool writes them. The line with the cursor is left alone while you type. Switch this off under *Settings → Convert task lines automatically*.

## Settings

*Settings → Taskboard*:

| Setting | What it does |
| --- | --- |
| Task location | Folder that contains the `Tasks` folder; changing it moves the folder. |
| Convert task lines automatically | Turn finished `[] Title` lines into tasks without Enter (default on). |
| Tasks folder name | Name of the folder that holds `Items` and, once another vault is configured, `Outbox` (default `Tasks`); changing it renames an existing folder. Other vaults can use their own name (see [Multiple vaults](#multiple-vaults)). |
| Vault name | How this vault appears in a task's Vault field (empty = Obsidian vault name). |
| Other vaults | Names and folder paths of the vaults you also plan for (see [Multiple vaults](#multiple-vaults)). |
| Features | Switch **priority**, **project**, **due time**, **time tracking** and **reminders** on or off. Switched-off parts disappear from the views, dialog, menus and quick add; existing data stays in the files. |
| Reminder lead time | Minutes before the due time (0–120, default 15); *Send test notification* checks that the system shows it. Shown when reminders and due time are on. |

The vault is only shown once more than one vault is configured, and never on the cards of the Board and Planner.

## Privacy and security

No network access, no telemetry. The plugin only reads and writes the `Tasks` folders of your vault and of the other vaults you configure. Details in [SECURITY.md](SECURITY.md).

## Development

```bash
npm ci
npm test
npm run build          # production build -> main.js
OBSIDIAN_VAULT=/path/to/vault npm run dev   # watch mode, copies into the vault's plugins folder
```

Releases: `npm version <x.y.z>` updates `manifest.json` and `versions.json`; push the commit and the tag `<x.y.z>` and the release workflow publishes the assets.

## Contributing

Issues and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[MIT](LICENSE)
