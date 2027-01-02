<script module lang="ts">
  // Lives outside the component, so the choice survives switching to another view and back.
  const prefs = $state({ weekends: true });
</script>

<script lang="ts">
  import { untrack } from "svelte";
  import { addDays, addMonths, isoWeek, isSameDay, monthGrid, toKey, weekDays } from "../model/dates";
  import { inProjects, type ChosenProjects } from "../model/project";
  import type { Edge } from "../model/range";
  import type { Task } from "../model/task";
  import type { TaskStore } from "../store";
  import Backlog from "./Backlog.svelte";
  import type { NewTaskInit } from "./dnd";
  import { icon } from "./icons";
  import DayCell from "./DayCell.svelte";
  import { startResize, type Resizing } from "./resize";

  let { store, onopen, oncreate, projects = new Map() }: { store: TaskStore; onopen: (id: string) => void; oncreate: (init: NewTaskInit) => void; projects?: ChosenProjects } = $props();

  let mode: "week" | "month" = $state("week");
  let anchor = $state(new Date());
  // The backlog is hidden by default; the toggle shows it below the days.
  let showBacklog = $state(false);

  let byDay: Map<string, Task[]> = $state(new Map());
  let pendingIds: Set<string> = $state(new Set());

  let root: HTMLElement;
  let resizing: Resizing | null = $state(null);
  let cancelResize = () => {};
  const onresize = (event: PointerEvent, id: string, edge: Edge) => {
    if (!resizing) cancelResize = startResize(event, root, store, id, edge, (preview) => (resizing = preview));
  };
  $effect(() => () => cancelResize());

  const today = new Date();
  const days = $derived(weekDays(anchor));
  const grid = $derived(monthGrid(anchor));

  $effect(() => {
    const shown = (mode === "week" ? days : grid.flat()).map(toKey);
    const preview = resizing ?? undefined;
    const chosen = projects;
    const refresh = () => {
      byDay = new Map([...store.scheduledByDay(shown, preview)].map(([day, list]) => [day, inProjects(list, chosen)]));
      pendingIds = new Set([...byDay.values()].flat().filter((q) => store.isPending(q.id)).map((q) => q.id));
    };
    untrack(refresh);
    return store.subscribe(refresh);
  });

  const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" });
  const label = $derived(
    mode === "week"
      ? `Week ${isoWeek(anchor)} · ${fmt(days[0])} – ${fmt(days[6])}/${days[6].getFullYear()}`
      : anchor.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
  );
  const visible = (list: Date[]) => (prefs.weekends ? list : list.slice(0, 5));
  const noMatch = $derived(projects.size > 0 && (mode === "week" ? [days] : grid).flatMap(visible).every((d) => !byDay.get(toKey(d))?.length));
  const weekdayNames = $derived(visible(days).map((d) => d.toLocaleDateString("en-GB", { weekday: "short" })));

  const shift = (n: number) => (anchor = mode === "month" ? addMonths(anchor, n) : addDays(anchor, 7 * n));
  const goToday = () => (anchor = new Date());
  const inAnchorWeek = (week: Date[]) => week.some((d) => isSameDay(d, anchor));
</script>

<div class="tb-plan">
  <div class="tb-plan-toolbar">
    <div class="tb-seg">
      <button class:is-active={mode === "week"} onclick={() => mode = "week"}><span use:icon={"calendar-range"}></span>Weekly</button>
      <button class:is-active={mode === "month"} onclick={() => mode = "month"}><span use:icon={"calendar"}></span>Monthly</button>
    </div>

    <div class="tb-nav">
      <button title={mode === "month" ? "Previous month" : "Previous week"} aria-label={mode === "month" ? "Previous month" : "Previous week"} onclick={() => shift(-1)}>‹</button>
      <button onclick={goToday}><span use:icon={"calendar-check"}></span>Today</button>
      <button title={mode === "month" ? "Next month" : "Next week"} aria-label={mode === "month" ? "Next month" : "Next week"} onclick={() => shift(1)}>›</button>
    </div>

    <span class="tb-plan-label">{label}</span>
    <button class="tb-plan-backlog-toggle" class:is-active={prefs.weekends} aria-pressed={prefs.weekends} onclick={() => (prefs.weekends = !prefs.weekends)}><span use:icon={"calendar-days"}></span>Weekends</button>
    <button class="tb-plan-backlog-toggle" class:is-active={showBacklog} aria-pressed={showBacklog} onclick={() => (showBacklog = !showBacklog)}><span use:icon={"inbox"}></span>Backlog</button>
  </div>

  {#if noMatch}<p class="tb-empty tb-plan-empty">No tasks match the filter.</p>{/if}

  <div class="tb-plan-layout">
    <div class="tb-plan-main">
      <div bind:this={root} class="tb-month" class:is-week={mode === "week"} class:is-resizing={resizing !== null} style="--tb-cols: {prefs.weekends ? 7 : 5}">
        <div class="tb-month-head">
          {#each weekdayNames as name (name)}<span>{name}</span>{/each}
        </div>
        {#if mode === "week"}
          <div class="tb-week">
            {#each visible(days) as day (toKey(day))}
              <DayCell
                date={day}
                tasks={byDay.get(toKey(day)) ?? []}
                {store}
                {onopen}
                {oncreate}
                {pendingIds}
                {onresize}
                resizing={resizing?.id}
                today={isSameDay(day, today)}
              />
            {/each}
          </div>
        {:else}
          {#each grid as week (toKey(week[0]))}
            <div class="tb-month-row" class:is-current={inAnchorWeek(week)}>
              {#each visible(week) as day (toKey(day))}
                <DayCell
                  date={day}
                  tasks={byDay.get(toKey(day)) ?? []}
                  {store}
                  {onopen}
                  {oncreate}
                  {pendingIds}
                  {onresize}
                  resizing={resizing?.id}
                  compact
                  muted={day.getMonth() !== anchor.getMonth()}
                  today={isSameDay(day, today)}
                />
              {/each}
            </div>
          {/each}
        {/if}
      </div>
    </div>
    {#if showBacklog}
      <aside class="tb-plan-side"><Backlog {store} {onopen} {projects} /></aside>
    {/if}
  </div>
</div>
