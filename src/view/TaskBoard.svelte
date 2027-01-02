<script lang="ts">
  import type { App } from "obsidian";
  import { getContext } from "svelte";
  import { projectRows, type ChosenProjects, type ProjectRow } from "../model/project";
  import type { TaskStore } from "../store";
  import { newTaskInit, withProject, type NewTaskInit } from "./dnd";
  import Board from "./Board.svelte";
  import Home from "./Home.svelte";
  import { icon } from "./icons";
  import Plan from "./Plan.svelte";
  import { openProjectFilter, type FilterPopup } from "./projectFilter";

  let {
    store,
    onopen,
    oncreate,
    onsearch,
    favourites,
    onfavourite,
  }: {
    store: TaskStore;
    onopen: (id: string) => void;
    oncreate: (init: NewTaskInit) => void;
    onsearch: () => void;
    /** Keys of the favourite projects, read anew each time: saving one does not mount the board again. */
    favourites: () => string[];
    onfavourite: (key: string) => void;
  } = $props();
  let tab: "home" | "plan" | "board" = $state("home");
  let sideOpen = $state(false);
  /** Also called by the phone's own + button (phonePlus.ts). */
  export const newTask = () => create(newTaskInit(tab));
  const sideLabel = $derived(sideOpen ? "Hide side panel" : "Show side panel");

  const app = getContext<App>("app");
  let projects: ChosenProjects = $state.raw(new Map());
  const create = (init: NewTaskInit) => oncreate(withProject(init, projects));
  const filterLabel = $derived(projects.size > 0 ? `Filter by project, ${projects.size} chosen` : "Filter by project");
  let filterButton: HTMLElement | undefined = $state();
  let popup: FilterPopup | null = $state.raw(null);
  $effect(() => store.subscribe(() => popup?.refresh()));
  $effect(() => () => popup?.close());

  function toggleProject({ key, value }: ProjectRow) {
    const next = new Map(projects);
    if (!next.delete(key)) next.set(key, value);
    projects = next;
  }
  function toggleFilter() {
    if (popup) return popup.dismiss();
    popup = openProjectFilter(
      app,
      filterButton!,
      {
        rows: () => projectRows(store.all(), favourites(), projects),
        isChosen: (key) => projects.has(key),
        toggle: toggleProject,
        star: onfavourite,
        clear: () => (projects = new Map()),
      },
      () => (popup = null),
    );
  }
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
    {#if store.features.category}
      <button bind:this={filterButton} class="tb-tabs-filter" class:is-active={projects.size > 0} title={filterLabel} aria-label={filterLabel} aria-haspopup="dialog" aria-expanded={popup !== null} onclick={toggleFilter}>
        <span use:icon={"list-filter"}></span>{#if projects.size > 0}<span class="tb-tabs-count" aria-hidden="true">{projects.size}</span>{/if}
      </button>
    {/if}
    <button class="tb-tabs-new" title="New task" aria-label="New task" onclick={newTask}><span use:icon={"plus"}></span></button>
  </nav>

  <div class="tb-board-body">
    {#if tab === "home"}
      <Home {store} {onopen} {sideOpen} {projects} />
    {:else if tab === "plan"}
      <Plan {store} {onopen} oncreate={create} {projects} />
    {:else}
      <Board {store} {onopen} oncreate={create} {projects} />
    {/if}
  </div>
</div>
