<script lang="ts">
  import { elapsedSeconds, formatDuration, type Task } from "../model/task";
  import type { TaskStore } from "../store";
  import { icon } from "./icons";

  let { task, store, control = true }: { task: Task; store: TaskStore; control?: boolean } = $props();

  let now = $state(Date.now());
  const running = $derived(task.timerStart !== "");
  const seconds = $derived(elapsedSeconds(task, now));

  // Tick once a second, but only while this task's timer runs.
  $effect(() => {
    if (!running) return;
    now = Date.now();
    const handle = window.setInterval(() => (now = Date.now()), 1000);
    return () => window.clearInterval(handle);
  });
</script>

{#if control || running || task.timeSpent > 0}
  <span class="tb-timer" class:is-running={running}>
    {#if control}
      <button
        class="tb-timer-btn"
        title={running ? "Stop timer" : "Start timer"}
        aria-label={running ? "Stop timer" : "Start timer"}
        onclick={(e) => {
          e.stopPropagation();
          store.toggleTimer(task.id);
        }}
      >
        <span use:icon={running ? "pause" : "play"}></span>
      </button>
    {:else}
      <span class="tb-timer-icon" use:icon={"timer"}></span>
    {/if}
    {#if running || seconds > 0}<span class="tb-timer-text">{formatDuration(seconds, running)}</span>{/if}
  </span>
{/if}
