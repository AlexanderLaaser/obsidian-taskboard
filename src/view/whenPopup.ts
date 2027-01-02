import { Platform, Scope, setIcon, type Modal } from "obsidian";
import { addDays, addMonths, isSameDay, monthGrid, parseKey, toKey, weekDays } from "../model/dates";
import { isDay, isTime, ordered, withEnd, withTimes, type DueRange } from "../model/range";

/** The due date the popup edits; `set` only ever gets ranges in the right order. */
export interface WhenValue {
  get: () => DueRange;
  set: (range: DueRange) => void;
}

export interface WhenPopup {
  /** Moves the keyboard focus to the calendar. */
  focus: () => void;
  /** Shows the current value. */
  refresh: () => void;
  close: () => void;
}

const MARGIN = 8;
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
/** Every ten minutes plus the quarters; other minutes are typed into the field. */
const MINUTES = ["00", "10", "15", "20", "30", "40", "45", "50"];
/** Rows of the time lists; the hours start at 08, so 08 to 17 are in view. */
const ROWS = 10;
const FIRST_HOUR = 8;
const DAY_STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** Below the anchor, above it when there is no room, and always inside the window. */
export function popupPosition(
  anchor: { left: number; top: number; bottom: number },
  size: { width: number; height: number },
  view: { width: number; height: number },
): { left: number; top: number } {
  const maxTop = view.height - size.height - MARGIN;
  const above = anchor.top - size.height - 4;
  const top = anchor.bottom + 4 <= maxTop || above < MARGIN ? Math.min(anchor.bottom + 4, maxTop) : above;
  return {
    left: Math.max(MARGIN, Math.min(anchor.left, view.width - size.width - MARGIN)),
    top: Math.max(MARGIN, top),
  };
}

/**
 * Start, optional end and times in one popup below the due field, or in a sheet at the bottom of the screen on phones.
 * Without `withTime` (feature switched off) there is nothing about times, and stored ones stay as they are.
 */
export function openWhenPopup(modal: Modal, anchor: HTMLElement, opener: HTMLElement, value: WhenValue, withTime: boolean, onClose: () => void): WhenPopup {
  const doc = anchor.ownerDocument;
  const win = doc.defaultView ?? window;
  const sheet = Platform.isPhone;
  // In the body like Obsidian's own suggestion lists: the dialog would clip it.
  const backdrop = sheet ? doc.body.createDiv({ cls: "tb-when-backdrop" }) : null;
  const popup = (backdrop ?? doc.body).createDiv({
    cls: sheet ? "tb-when-popup is-sheet" : "tb-when-popup",
    attr: { role: "dialog", "aria-modal": String(sheet), "aria-labelledby": "tb-when-title" },
  });
  // Tab past either end of the popup lands on one of these, and goes back to the row.
  const addEdge = () => popup.createDiv({ cls: "tb-sr-only tb-when-edge", attr: { tabindex: "0" } }).addEventListener("focus", () => dismiss());
  addEdge();
  const head = popup.createDiv({ cls: sheet ? "tb-when-head" : "tb-sr-only" });
  head.createSpan({ text: "Date", attr: { id: "tb-when-title" } });
  if (sheet) head.createEl("button", { cls: "tb-when-done", text: "Done", attr: { type: "button" } }).addEventListener("click", () => dismiss());

  const main = popup.createDiv({ cls: "tb-when-main" });

  /** The field that the calendar and the time lists set. */
  let active: "start" | "end" = "start";
  const dateKey = () => (active === "start" ? "targetDate" : "targetEndDate");
  const timeKey = () => (active === "start" ? "targetTime" : "targetEndTime");

  const save = (next: DueRange) => {
    const range = ordered(next, withTime);
    // The value just chosen is now in the other field, and stays the active one.
    const swapped = range !== next;
    if (swapped) active = active === "start" ? "end" : "start";
    value.set(range);
    refresh();
    if (!swapped) return;
    // Typing goes on in the same field that the calendar sets. Nothing to do when the focus is leaving or elsewhere.
    const [from, to] = active === "start" ? [end, start] : [start, end];
    if (doc.activeElement === from.date) to.date.focus();
    else if (from.time && doc.activeElement === from.time) to.time?.focus();
  };
  /** Takes over typed values; an incomplete one is replaced by the stored value. */
  const commit = () => {
    const old = value.get();
    const next = {
      targetDate: isDay(start.date.value) ? start.date.value : old.targetDate,
      targetTime: start.time && isTime(start.time.value) ? start.time.value : old.targetTime,
      targetEndDate: isDay(end.date.value) ? end.date.value : old.targetEndDate,
      targetEndTime: end.time && isTime(end.time.value) ? end.time.value : old.targetEndTime,
    };
    if ((Object.keys(next) as (keyof DueRange)[]).some((key) => next[key] !== old[key])) save(next);
    else showFields();
  };
  /** Commits first: leaving a typed field renders the days again, and the focus would go to a removed one. */
  const focusCalendar = () => {
    commit();
    cursorEl?.focus();
  };
  const change = (edit: (range: DueRange) => DueRange) => {
    commit();
    save(edit(value.get()));
  };

  const fields = main.createDiv({ cls: "tb-when-fields" });
  const field = (side: "start" | "end", name: string) => {
    const el = fields.createDiv({ cls: "tb-when-field" });
    const activate = () => {
      if (active === side) return;
      active = side;
      refresh();
    };
    el.addEventListener("focusin", activate);
    el.addEventListener("click", activate);
    const part = (type: "date" | "time") => {
      // On mobile a date input would open the system picker, so the date is plain text there; tablets have the lists for the time.
      const readOnly = Platform.isMobile && !(type === "time" && sheet);
      const input = el.createEl("input", {
        type: readOnly ? "text" : type,
        attr: { "aria-label": `${name} ${type}`, ...(readOnly ? { readonly: "", placeholder: "Empty" } : type === "date" ? { max: "9999-12-31" } : {}) },
      });
      input.addEventListener("blur", commit);
      // preventDefault keeps the browser's own picker closed.
      if (!sheet) input.addEventListener("click", (e) => e.preventDefault());
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") commit();
        // The keys that open the browser's picker
        else if (!sheet && (e.key === " " || e.key === "F4" || (e.altKey && e.key === "ArrowDown"))) focusCalendar();
        else return;
        e.preventDefault();
      });
      return input;
    };
    return { el, date: part("date"), time: withTime ? part("time") : null };
  };
  const start = field("start", "Start");
  const end = field("end", "End");

  const showFields = () => {
    const range = value.get();
    const hasTime = range.targetTime !== "" || range.targetEndTime !== "";
    const show = ({ el, date, time }: typeof start, side: typeof active, day: string, at: string) => {
      el.toggleClass("is-active", active === side);
      date.value = Platform.isMobile && isDay(day) ? parseKey(day).toLocaleDateString("en-GB", { dateStyle: "medium" }) : day;
      if (!time) return;
      time.value = at;
      time.toggle(hasTime);
    };
    show(start, "start", range.targetDate, range.targetTime);
    show(end, "end", range.targetEndDate, range.targetEndTime);
    end.el.toggle(range.targetEndDate !== "");
    endSwitch.checked = range.targetEndDate !== "";
    if (timeSwitch) timeSwitch.checked = hasTime;
  };

  const calendar = main.createDiv({ cls: "tb-when-calendar", attr: { role: "group", "aria-labelledby": "tb-when-target" } });
  const target = calendar.createSpan({ cls: "tb-sr-only", attr: { id: "tb-when-target" } });
  const nav = calendar.createDiv({ cls: "tb-when-nav" });
  const navButton = (icon: string, name: string, months: number) => {
    const button = nav.createEl("button", { cls: "clickable-icon", attr: { type: "button", "aria-label": name } });
    setIcon(button, icon);
    button.addEventListener("click", () => {
      cursor = addMonths(cursor, months);
      renderMonth();
    });
  };
  navButton("chevron-left", "Previous month", -1);
  const month = nav.createSpan({ cls: "tb-when-month", attr: { id: "tb-when-month", "aria-live": "polite" } });
  navButton("chevron-right", "Next month", 1);
  const grid = calendar.createDiv({ cls: "tb-when-grid" });

  const switches = main.createDiv({ cls: "tb-when-switches" });
  const addSwitch = (name: string, toggle: (on: boolean) => void) => {
    const label = switches.createEl("label", { cls: "tb-when-switch" });
    label.createSpan({ text: name });
    const input = label.createEl("input", { type: "checkbox", attr: { role: "switch" } });
    input.addEventListener("change", () => toggle(input.checked));
    return input;
  };
  const endSwitch = addSwitch("End date", (on) => {
    change((r) => (on ? withEnd(r, toKey(new Date()), withTime) : { ...r, targetEndDate: "", targetEndTime: "" }));
    active = on ? "end" : "start";
    refresh();
  });
  const timeSwitch = withTime
    ? addSwitch("Include time", (on) => change((r) => (on ? withTimes(r) : { ...r, targetTime: "", targetEndTime: "" })))
    : null;

  /** The day the keyboard is on; its month is the one shown. */
  let cursor = new Date();
  let cursorEl: HTMLElement | null = null;
  let shownDate = "";

  const place = () => {
    if (sheet) return;
    const { left, top } = popupPosition(
      anchor.getBoundingClientRect(),
      { width: popup.offsetWidth, height: popup.offsetHeight },
      { width: win.innerWidth, height: win.innerHeight },
    );
    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
  };

  const renderMonth = () => {
    const hadFocus = grid.contains(doc.activeElement);
    const today = new Date();
    const { targetDate: first, targetEndDate: last } = value.get();
    month.setText(cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" }));
    grid.empty();
    for (const day of weekDays(cursor)) grid.createSpan({ cls: "tb-when-weekday", text: day.toLocaleDateString("en-GB", { weekday: "short" }) });
    for (const day of monthGrid(cursor).flat()) {
      const key = toKey(day);
      const inRange = last !== "" && first <= key && key <= last;
      const role = !inRange ? "" : first === last ? ", start and end" : key === first ? ", start" : key === last ? ", end" : ", in range";
      const button = grid.createEl("button", {
        cls: "tb-when-day",
        attr: {
          type: "button",
          "aria-pressed": String(key === first || key === last),
          "aria-current": isSameDay(day, today) ? "date" : "false",
          tabindex: isSameDay(day, cursor) ? "0" : "-1",
        },
      });
      // No aria-label: Obsidian would show it as a tooltip over the days below.
      button.createSpan({ text: String(day.getDate()), attr: { "aria-hidden": "true" } });
      button.createSpan({ cls: "tb-sr-only", text: day.toLocaleDateString("en-GB", { dateStyle: "full" }) + role });
      if (day.getMonth() !== cursor.getMonth()) button.addClass("is-muted");
      if (inRange) button.addClass("is-in-range");
      if (inRange && key === first) button.addClass("is-start");
      if (inRange && key === last) button.addClass("is-end");
      if (isSameDay(day, cursor)) cursorEl = button;
      button.addEventListener("click", () => change((r) => ({ ...r, [dateKey()]: key })));
    }
    if (hadFocus) cursorEl?.focus();
    place();
  };
  grid.addEventListener("keydown", (e) => {
    const step = DAY_STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    cursor = addDays(cursor, step);
    renderMonth();
  });

  let showTime = () => {};
  let scrollToHour = () => {};
  if (withTime && !sheet) {
    const times = popup.createDiv({ cls: "tb-when-times" });
    /** Keeps the options that stay: a click on one can leave a typed field, and is lost when its option is replaced. */
    const fill = (select: HTMLSelectElement, values: string[]) => {
      for (const option of Array.from(select.options)) if (!values.includes(option.value)) option.remove();
      values.forEach((value, i) => {
        if (select.options[i]?.value !== value) select.insertBefore(select.createEl("option", { value, text: value }), select.options[i]);
      });
    };
    const list = (label: string) => {
      const select = times.createEl("select", { attr: { size: String(ROWS), "aria-label": label } });
      select.addEventListener("change", () => {
        const time = `${hour.value}:${minute.value || "00"}`; // read first: `change` shows the stored time again
        change((r) => withTimes({ ...r, [timeKey()]: time }));
      });
      return select;
    };
    const hour = list("Hour");
    fill(hour, HOURS);
    const minute = list("Minute");
    showTime = () => {
      const [h, m = ""] = value.get()[timeKey()].split(":");
      hour.value = h;
      fill(minute, m === "" || MINUTES.includes(m) ? MINUTES : [...MINUTES, m].sort());
      minute.value = m;
      minute.disabled = h === ""; // minutes alone are no time
    };
    scrollToHour = () => {
      const h = Number(hour.value || FIRST_HOUR);
      const first = h < FIRST_HOUR || h >= FIRST_HOUR + ROWS ? h : FIRST_HOUR;
      hour.scrollTop = hour.options[first].offsetTop - hour.options[0].offsetTop;
    };
  }

  addEdge();

  const refresh = () => {
    if (value.get().targetEndDate === "") active = "start";
    const date = value.get()[dateKey()];
    if (date !== shownDate) {
      shownDate = date;
      if (isDay(date)) cursor = parseKey(date);
    }
    target.setText(`Choose the ${active} date`);
    showFields();
    showTime();
    renderMonth();
  };

  // Keeps the focus in a typed field until the click: leaving it renders the calendar again, and the click would be lost.
  popup.addEventListener("mousedown", (e) => {
    if ((e.target as Element).closest("button, label")) e.preventDefault();
  });
  const root = backdrop ?? popup;
  const onOutside = (e: Event) => {
    const target = e.target as Node;
    if (root.contains(target) || anchor.contains(target)) return;
    close();
    // Tab past the end of the popup must not land in the app behind the dialog.
    if (e.type === "focusin" && !modal.modalEl.contains(target)) opener.focus();
  };
  const dismiss = () => {
    close();
    opener.focus();
  };
  // On click and not on pointerdown, so the tap does not go through to the dialog below.
  backdrop?.addEventListener("click", (e) => e.target === backdrop && dismiss());
  // An own scope on top of the dialog's one, so Escape does not reach the dialog.
  const scope = new Scope(modal.scope);
  scope.register([], "Escape", () => {
    dismiss();
    return false;
  });
  const close = () => {
    commit();
    doc.removeEventListener("pointerdown", onOutside, true);
    doc.removeEventListener("focusin", onOutside, true);
    win.removeEventListener("resize", place);
    modal.app.keymap.popScope(scope);
    root.remove();
    onClose();
  };

  doc.addEventListener("pointerdown", onOutside, true);
  doc.addEventListener("focusin", onOutside, true);
  win.addEventListener("resize", place);
  modal.app.keymap.pushScope(scope);
  refresh();
  scrollToHour();
  return { focus: focusCalendar, refresh, close };
}
