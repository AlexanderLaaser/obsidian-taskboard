import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { timeOn } from "../model/range";
import { TaskStore } from "../store";
import { startResize, type Resizing } from "./resize";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const DAYS = ["2027-01-29", "2027-01-30", "2027-01-31", "2027-02-01", "2027-02-02"];

/** A drag on a real store; the x position is the index in DAYS, anything else is outside of all days. */
function drag(edge: "start" | "end", due: object) {
  const save = vi.fn(async () => {});
  const local = { id: "local", kind: "local", vault: "v", adapter: { save } };
  const store = new TaskStore({ thisVault: () => "v", route: () => local } as never);
  const { id } = store.create({ title: "Trip", ...due });
  const update = vi.spyOn(store, "update");

  const active = new Set<unknown>();
  const doc = new (class extends EventTarget {
    addEventListener(...args: Parameters<EventTarget["addEventListener"]>) {
      active.add(args[1]);
      super.addEventListener(...args);
    }
    removeEventListener(...args: Parameters<EventTarget["removeEventListener"]>) {
      active.delete(args[1]);
      // Node 22 ignores a boolean `capture` here and would keep the listener; browsers do not.
      super.removeEventListener(args[0], args[1], { capture: args[2] === true });
    }
    elementFromPoint = (x: number) => cells[x] ?? null;
  })();
  const cells = DAYS.map((day) => {
    const cell = { dataset: { day }, style: { minHeight: "" }, closest: () => cell, getBoundingClientRect: () => ({ height: 40 }) };
    return cell;
  });
  const root = { ownerDocument: doc, querySelectorAll: () => cells, contains: (el: never) => cells.includes(el), setPointerCapture: vi.fn() };
  const fire = (type: string, props: object = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, ...props });
    doc.dispatchEvent(event);
    return event;
  };
  let preview: Resizing | null = null;
  const cancel = startResize(Object.assign(new Event("pointerdown"), { pointerId: 1 }) as never, root as never, store, id, edge, (p) => (preview = p));
  return {
    store, id, update, active, root, cells, cancel, fire, save,
    preview: () => preview,
    move: (x: number, pointerId = 1) => fire("pointermove", { clientX: x, clientY: 0, pointerId }),
    shown: () => [...store.scheduledByDay(DAYS, preview ?? undefined)].map(([day, [task]]) => `${day.slice(5)} ${timeOn(task, day)}`.trim()),
  };
}

const TRIP = { targetDate: "2027-01-30", targetTime: "13:00", targetEndDate: "2027-01-31", targetEndTime: "09:00" };

it("previews the days and times while dragging, and saves once on release", async () => {
  const d = drag("end", TRIP);
  await d.store.whenIdle();
  d.save.mockClear();
  expect(d.preview()).toEqual({ id: d.id });
  d.move(4);
  expect(d.shown()).toEqual(["01-30 13:00", "01-31", "02-01", "02-02 → 09:00"]);
  d.move(3);
  expect(d.shown()).toEqual(["01-30 13:00", "01-31", "02-01 → 09:00"]);
  d.move(99); // outside of all days
  d.move(0, 2); // another finger
  d.fire("pointerup", { pointerId: 2 });
  expect(d.update).not.toHaveBeenCalled();
  d.fire("pointerup");
  await d.store.whenIdle();
  expect(d.update.mock.calls).toEqual([[d.id, { targetDate: "2027-01-30", targetEndDate: "2027-02-01", targetEndTime: "09:00" }]]);
  expect(d.save).toHaveBeenCalledTimes(1);
  expect(d.preview()).toBeNull();
});

it("goes on when the preview removes the card with the handle", () => {
  const d = drag("start", TRIP);
  expect(d.root.setPointerCapture).toHaveBeenCalledWith(1);
  d.move(4);
  expect(d.shown()).toEqual(["01-31 13:00"]);
  expect(d.cells[1].style.minHeight).toBe("40px");
  d.move(0);
  expect(d.shown()).toEqual(["01-29 13:00", "01-30", "01-31 → 09:00"]);
  d.fire("pointerup");
  expect(d.store.get(d.id)).toMatchObject({ ...TRIP, targetDate: "2027-01-29" });
  expect(d.cells[1].style.minHeight).toBe("");
});

it("saves nothing when nothing changed", () => {
  const d = drag("end", TRIP);
  d.move(4);
  d.move(2);
  d.fire("pointerup");
  expect(d.update).not.toHaveBeenCalled();
});

it("cancels on Escape, pointercancel and unmount, without listeners left", () => {
  for (const stop of [
    (d: ReturnType<typeof drag>) => expect(d.fire("keydown", { key: "Escape" }).defaultPrevented).toBe(true),
    (d: ReturnType<typeof drag>) => d.fire("pointercancel"),
    (d: ReturnType<typeof drag>) => d.cancel(),
  ]) {
    const d = drag("end", TRIP);
    d.move(4);
    d.fire("keydown", { key: "a" });
    expect(d.active.size).toBe(4);
    stop(d);
    expect(d.active.size).toBe(0);
    d.fire("pointerup");
    expect(d.update).not.toHaveBeenCalled();
    expect([d.preview(), d.cells[0].style.minHeight]).toEqual([null, ""]);
  }
});

it("swallows only the click that follows the release", () => {
  const d = drag("end", TRIP);
  d.fire("pointerup");
  expect(d.fire("click").defaultPrevented).toBe(true);
  vi.advanceTimersByTime(50);
  expect(d.fire("click").defaultPrevented).toBe(false);
  expect(d.active.size).toBe(0);
});
