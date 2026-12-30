<script lang="ts">
  import { untrack } from "svelte";
  import { STATUSES, STATUS_LABEL, type Task, type Status } from "../model/task";
  import type { TaskStore } from "../store";
  import { droppedId, endDrag, startDrag, type NewTaskInit } from "./dnd";
  import { icon, STATUS_ICON } from "./icons";
  import TaskCard from "./TaskCard.svelte";

  let { store, onopen, oncreate }: { store: TaskStore; onopen: (id: string) => void; oncreate: (init: NewTaskInit) => void } = $props();

  let columns: Record<Status, Task[]> = $state({ open: [], "in-progress": [], "on-hold": [], done: [] });
  let pendingIds: Set<string> = $state(new Set());

  let overColumn: Status | null = $state(null);
  let overId: string | null = $state(null);
  let overBelow = $state(false);

  $effect(() => {
    const refresh = () => {
      const next = {} as Record<Status, Task[]>;
      for (const s of STATUSES) next[s] = store.byStatus(s);
      columns = next;
      pendingIds = new Set(Object.values(next).flat().filter((q) => store.isPending(q.id)).map((q) => q.id));
    };
    untrack(refresh);
    return store.subscribe(refresh);
  });

  function reset() {
    overColumn = null;
    overId = null;
  }

  function dropOnItem(event: DragEvent, status: Status, target: Task) {
    event.preventDefault();
    event.stopPropagation();
    const id = droppedId(event);
    reset();
    if (id === "" || id === target.id) return;
    const list = columns[status];
    const index = list.findIndex((q) => q.id === target.id);
    store.moveToColumn(id, status, overBelow ? (list[index + 1]?.id ?? null) : target.id);
  }

  function dropOnColumn(event: DragEvent, status: Status) {
    event.preventDefault();
    const id = droppedId(event);
    reset();
    if (id !== "") store.moveToColumn(id, status, null);
  }
</script>

<div class="tb-columns">
  {#each STATUSES as status (status)}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <section
      class="tb-column status-{status}"
      class:is-over={overColumn === status}
      ondragover={(e) => {
        e.preventDefault();
        overColumn = status;
      }}
      ondragleave={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) reset();
      }}
      ondrop={(e) => dropOnColumn(e, status)}
    >
      <header class="tb-column-head">
        <span class="tb-column-icon" use:icon={STATUS_ICON[status]}></span>
        <span class="tb-column-title">{STATUS_LABEL[status]}</span>
        <span class="tb-column-count">{columns[status].length}</span>
        <button class="clickable-icon tb-column-add" title="Add task" aria-label="Add task to {STATUS_LABEL[status]}" onclick={() => oncreate({ status })}>+</button>
      </header>
      <ul class="tb-list tb-column-list">
        {#each columns[status] as task (task.id)}
          <li
            class="tb-dnd"
            class:drop-above={overId === task.id && !overBelow}
            class:drop-below={overId === task.id && overBelow}
            draggable="true"
            ondragstart={(e) => startDrag(e, task.id)}
            ondragend={() => {
              reset();
              endDrag();
            }}
            ondragover={(e) => {
              e.preventDefault();
              e.stopPropagation();
              overColumn = status;
              overId = task.id;
              overBelow = e.offsetY > (e.currentTarget as HTMLElement).clientHeight / 2;
            }}
            ondrop={(e) => dropOnItem(e, status, task)}
          >
            <TaskCard {task} {store} {onopen} statusButton={false} pending={pendingIds.has(task.id)} />
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>
