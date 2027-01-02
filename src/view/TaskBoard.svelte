<script lang="ts">
  import type { TaskStore } from "../store";
  import { newTaskInit, type NewTaskInit } from "./dnd";
  import Board from "./Board.svelte";
  import Home from "./Home.svelte";
  import { icon } from "./icons";
  import Plan from "./Plan.svelte";

  let { store, onopen, oncreate, onsearch }: { store: TaskStore; onopen: (id: string) => void; oncreate: (init: NewTaskInit) => void; onsearch: () => void } = $props();
  let tab: "home" | "plan" | "board" = $state("home");
  let sideOpen = $state(false);
  /** Also called by the phone's own + button (phonePlus.ts). */
  export const newTask = () => oncreate(newTaskInit(tab));
  const sideLabel = $derived(sideOpen ? "Hide side panel" : "Show side panel");
</script>

<div class="tb-board">
  <nav class="tb-tabs">
    <div class="tb-seg">
      <button class:is-active={tab === "home"} aria-current={tab === "home" ? "page" : undefined} onclick={() => (tab = "home")}><span use:icon={"house"}></span>Home</button>
      <button class:is-active={tab === "plan"} aria-current={tab === "plan" ? "page" : undefined} onclick={() => (tab = "plan")}><span use:icon={"calendar-days"}></span>Planner</button>
      <button class:is-active={tab === "board"} aria-current={tab === "board" ? "page" : undefined} onclick={() => (tab = "board")}><span use:icon={"square-kanban"}></span>Board</button>
    </div>
    {#if tab === "home"}
      <button class="tb-tabs-side" class:is-active={sideOpen} title={sideLabel} aria-label={sideLabel} aria-expanded={sideOpen} onclick={() => (sideOpen = !sideOpen)}><span use:icon={"panel-right"}></span></button>
    {/if}
    <button class="tb-tabs-search" title="Search tasks" aria-label="Search tasks" onclick={onsearch}><span use:icon={"search"}></span></button>
    <button class="tb-tabs-new" title="New task" aria-label="New task" onclick={newTask}><span use:icon={"plus"}></span></button>
  </nav>

  <div class="tb-board-body">
    {#if tab === "home"}
      <Home {store} {onopen} {sideOpen} />
    {:else if tab === "plan"}
      <Plan {store} {onopen} {oncreate} />
    {:else}
      <Board {store} {onopen} {oncreate} />
    {/if}
  </div>
</div>
