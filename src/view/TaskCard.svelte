<script lang="ts">
  import type { App } from "obsidian";
  import { getContext } from "svelte";
  import { createProjectLabel } from "../linkParts";
  import { toKey } from "../model/dates";
  import { isOverdue } from "../model/home";
  import { timeOn, timeState } from "../model/range";
  import { PRIORITY_LABEL, type Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { icon, PRIORITY_ICON } from "./icons";
  import { now } from "./clock";
  import StatusCircle from "./StatusCircle.svelte";
  import Timer from "./Timer.svelte";
  import { showTaskMenu } from "./taskMenu";

  let {
    task,
    store,
    onopen,
    pending = false,
    compact = false,
    day,
  }: {
    task: Task;
    store: TaskStore;
    onopen: (id: string) => void;
    pending?: boolean;
    compact?: boolean;
    /** The planner day the card is on; a task over several days shows its time only on the first and last one. */
    day?: string;
  } = $props();

  const features = $derived(store.features);
  const time = $derived(features.targetTime ? timeOn(task, day) : "");
  const overdue = $derived(isOverdue(task, toKey(new Date())));

  const app = getContext<App>("app");
  const project = (el: HTMLElement) => void el.replaceChildren(createProjectLabel(app, store, task));
</script>

<div class="tb-item status-{task.status}" class:is-compact={compact} class:is-overdue={overdue} title={overdue ? "Overdue" : undefined}>
  <StatusCircle {task} {store} />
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
    <div class="tb-title">{#if time}<span class="tb-at {timeState(task, $now, day)}">{time} Uhr</span>:{" "}{/if}{task.title}</div>
    <div class="tb-tags">
      {#if features.category && task.project}{#key task.project}<span class="tb-project-wrap" use:project></span>{/key}{/if}
      {#if features.priority}<span class="tb-tag tb-time tb-priority priority-{task.priority}" title="Priority"><span use:icon={PRIORITY_ICON}></span>{PRIORITY_LABEL[task.priority]}</span>{/if}
      {#if features.timeTracking}<Timer {task} {store} control={false} />{/if}
      {#if pending}<span class="tb-tag tb-pending" title="Sits in the outbox and is delivered on the next sync / desktop start">awaiting delivery</span>{/if}
    </div>
  </div>
</div>
