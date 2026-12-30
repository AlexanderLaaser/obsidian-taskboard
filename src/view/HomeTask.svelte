<script lang="ts">
  import { Component, MarkdownRenderer, type App } from "obsidian";
  import { getContext, untrack } from "svelte";
  import { createCheck, createRelatedChip } from "../linkParts";
  import { toKey } from "../model/dates";
  import { isOverdue } from "../model/home";
  import { PRIORITY_LABEL, STATUSES, STATUS_LABEL, type Status, type Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { icon, PRIORITY_ICON, STATUS_ICON } from "./icons";
  import Timer from "./Timer.svelte";
  import { mountNotesEditor, type NotesEditor } from "./notesEditor";
  import { showTaskMenu } from "./taskMenu";

  let {
    task,
    store,
    onopen,
    pending = false,
    action,
    postpone,
    notes = true,
  }: {
    task: Task;
    store: TaskStore;
    onopen: (id: string) => void;
    pending?: boolean;
    /** Main shortcut for this task, e.g. "Today" for overdue tasks. */
    action?: { label: string; run: () => void };
    /** Moves the task to tomorrow. */
    postpone?: () => void;
    /** Show the description. Off in the narrow side column, which lists only title and meta data. */
    notes?: boolean;
  } = $props();

  const features = $derived(store.features);
  // Time can only be tracked on tasks planned for today that are not done; a running timer can always be stopped.
  const canTrack = $derived((task.targetDate === toKey(new Date()) && task.status !== "done") || task.timerStart !== "");
  const showVault = $derived(store.showVault());

  const app = getContext<App>("app");
  const related = (el: HTMLElement, entry: string) => void el.replaceChildren(createRelatedChip(app, store, task, entry));

  let editing = $state(false);
  let expanded = $state(false);
  let overflowing = $state(false);

  /** The done check of the task links, shown in the timer's place while time tracking is off. */
  function doneCheck(el: HTMLElement) {
    $effect(() => {
      const check = createCheck(store, task.id, task.status);
      // The link check is mouse only; a row control also needs the keyboard.
      check.tabIndex = 0;
      check.setAttribute("role", "checkbox");
      check.setAttribute("aria-checked", String(task.status === "done"));
      check.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), check.click()));
      el.replaceChildren(check);
    });
  }

  /** Detects whether the rendered description is taller than its collapsed limit. */
  function clip(el: HTMLElement) {
    const check = () => {
      if (!expanded) overflowing = el.scrollHeight > el.clientHeight + 1;
    };
    const resize = new ResizeObserver(check);
    const mutate = new MutationObserver(check);
    resize.observe(el);
    mutate.observe(el, { childList: true, subtree: true });
    check();
    return {
      destroy() {
        resize.disconnect();
        mutate.disconnect();
      },
    };
  }
  let draft = untrack(() => task.notes);
  let timer: number | null = null;
  let editor: NotesEditor | null = null;

  /** Shows the notes as rendered Markdown (headings, lists, checkboxes ...). */
  function preview(el: HTMLElement) {
    const component = new Component();
    component.load();
    $effect(() => {
      const markdown = task.notes;
      el.empty();
      if (markdown.trim() === "") return;
      void MarkdownRenderer.render(app, markdown, el, "", component);
    });
    return { destroy: () => component.unload() };
  }

  /** Ticking a rendered checkbox writes the change back into the notes. */
  function onNotesClick(event: MouseEvent) {
    const box = event.target instanceof HTMLInputElement && event.target.type === "checkbox" ? event.target : null;
    if (!box) {
      // A click on a link follows the link; anywhere else starts editing.
      if (!(event.target instanceof HTMLElement && event.target.closest("a"))) editing = true;
      return;
    }
    const boxes = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLInputElement>("input[type=checkbox]")];
    const index = boxes.indexOf(box);
    const lines = task.notes.split("\n");
    let seen = -1;
    for (let i = 0; i < lines.length; i++) {
      const m = /^(\s*[-*+] \[)([ xX])(\].*)$/.exec(lines[i]);
      if (m && ++seen === index) {
        lines[i] = `${m[1]}${m[2] === " " ? "x" : " "}${m[3]}`;
        break;
      }
    }
    store.update(task.id, { notes: lines.join("\n") });
  }

  /** Inline editing with Obsidian's own editor, same as in the dialog. */
  function edit(el: HTMLElement) {
    draft = task.notes;
    editor = mountNotesEditor(app, el, draft, (value) => {
      draft = value;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(save, 500);
    });
    editor.focus();
    return {
      destroy: () => {
        editor?.destroy();
        editor = null;
      },
    };
  }

  function save() {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    if (draft !== task.notes) store.update(task.id, { notes: draft });
  }

  function finish() {
    save();
    editing = false;
  }

  function onFocusOut(event: FocusEvent) {
    const box = event.currentTarget as HTMLElement;
    // Wait a tick: focus moving between parts of the editor must not close it.
    window.setTimeout(() => {
      if (editing && !box.contains(document.activeElement)) finish();
    }, 0);
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="tb-ht status-{task.status}" class:is-overdue={isOverdue(task, toKey(new Date()))} class:has-actions={!!action || !!postpone} oncontextmenu={(e) => showTaskMenu(task, e)}>
  {#if !features.timeTracking}
    <div class="tb-ht-timer tb-ht-check" use:doneCheck></div>
  {:else if canTrack}
    <div class="tb-ht-timer"><Timer {task} {store} /></div>
  {/if}

  <div class="tb-ht-main">
    <div class="tb-ht-title" role="button" tabindex="0" onclick={() => onopen(task.id)} onkeydown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onopen(task.id))}>
      {#if features.targetTime && task.targetTime}<span class="tb-at">{task.targetTime}</span>{/if}{task.title}
    </div>

    <div class="tb-ht-meta">
      <span class="tb-ht-pillwrap" data-status={task.status}><span use:icon={STATUS_ICON[task.status]}></span>
      <select class="tb-ht-pill" data-status={task.status} value={task.status} aria-label="Status" onchange={(e) => store.update(task.id, { status: e.currentTarget.value as Status })}>
        {#each STATUSES as s (s)}<option value={s}>{STATUS_LABEL[s]}</option>{/each}
      </select></span>
      {#if features.priority}<span class="tb-tag tb-time tb-priority priority-{task.priority}" title="Priority"><span use:icon={PRIORITY_ICON[task.priority]}></span>{PRIORITY_LABEL[task.priority]}</span>{/if}
      {#each features.category ? task.related : [] as entry, i (i + entry)}<span class="tb-related" use:related={entry}></span>{/each}
      {#if showVault}<span class="tb-vault tb-time" title="Vault"><span use:icon={"vault"}></span>{task.vault}</span>{/if}
      {#if pending}<span class="tb-tag tb-pending" title="Sits in the outbox and is delivered on the next sync / desktop start">awaiting delivery</span>{/if}
    </div>

    {#if notes}
      {#if editing}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div class="tb-ht-editor" use:edit onfocusout={onFocusOut} onkeydown={(e) => e.key === "Escape" && finish()}></div>
      {:else}
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div class="tb-ht-notes" class:is-empty={task.notes.trim() === ""} onclick={onNotesClick}>
          {#if task.notes.trim() !== ""}
            <div class="tb-ht-clip" class:is-collapsed={!expanded} class:is-overflowing={overflowing && !expanded} use:clip>
              <div class="tb-ht-rendered markdown-rendered" use:preview></div>
            </div>
          {/if}
        </div>
        {#if overflowing}
          <button class="tb-ht-more" onclick={() => (expanded = !expanded)}>
            <span use:icon={expanded ? "chevron-up" : "chevron-down"}></span>{expanded ? "Show less" : "Show more"}
          </button>
        {/if}
      {/if}
    {/if}
  </div>

  <div class="tb-ht-actions">
    {#if action}
      <button class="tb-ht-move" onclick={action.run} title="Move to today">
        <span use:icon={"sun"}></span>{action.label}
      </button>
    {/if}
    {#if postpone}
      <button class="tb-ht-move" onclick={postpone} title="Move to tomorrow">
        Tomorrow<span use:icon={"arrow-right"}></span>
      </button>
    {/if}
  </div>
</div>
