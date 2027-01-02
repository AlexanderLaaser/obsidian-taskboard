<script lang="ts">
  import { STATUS_LABEL, type Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { icon } from "./icons";
  import { showTaskMenu } from "./taskMenu";

  let { task, store }: { task: Task; store: TaskStore } = $props();

  const done = $derived(task.status === "done");
  const label = $derived(`Status: ${STATUS_LABEL[task.status]} – click to ${done ? "reopen" : "mark as done"}`);
</script>

<!-- A click ticks the task off or reopens it; In Progress comes from writing notes or the right-click menu. -->
<button
  class="tb-link-check tb-check"
  data-status={task.status}
  type="button"
  title={label}
  aria-label={label}
  onclick={(e) => {
    e.stopPropagation();
    store.update(task.id, { status: done ? "open" : "done" });
  }}
  oncontextmenu={(e) => showTaskMenu(task, e)}
>
  {#if done}<span use:icon={"check"}></span>{/if}
</button>
