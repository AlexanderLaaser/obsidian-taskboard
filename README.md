# Taskboard

A task board for Obsidian with Home, weekly and monthly Planner, and a Kanban Board. Every task is a plain Markdown file in your vault, so your data stays yours.

## Features

- **Home:** your daily overview. It lists what is due today, sorted by time and priority, and adds quick add (`Write report #Work !high @14:30`), overdue tasks and suggestions from your backlog.
- **Planner:** weekly and monthly view, drag tasks onto days, backlog panel.
- **Board:** Open, In progress, On hold, Done; drag between columns.
- **Tasks:** priority, category, target date, optional target time (days sort by time, then priority), notes with the native Obsidian editor.
- **Reminders:** tasks with a target time notify you shortly before (default 15 minutes, configurable in the settings). Reminders only work while Obsidian is open; on mobile they appear as in-app notices.
- **Time tracking:** play/pause on tasks planned for today, several timers at once, stored as `timeSpent` (seconds) in the frontmatter.

## Views

**Home:** your daily overview: today's tasks (sorted by time, then priority), overdue items, backlog suggestions, quick add and a progress bar for what you finished today.

![Home](docs/images/home.png)

**Planner:** weekly or monthly, drag tasks onto days; the backlog panel holds undated tasks.

![Planner](docs/images/planner.png)

**Board:** Kanban columns by status; drag cards between them.

![Board](docs/images/board.png)

## Install

**With BRAT (recommended for now):** [BRAT](https://github.com/TfTHacker/obsidian42-brat) (Beta Reviewers Auto-update Tester) is a community plugin that installs plugins straight from a GitHub repository and keeps them updated. Install it from *Settings → Community plugins*, run *BRAT: Add a beta plugin* and enter `AlexanderLaaser/obsidian-taskboard`.

**Manually:**

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/AlexanderLaaser/obsidian-taskboard/releases/latest).
2. Put them into `<your vault>/.obsidian/plugins/taskboard/`.
3. Reload Obsidian and enable **Taskboard** under *Settings → Community plugins*.

Open it with the ribbon icon or the command **Taskboard: Open board**. Requires Obsidian 1.6.6 or newer; works on desktop and mobile.

## Where tasks live

Tasks are Markdown files in `Tasks/Items/<Status>/…`, one subfolder per status (`Open`, `In Progress`, `On Hold`, `Done`); a file moves when its status changes, and the frontmatter `status` is the source of truth. Parked tasks for other vaults sit in `Tasks/Outbox`. Files from earlier versions that lie directly in `Tasks/Items` are moved into their status folder on the next load. Under *Settings → Taskboard → Task location* you can choose the folder that contains `Tasks`; changing it moves the folder.

```markdown
---
id: t-20261129-a1b2
title: Write report
status: in-progress
priority: high
vault: work
targetDate: 2026-12-01
targetTime: "14:30"
timeSpent: 1800
---
Notes go here.
```

## Multiple vaults

Each task has a **Vault** field (for example `private` or `work`), so one board can plan across several vaults.

1. In *Settings → Taskboard*, set a **Vault name** for the current vault.
2. Under **Other vaults**, add the name and the folder path of each other vault (on desktop, with the folder button). The path is the folder that contains the `Tasks` folder. Paths are stored per device.

How a task reaches its vault:

| Situation | What happens |
| --- | --- |
| Task is for the open vault | Saved in its `Tasks/Items`. |
| Desktop, other vault configured | Written straight into that vault's `Tasks/Items`. |
| Mobile, or other vault not reachable | Saved in the open vault's `Tasks/Outbox` and shown as "awaiting delivery". |
| Later, on a desktop with the other vault configured | The outbox is delivered automatically; tasks in an outbox that are addressed to the open vault are imported. |

With Obsidian Sync (or any sync tool) the outbox travels along, so a task created on your phone for another vault arrives there the next time your desktop runs.

## Claude Code skill

The repo ships a [Claude Code](https://claude.com/claude-code) skill that creates tasks from chat, so Claude never has to hand-write the frontmatter. Install it by copying `.claude/skills/taskboard-create-tasks` to `~/.claude/skills/`, or just run Claude Code inside a clone of this repo. It needs Node 20 or newer. Claude asks once for the folder that contains your `Tasks` folder.

Example prompt: *"Add tasks: call the dentist tomorrow at 14:30 (high), renew passport, and send the invoice by Friday."*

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
