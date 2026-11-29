<script lang="ts">
  import type { TaskStore } from "../store";
  import type { NewTaskInit } from "./dnd";
  import Board from "./Board.svelte";
  import Home from "./Home.svelte";
  import { icon } from "./icons";
  import Plan from "./Plan.svelte";

  let { store, onopen, oncreate }: { store: TaskStore; onopen: (id: string) => void; oncreate: (init: NewTaskInit) => void } = $props();
  let tab: "home" | "plan" | "board" = $state("home");
</script>

<div class="tb-board">
  <nav class="tb-tabs">
    <button class:is-active={tab === "home"} onclick={() => (tab = "home")}><span use:icon={"house"}></span>Home</button>
    <button class:is-active={tab === "plan"} onclick={() => (tab = "plan")}><span use:icon={"calendar-days"}></span>Planner</button>
    <button class:is-active={tab === "board"} onclick={() => (tab = "board")}><span use:icon={"square-kanban"}></span>Board</button>
  </nav>

  <div class="tb-board-body">
    {#if tab === "home"}
      <Home {store} {onopen} {oncreate} />
    {:else if tab === "plan"}
      <Plan {store} {onopen} {oncreate} />
    {:else}
      <Board {store} {onopen} {oncreate} />
    {/if}
  </div>
</div>
