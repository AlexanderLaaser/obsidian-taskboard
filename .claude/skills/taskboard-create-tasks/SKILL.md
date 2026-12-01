---
name: taskboard-create-tasks
description: Create tasks, todos or reminders in the user's Obsidian vault for the Taskboard plugin. Use when the user asks to add, create, note down or remind them of one or more tasks/todos ("add a task", "remind me to ...", "put these on my board") and the tasks should end up in Obsidian.
---

# Create Taskboard tasks

Taskboard stores one Markdown file per task. Never hand-write the YAML: always create tasks with the bundled helper `create-task.mjs` (in this skill's folder, Node >= 20, no dependencies). It writes the exact format the plugin expects, picks a unique file name and never overwrites existing files.

## Before the first task

Ask the user once for the **Task location**: the absolute path of the folder that contains the `Tasks` folder. It is the plugin setting "Task location" (inside the vault; the vault root itself if that setting is empty, a subfolder such as `<vault>/raw/<name>` otherwise). Remember it for the session. If the environment variable `TASKBOARD_LOCATION` is set, use it without asking.

- The helper checks that `<location>/Tasks` exists. If it fails with "no Tasks folder", tell the user and ask for the location again; never create the folder yourself and never guess another path.
- Never ask for the vault name. The helper detects it the way the plugin does ("Vault name" setting, otherwise the vault folder's name). Only pass `--vault` when the user explicitly wants the task in a different vault.

## Turn the request into fields

| Field | Flag | Rule |
| --- | --- | --- |
| Title | `--title` | Short, imperative, from the user's words. Required. |
| Status | `--status` | `open` (default), `in-progress`, `on-hold`, `done`. |
| Priority | `--priority` | `medium` (default), `high`, `low`. Use high/low only when the user signals it ("urgent", "whenever"). |
| Category | `--category` | Only if the user names one. |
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
- Do not edit, move or delete existing task files. If a title already exists, the helper adds a `-2` suffix itself.
- Order is handled by the helper (new tasks are appended to the end of their status list).

## Report back

After creating, show one line per task, for example:

`Created: Call the dentist - high, 2026-12-02 14:30, Open`

Mention the vault when it went to the outbox ("will be delivered to <vault> on the next sync"). Do not paste file contents.
