<script lang="ts">
  import { toKey } from "../model/dates";
  import type { Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { droppedId, endDrag, startDrag, type NewTaskInit } from "./dnd";
  import TaskCard from "./TaskCard.svelte";

  let {
    date,
    tasks,
    store,
    onopen,
    oncreate,
    pendingIds,
    compact = false,
    showWeekday = false,
    muted = false,
    today = false,
  }: {
    date: Date;
    tasks: Task[];
    store: TaskStore;
    onopen: (id: string) => void;
    oncreate: (init: NewTaskInit) => void;
    pendingIds: Set<string>;
    compact?: boolean;
    showWeekday?: boolean;
    muted?: boolean;
    today?: boolean;
  } = $props();

  let over = $state(false);

  const key = $derived(toKey(date));
  const label = $derived(
    showWeekday
      ? date.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "2-digit" })
      : String(date.getDate()),
  );

  function drop(event: DragEvent) {
    event.preventDefault();
    over = false;
    const id = droppedId(event);
    if (id !== "") store.setDay(id, key);
  }
</script>

<div
  class="tb-day"
  class:is-today={today}
  class:is-muted={muted}
  class:is-weekend={date.getDay() === 0 || date.getDay() === 6}
  class:is-over={over}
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
    <span class="tb-day-label">{label}</span>
    <button class="clickable-icon tb-day-add" title="Add task for this day" aria-label="Add task" onclick={() => oncreate({ targetDate: key })}>+</button>
  </div>

  <div class="tb-day-list">
    {#each tasks as task (task.id)}
      <div
        class="tb-dnd"
        role="listitem"
        draggable="true"
        ondragstart={(e) => startDrag(e, task.id)}
        ondragend={endDrag}
      >
        <TaskCard {task} {store} {onopen} {compact} statusButton={false} pending={pendingIds.has(task.id)} />
      </div>
    {/each}
  </div>
</div>
