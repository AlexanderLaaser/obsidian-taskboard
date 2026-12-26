<script lang="ts">
  import { untrack } from "svelte";
  import { addDays, toKey } from "../model/dates";
  import { buildHome, OVERDUE_LIMIT, parseQuickAdd, type HomeData } from "../model/home";
  import type { TaskStore } from "../store";
  import { dragSource, droppedId, endDrag, startDrag, type NewTaskInit } from "./dnd";
  import HomeTask from "./HomeTask.svelte";
  import { icon } from "./icons";

  let { store, onopen, oncreate }: { store: TaskStore; onopen: (id: string) => void; oncreate: (init: NewTaskInit) => void } = $props();

  const empty: HomeData = { overdue: [], overdueAll: [], today: [], doneToday: [], alsoInProgress: [], tomorrow: [], suggestions: [] };
  let home: HomeData = $state(empty);
  let todayKey = $state(toKey(new Date()));
  let pendingIds: Set<string> = $state(new Set());
  let quick = $state("");

  $effect(() => {
    const refresh = () => {
      const now = new Date();
      todayKey = toKey(now);
      home = buildHome(store.all(), todayKey, toKey(addDays(now, 1)));
      pendingIds = new Set(store.all().filter((t) => store.isPending(t.id)).map((t) => t.id));
    };
    untrack(refresh);
    return store.subscribe(refresh);
  });

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const dateLabel = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const total = $derived(home.today.length + home.doneToday.length);
  const percent = $derived(total === 0 ? 0 : Math.round((home.doneToday.length / total) * 100));

  const shortcuts = $derived(
    [
      store.features.category ? "#Related" : "",
      store.features.priority ? "!high / !medium / !low" : "",
      store.features.targetTime ? "@14:30" : "",
    ]
      .filter(Boolean)
      .join(", ") || "none enabled",
  );

  function addQuick() {
    const parsed = parseQuickAdd(quick, store.features.category);
    if (parsed.title === "") return;
    const on = store.features;
    store.create({
      title: parsed.title,
      related: parsed.related,
      priority: on.priority ? parsed.priority : undefined,
      targetDate: todayKey,
      targetTime: on.targetTime ? parsed.time : undefined,
    });
    quick = "";
  }

  const tomorrowKey = () => toKey(addDays(new Date(), 1));
  const moveToToday = (id: string) => store.setDay(id, todayKey);
  const moveToTomorrow = (id: string) => store.setDay(id, tomorrowKey());
  let showAllOverdue = $state(false);
  // The side panel opens by itself when it has something planned; the button overrides that.
  let sideOverride: boolean | null = $state(null);
  const sideOpen = $derived(sideOverride ?? (home.overdue.length + home.tomorrow.length + home.alsoInProgress.length > 0));
  const overdueShown = $derived(showAllOverdue ? home.overdueAll : home.overdue);
  let overToday = $state(false);
  const canDropOnToday = () => dragSource() === "overdue" || dragSource() === "tomorrow";
  function dropOnToday(e: DragEvent) {
    overToday = false;
    if (!canDropOnToday()) return;
    e.preventDefault();
    const id = droppedId(e);
    if (id) moveToToday(id);
    endDrag();
  }
  const allToToday = () => home.overdueAll.forEach((t) => moveToToday(t.id));
</script>

<div class="tb-home">
  <header class="tb-home-head">
    <div>
      <h2>{greeting}</h2>
      <div class="tb-home-date">{dateLabel}</div>
    </div>
    <button class="tb-link tb-home-side-toggle" onclick={() => (sideOverride = !sideOpen)}>
      <span use:icon={sideOpen ? "panel-right-close" : "panel-right-open"}></span>{sideOpen ? "Hide side panel" : "Show side panel"}
    </button>
  </header>

  <div class="tb-home-grid" class:is-single={!sideOpen}>
  <div class="tb-home-main">
  <div class="tb-home-add">
    <input
      type="text"
      placeholder="Add a task for today …"
      bind:value={quick}
      onkeydown={(e) => e.key === "Enter" && !e.isComposing && (e.preventDefault(), addQuick())}
    />
    <button class="tb-home-new" title="New task with all fields" aria-label="New task" onclick={() => oncreate({ targetDate: todayKey })}><span use:icon={"plus"}></span>New task</button>
  </div>
  <div class="tb-home-hint">Shortcuts: {shortcuts}.</div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <section
    class="tb-home-section"
    class:tb-drop-over={overToday}
    ondragover={(e) => {
      if (!canDropOnToday()) return;
      e.preventDefault();
      overToday = true;
    }}
    ondragleave={(e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) overToday = false;
    }}
    ondrop={dropOnToday}
  >
    <div class="tb-home-section-head"><h3>Today ({home.today.length})</h3></div>
    {#each home.today as task (task.id)}
      <HomeTask {task} {store} {onopen} pending={pendingIds.has(task.id)} postpone={() => moveToTomorrow(task.id)} />
    {:else}
      <div class="tb-home-empty">
        {total > 0 ? "All done for today. Nice work!" : "Nothing planned for today. Add a task above or pull one from your backlog below."}
      </div>
    {/each}
  </section>

  <section class="tb-home-section">
    <div class="tb-home-section-head">
      <h3>Done today ({home.doneToday.length})</h3>
      <div class="tb-home-progress" title="{home.doneToday.length} of {total} done today">
        <span>{home.doneToday.length} / {total} done</span>
        <div class="tb-home-bar"><div class="tb-home-bar-fill" style="width: {percent}%"></div></div>
      </div>
    </div>
    {#each home.doneToday as task (task.id)}
      <HomeTask {task} {store} {onopen} pending={pendingIds.has(task.id)} />
    {:else}
      <div class="tb-home-empty">Nothing done yet today.</div>
    {/each}
  </section>
  </div>

  {#if sideOpen}
  <aside class="tb-home-side">
  {#if home.overdue.length > 0}
    <section class="tb-home-section">
      <div class="tb-home-section-head">
        <h3 class="is-overdue">Overdue ({home.overdueAll.length})</h3>
        <button class="tb-link" onclick={allToToday}>Move all to today</button>
      </div>
      {#each overdueShown as task (task.id)}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div draggable="true" ondragstart={(e) => startDrag(e, task.id, "overdue")} ondragend={endDrag}>
          <HomeTask notes={false} {task} {store} {onopen} pending={pendingIds.has(task.id)} />
        </div>
      {/each}
      {#if home.overdueAll.length > OVERDUE_LIMIT}
        <div class="tb-home-more">
          {showAllOverdue ? `Showing all ${home.overdueAll.length}.` : `Showing the ${OVERDUE_LIMIT} most recent of ${home.overdueAll.length}.`}
          <button class="tb-link" onclick={() => (showAllOverdue = !showAllOverdue)}>{showAllOverdue ? "Show fewer" : "Show all"}</button>
        </div>
      {/if}
    </section>
  {/if}

  {#if home.tomorrow.length > 0}
    <section class="tb-home-section">
      <div class="tb-home-section-head">
        <h3>Tomorrow ({home.tomorrow.length})</h3>
      </div>
      {#each home.tomorrow as task (task.id)}
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div draggable="true" ondragstart={(e) => startDrag(e, task.id, "tomorrow")} ondragend={endDrag}>
          <HomeTask notes={false} {task} {store} {onopen} pending={pendingIds.has(task.id)} />
        </div>
      {/each}
    </section>
  {/if}

  {#if home.alsoInProgress.length > 0}
    <section class="tb-home-section">
      <div class="tb-home-section-head"><h3>Also in progress ({home.alsoInProgress.length})</h3></div>
      {#each home.alsoInProgress as task (task.id)}
        <HomeTask notes={false} {task} {store} {onopen} pending={pendingIds.has(task.id)} action={{ label: "Today", run: () => moveToToday(task.id) }} />
      {/each}
    </section>
  {/if}

  {#if home.suggestions.length > 0}
    <section class="tb-home-section">
      <div class="tb-home-section-head"><h3>From your backlog</h3></div>
      {#each home.suggestions as task (task.id)}
        <HomeTask notes={false} {task} {store} {onopen} pending={pendingIds.has(task.id)} action={{ label: "Today", run: () => moveToToday(task.id) }} postpone={() => moveToTomorrow(task.id)} />
      {/each}
    </section>
  {/if}
  </aside>
  {/if}
  </div>
</div>
