<script lang="ts">
  import { toKey } from "../model/dates";
  import { lastDay, type Edge } from "../model/range";
  import type { Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { dropOnDay, endDrag, startDrag, type NewTaskInit } from "./dnd";
  import TaskCard from "./TaskCard.svelte";
  import { showTaskMenu } from "./taskMenu";

  let {
    date,
    tasks,
    store,
    onopen,
    oncreate,
    pendingIds,
    onresize,
    resizing,
    compact = false,
    muted = false,
    today = false,
  }: {
    date: Date;
    tasks: Task[];
    store: TaskStore;
    onopen: (id: string) => void;
    oncreate: (init: NewTaskInit) => void;
    pendingIds: Set<string>;
    onresize: (event: PointerEvent, id: string, edge: Edge) => void;
    /** Id of the task whose handle is being dragged. */
    resizing?: string;
    compact?: boolean;
    muted?: boolean;
    today?: boolean;
  } = $props();

  let over = $state(false);

  const key = $derived(toKey(date));

  function drop(event: DragEvent) {
    event.preventDefault();
    over = false;
    dropOnDay(event, store, key);
  }
</script>

{#snippet handle(task: Task, edge: Edge)}
  <!-- Hidden from screen readers: the date picker does the same with the keyboard. -->
  <!-- data-ignore-swipe: on phones, Obsidian would open its sidebar when the handle is dragged sideways. -->
  <div
    class="tb-resize is-{edge}"
    aria-hidden="true"
    data-ignore-swipe="true"
    onpointerdown={(e) => {
      if (e.button === 0 && !e.ctrlKey) onresize(e, task.id, edge);
    }}
    onclick={(e) => e.stopPropagation()}
    oncontextmenu={(e) => (resizing ? e.preventDefault() : showTaskMenu(task, e))}
  ></div>
{/snippet}

<div
  class="tb-day"
  data-day={key}
  class:is-today={today}
  class:is-muted={muted}
  class:is-weekend={date.getDay() === 0 || date.getDay() === 6}
  class:is-over={over}
  class:is-resized={tasks.some((t) => t.id === resizing)}
  class:is-compact={compact}
  role="group"
  aria-label={date.toLocaleDateString("en-GB", { dateStyle: "full" })}
  ondragover={(e) => {
    e.preventDefault();
    over = true;
  }}
  ondragleave={() => (over = false)}
  ondrop={drop}
>
  <div class="tb-day-head">
    <span class="tb-day-label"><span class="tb-day-weekday">{date.toLocaleDateString("en-GB", { weekday: "short" })}</span> {date.getDate()}</span>
    <button class="clickable-icon tb-day-add" title="Add task for this day" aria-label="Add task" onclick={() => oncreate({ targetDate: key })}>+</button>
  </div>

  <div class="tb-day-list">
    {#each tasks as task (task.id)}
      <div
        class="tb-dnd"
        role="listitem"
        draggable="true"
        ondragstart={(e) => (resizing ? e.preventDefault() : startDrag(e, task.id, key))}
        ondragend={endDrag}
      >
        <TaskCard {task} {store} {onopen} {compact} day={key} pending={pendingIds.has(task.id)} />
        {#if key === task.targetDate}{@render handle(task, "start")}{/if}
        {#if key === lastDay(task)}{@render handle(task, "end")}{/if}
      </div>
    {/each}
  </div>
</div>
