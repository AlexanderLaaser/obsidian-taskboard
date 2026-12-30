import { Scope, setIcon, type Modal } from "obsidian";
import { addDays, addMonths, isSameDay, monthGrid, parseKey, toKey, weekDays } from "../model/dates";

/** One part of the due field; `save` stores what is in the input. */
export interface WhenField {
  input: HTMLInputElement;
  save: () => void;
}

export interface WhenPopup {
  /** Moves the keyboard focus to the calendar. */
  focus: () => void;
  /** Shows the current values of the fields. */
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

/** Calendar and time selection in one popup below the due field. `time` is null when the feature is off. */
export function openWhenPopup(modal: Modal, anchor: HTMLElement, opener: HTMLElement, date: WhenField, time: WhenField | null, onClose: () => void): WhenPopup {
  const doc = anchor.ownerDocument;
  const win = doc.defaultView ?? window;
  // In the body like Obsidian's own suggestion lists: the dialog would clip it.
  const popup = doc.body.createDiv({ cls: "tb-when-popup", attr: { role: "dialog", "aria-labelledby": "tb-when-month" } });

  const calendar = popup.createDiv({ cls: "tb-when-calendar" });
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

  /** The day the keyboard is on; its month is the one shown. */
  let cursor = new Date();
  let cursorEl: HTMLElement | null = null;
  let shownDate = "";

  const place = () => {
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
    month.setText(cursor.toLocaleDateString("en-GB", { month: "long", year: "numeric" }));
    grid.empty();
    for (const day of weekDays(cursor)) grid.createSpan({ cls: "tb-when-weekday", text: day.toLocaleDateString("en-GB", { weekday: "short" }) });
    for (const day of monthGrid(cursor).flat()) {
      const key = toKey(day);
      const button = grid.createEl("button", {
        cls: "tb-when-day",
        attr: {
          type: "button",
          "aria-pressed": String(key === date.input.value),
          "aria-current": isSameDay(day, today) ? "date" : "false",
          tabindex: isSameDay(day, cursor) ? "0" : "-1",
        },
      });
      // No aria-label: Obsidian would show it as a tooltip over the days below.
      button.createSpan({ text: String(day.getDate()), attr: { "aria-hidden": "true" } });
      button.createSpan({ cls: "tb-sr-only", text: day.toLocaleDateString("en-GB", { dateStyle: "full" }) });
      if (day.getMonth() !== cursor.getMonth()) button.addClass("is-muted");
      if (isSameDay(day, cursor)) cursorEl = button;
      button.addEventListener("click", () => {
        date.input.value = key;
        date.save();
      });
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
  if (time) {
    const times = popup.createDiv({ cls: "tb-when-times" });
    const fill = (select: HTMLSelectElement, values: string[]) => {
      select.empty();
      for (const value of values) select.createEl("option", { value, text: value });
    };
    const list = (label: string) => {
      const select = times.createEl("select", { attr: { size: String(ROWS), "aria-label": label } });
      select.addEventListener("change", () => {
        time.input.value = `${hour.value}:${minute.value || "00"}`;
        time.save();
      });
      return select;
    };
    const hour = list("Hour");
    fill(hour, HOURS);
    const minute = list("Minute");
    showTime = () => {
      const [h, m = ""] = time.input.value.split(":");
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

  const refresh = () => {
    if (date.input.value !== shownDate) {
      shownDate = date.input.value;
      if (shownDate !== "") cursor = parseKey(shownDate);
    }
    showTime();
    renderMonth();
  };

  const onOutside = (e: Event) => {
    const target = e.target as Node;
    if (popup.contains(target) || anchor.contains(target)) return;
    close();
    // Tab past the end of the popup must not land in the app behind the dialog.
    if (e.type === "focusin" && !modal.modalEl.contains(target)) opener.focus();
  };
  // An own scope on top of the dialog's one, so Escape does not reach the dialog.
  const scope = new Scope(modal.scope);
  scope.register([], "Escape", () => {
    close();
    opener.focus();
    return false;
  });
  const close = () => {
    doc.removeEventListener("pointerdown", onOutside, true);
    doc.removeEventListener("focusin", onOutside, true);
    win.removeEventListener("resize", place);
    modal.app.keymap.popScope(scope);
    popup.remove();
    onClose();
  };

  doc.addEventListener("pointerdown", onOutside, true);
  doc.addEventListener("focusin", onOutside, true);
  win.addEventListener("resize", place);
  modal.app.keymap.pushScope(scope);
  refresh();
  scrollToHour();
  return { focus: () => cursorEl?.focus(), refresh, close };
}
