<script lang="ts">
  import { STATUSES, STATUS_LABEL, type Status, type Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { icon, STATUS_ICON } from "./icons";

  let { task, store }: { task: Task; store: TaskStore } = $props();
</script>

<!-- Cards open the task on click and Enter; choosing a status must not. -->
<!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
<span class="tb-ht-pillwrap" data-status={task.status} onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.stopPropagation()}><span use:icon={STATUS_ICON[task.status]}></span>
<select class="tb-ht-pill" data-status={task.status} value={task.status} aria-label="Status" onchange={(e) => store.update(task.id, { status: e.currentTarget.value as Status })}>
  {#each STATUSES as s (s)}<option value={s}>{STATUS_LABEL[s]}</option>{/each}
</select></span>
