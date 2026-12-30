<script lang="ts">
  import type { TaskStore } from "../store";
  import { newTaskInit, type NewTaskInit } from "./dnd";
  import Board from "./Board.svelte";
  import Home from "./Home.svelte";
  import { icon } from "./icons";
  import Plan from "./Plan.svelte";

  let { store, onopen, oncreate, onsearch }: { store: TaskStore; onopen: (id: string) => void; oncreate: (init: NewTaskInit) => void; onsearch: () => void } = $props();
  let tab: "home" | "plan" | "board" = $state("home");
</script>

<div class="tb-board">
  <nav class="tb-tabs">
    <button class:is-active={tab === "home"} onclick={() => (tab = "home")}><span use:icon={"house"}></span>Home</button>
    <button class:is-active={tab === "plan"} onclick={() => (tab = "plan")}><span use:icon={"calendar-days"}></span>Planner</button>
    <button class:is-active={tab === "board"} onclick={() => (tab = "board")}><span use:icon={"square-kanban"}></span>Board</button>
    <button class="tb-tabs-search" title="Search tasks" aria-label="Search tasks" onclick={onsearch}><span use:icon={"search"}></span></button>
    <button class="tb-tabs-new" title="New task" aria-label="New task" onclick={() => oncreate(newTaskInit(tab))}><span use:icon={"plus"}></span><span class="tb-tabs-new-label">New task</span></button>
  </nav>

  <div class="tb-board-body">
    {#if tab === "home"}
      <Home {store} {onopen} />
    {:else if tab === "plan"}
      <Plan {store} {onopen} {oncreate} />
    {:else}
      <Board {store} {onopen} {oncreate} />
    {/if}
  </div>
</div>
