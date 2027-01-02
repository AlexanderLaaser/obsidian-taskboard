<script lang="ts">
  import { untrack } from "svelte";
  import { STATUS_LABEL, type Task } from "../model/task";
  import { COLUMNS, columnPreset, type Column, type TaskStore } from "../store";
  import { droppedId, endDrag, startDrag, type NewTaskInit } from "./dnd";
  import TaskCard from "./TaskCard.svelte";

  let { store, onopen, oncreate }: { store: TaskStore; onopen: (id: string) => void; oncreate: (init: NewTaskInit) => void } = $props();

  const LABEL: Record<Column, string> = { backlog: "Backlog", ...STATUS_LABEL };
  let columns: Record<Column, Task[]> = $state({ backlog: [], open: [], "in-progress": [], done: [] });
  let pendingIds: Set<string> = $state(new Set());

  let overColumn: Column | null = $state(null);
  let overId: string | null = $state(null);
  let overBelow = $state(false);

  $effect(() => {
    const refresh = () => {
      const next = {} as Record<Column, Task[]>;
      for (const c of COLUMNS) next[c] = store.byColumn(c);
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

  function dropOnItem(event: DragEvent, column: Column, target: Task) {
    event.preventDefault();
    event.stopPropagation();
    const id = droppedId(event);
    reset();
    if (id === "" || id === target.id) return;
    const list = columns[column];
    const index = list.findIndex((q) => q.id === target.id);
    store.moveToColumn(id, column, overBelow ? (list[index + 1]?.id ?? null) : target.id);
  }

  function dropOnColumn(event: DragEvent, column: Column) {
    event.preventDefault();
    const id = droppedId(event);
    reset();
    if (id !== "") store.moveToColumn(id, column, null);
  }
</script>

<div class="tb-columns">
  {#each COLUMNS as column (column)}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <section
      class="tb-column status-{column === "backlog" ? "open" : column}"
      class:is-over={overColumn === column}
      ondragover={(e) => {
        e.preventDefault();
        overColumn = column;
      }}
      ondragleave={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) reset();
      }}
      ondrop={(e) => dropOnColumn(e, column)}
    >
      <header class="tb-column-head">
        <span class="tb-column-title">{LABEL[column]}</span>
        <span class="tb-column-count">{columns[column].length}</span>
        <button class="clickable-icon tb-column-add" title="Add task" aria-label="Add task to {LABEL[column]}" onclick={() => oncreate(columnPreset(column))}>+</button>
      </header>
      <ul class="tb-list tb-column-list">
        {#each columns[column] as task (task.id)}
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
              overColumn = column;
              overId = task.id;
              overBelow = e.offsetY > (e.currentTarget as HTMLElement).clientHeight / 2;
            }}
            ondrop={(e) => dropOnItem(e, column, task)}
          >
            <TaskCard {task} {store} {onopen} showStatus={false} pending={pendingIds.has(task.id)} />
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</div>
