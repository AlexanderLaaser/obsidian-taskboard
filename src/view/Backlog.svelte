<script lang="ts">
  import { untrack } from "svelte";
  import { inProjects, type ChosenProjects } from "../model/project";
  import type { Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { droppedId, endDrag, startDrag } from "./dnd";
  import TaskCard from "./TaskCard.svelte";

  let { store, onopen, projects = new Map() }: { store: TaskStore; onopen: (id: string) => void; projects?: ChosenProjects } = $props();

  let tasks: Task[] = $state([]);
  let pendingIds: Set<string> = $state(new Set());

  $effect(() => {
    const chosen = projects;
    const refresh = () => {
      // Newest first.
      tasks = inProjects(store.backlog(), chosen).sort((a, b) => b.created.localeCompare(a.created));
      pendingIds = new Set(tasks.filter((q) => store.isPending(q.id)).map((q) => q.id));
    };
    // refresh() reads and writes component state; it must not become a dependency of this effect.
    untrack(refresh);
    return store.subscribe(refresh);
  });

  function dropOnList(event: DragEvent) {
    event.preventDefault();
    const id = droppedId(event);
    if (id !== "") store.moveInBacklog(id, null);
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<ul class="tb-list tb-backlog-grid" ondragover={(e) => e.preventDefault()} ondrop={dropOnList}>
  {#each tasks as task (task.id)}
    <li class="tb-dnd" draggable="true" ondragstart={(e) => startDrag(e, task.id)} ondragend={endDrag}>
      <TaskCard {task} {store} {onopen} pending={pendingIds.has(task.id)} />
    </li>
  {/each}
  {#if tasks.length === 0}
    <li class="tb-empty">{projects.size > 0 ? "No backlog tasks match the filter." : "The backlog is empty. Drop a task here to put it back."}</li>
  {/if}
</ul>
