<script lang="ts">
  import type { App } from "obsidian";
  import { getContext } from "svelte";
  import { createRelatedChip, showStatusMenu } from "../linkParts";
  import { toKey } from "../model/dates";
  import { isOverdue } from "../model/home";
  import { PRIORITY_LABEL, STATUS_LABEL, type Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { icon, PRIORITY_ICON, STATUS_ICON } from "./icons";
  import StatusPill from "./StatusPill.svelte";
  import Timer from "./Timer.svelte";
  import { showTaskMenu } from "./taskMenu";

  let {
    task,
    store,
    onopen,
    pending = false,
    compact = false,
    showStatus = true,
  }: {
    task: Task;
    store: TaskStore;
    onopen: (id: string) => void;
    pending?: boolean;
    compact?: boolean;
    /** Off on the board: there the column shows the status, and dragging or the context menu changes it. */
    showStatus?: boolean;
  } = $props();

  const features = $derived(store.features);
  const overdue = $derived(isOverdue(task, toKey(new Date())));

  const app = getContext<App>("app");
  const related = (el: HTMLElement, entry: string) => void el.replaceChildren(createRelatedChip(app, store, task, entry));
</script>

<div class="tb-item status-{task.status}" class:is-compact={compact} class:is-overdue={overdue} title={overdue ? "Overdue" : undefined}>
  {#if showStatus && compact}
    <button
      class="tb-status-bar"
      title="Status: {STATUS_LABEL[task.status]} – click to change"
      aria-label="Change status, currently {STATUS_LABEL[task.status]}"
      onclick={(e) => showStatusMenu(store, task.id, task.status, e.currentTarget)}
    ><span use:icon={STATUS_ICON[task.status]}></span></button>
  {/if}
  <div
    class="tb-body"
    role="button"
    tabindex="0"
    onclick={() => onopen(task.id)}
    oncontextmenu={(e) => showTaskMenu(task, e)}
    onkeydown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onopen(task.id);
      }
    }}
  >
    <div class="tb-title">{#if features.targetTime && task.targetTime}<span class="tb-at">{task.targetTime}</span>{/if}{task.title}{#if !showStatus}<span class="tb-sr-only">, status: {STATUS_LABEL[task.status]}</span>{/if}</div>
    <div class="tb-tags">
      {#if showStatus && !compact}<StatusPill {task} {store} />{/if}
      {#each features.category ? task.related : [] as entry, i (i + entry)}<span class="tb-related" use:related={entry}></span>{/each}
      {#if features.priority}<span class="tb-tag tb-time tb-priority priority-{task.priority}" title="Priority"><span use:icon={PRIORITY_ICON[task.priority]}></span>{PRIORITY_LABEL[task.priority]}</span>{/if}
      {#if features.timeTracking}<Timer {task} {store} control={false} />{/if}
      {#if pending}<span class="tb-tag tb-pending" title="Sits in the outbox and is delivered on the next sync / desktop start">awaiting delivery</span>{/if}
    </div>
  </div>
</div>
