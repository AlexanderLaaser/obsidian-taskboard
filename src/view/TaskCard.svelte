<script lang="ts">
  import type { App } from "obsidian";
  import { getContext } from "svelte";
  import { createRelatedChip } from "../linkParts";
  import { toKey } from "../model/dates";
  import { isOverdue } from "../model/home";
  import { nextStatus, PRIORITY_LABEL, STATUS_LABEL, type Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { icon, PRIORITY_ICON, STATUS_ICON } from "./icons";
  import Timer from "./Timer.svelte";
  import { showTaskMenu } from "./taskMenu";

  let {
    task,
    store,
    onopen,
    pending = false,
    compact = false,
    statusButton = true,
  }: {
    task: Task;
    store: TaskStore;
    onopen: (id: string) => void;
    pending?: boolean;
    compact?: boolean;
    /** Off in the narrow planner days: there the context menu and the dialog change the status. */
    statusButton?: boolean;
  } = $props();

  const features = $derived(store.features);
  const overdue = $derived(isOverdue(task, toKey(new Date())));
  const showVault = $derived(store.showVault());

  const app = getContext<App>("app");
  const related = (el: HTMLElement, entry: string) => void el.replaceChildren(createRelatedChip(app, store, task, entry));
</script>

<div class="tb-item status-{task.status}" class:is-compact={compact} class:is-overdue={overdue} title={overdue ? "Overdue" : undefined}>
  {#if statusButton}
    <button
      class="tb-status-bar"
      title="Status: {STATUS_LABEL[task.status]} – click to change"
      aria-label="Change status, currently {STATUS_LABEL[task.status]}"
      onclick={() => store.update(task.id, { status: nextStatus(task.status) })}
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
    <div class="tb-title">{#if features.targetTime && task.targetTime}<span class="tb-at">{task.targetTime}</span>{/if}{task.title}{#if !statusButton}<span class="tb-sr-only">, status: {STATUS_LABEL[task.status]}</span>{/if}</div>
    <div class="tb-tags">
      {#each features.category ? task.related : [] as entry, i (i + entry)}<span class="tb-related" use:related={entry}></span>{/each}
      {#if features.priority}<span class="tb-tag tb-time tb-priority priority-{task.priority}" title="Priority"><span use:icon={PRIORITY_ICON[task.priority]}></span>{PRIORITY_LABEL[task.priority]}</span>{/if}
      {#if features.timeTracking}<Timer {task} {store} control={false} />{/if}
      {#if showVault}<span class="tb-vault tb-time" title="Vault"><span use:icon={"vault"}></span>{task.vault}</span>{/if}
      {#if pending}<span class="tb-tag tb-pending" title="Sits in the outbox and is delivered on the next sync / desktop start">awaiting delivery</span>{/if}
    </div>
  </div>
</div>
