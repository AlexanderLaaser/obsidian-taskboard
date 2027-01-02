---
name: taskboard-create-tasks
description: Create tasks, todos or reminders in the user's Obsidian vault for the Taskboard plugin. Use when the user asks to add, create, note down or remind them of one or more tasks/todos ("add a task", "remind me to ...", "put these on my board") and the tasks should end up in Obsidian.
---

# Create Taskboard tasks

Taskboard stores one Markdown file per task. Never hand-write the YAML: always create tasks with the bundled helper `create-task.mjs` (in this skill's folder, Node >= 20, no dependencies). It writes the exact format the plugin expects, names the file after the task's id (`t-20261230-a1b2.md`; the title is in the frontmatter) and never overwrites existing files.

## Before the first task

The helper finds the tasks folder by itself, so do not guess or invent paths. Its `--location` can be any folder inside the vault (for example the vault folder or the current directory) or the folder that contains `Tasks`. From a vault folder it reads the plugin's "Task location" setting from `.obsidian/plugins/taskboard/data.json`.

1. If the current working directory is inside the vault, use it (it is the default when `--location` is omitted). If the environment variable `TASKBOARD_LOCATION` is set, that wins.
2. Otherwise ask the user **once** for the path of their vault folder (or of the folder that contains `Tasks`) and remember it for the session.
3. If the helper fails with "no Tasks folder", tell the user, ask for the path again and do not create folders yourself.

Never ask for the vault name. The helper detects it the way the plugin does ("Vault name" setting, otherwise the vault folder's name). Only pass `--vault` when the user explicitly wants the task in a different vault.

## Turn the request into fields

| Field | Flag | Rule |
| --- | --- | --- |
| Title | `--title` | Short, imperative, from the user's words. Required. |
| Status | `--status` | `open` (default), `in-progress`, `done`. |
| Priority | `--priority` | `medium` (default), `high`, `low`. Use high/low only when the user signals it ("urgent", "whenever"). |
| Project | `--project` (once) | The project or customer the user names, written as the user writes it. A note as a quoted wikilink: `--project "[[Project plan]]"`. A task has at most one; put further names into the notes. |
| Date | `--date YYYY-MM-DD` | Resolve "today", "tomorrow", "next Friday" with today's date (from the environment context). If ambiguous ("next week", "Friday" when unclear), ask. No date means a backlog task; do not invent one. |
| Time | `--time HH:MM` | 24h; only if the user gives a time. |
| Vault | `--vault` | Only when the task is for another vault: pass that vault's name. The helper parks the task in `Tasks/Outbox` and the plugin delivers it. Omit it otherwise. |
| Notes | `--notes "..."` or `--notes-file path` | Extra detail the user gave. Use a temp file for multi-line text. |

## Create

```
node <skill folder>/create-task.mjs --location "<task location>" --title "Call the dentist" --date 2026-12-02 --time 14:30 --priority high
```

The helper prints the created path. On a non-zero exit it prints the reason (invalid date, unknown status, missing Tasks folder); fix the input or ask the user, do not work around it.

- For a list of tasks, run the helper once per item in one go, without asking again for each.
- Do not edit, move or delete existing task files. Several tasks may have the same title: each gets its own id and file.
- Order is handled by the helper (new tasks are appended to the end of their status list).

## Report back

After creating, show one line per task, for example:

`Created: Call the dentist - high, 2026-12-02 14:30, Open`

Mention the vault when it went to the outbox ("will be delivered to <vault> on the next sync"). Do not paste file contents.
