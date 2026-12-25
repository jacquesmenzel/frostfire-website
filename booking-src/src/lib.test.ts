import { expect, it } from "vitest";
import { type Booking, type Day, EMPTY, addressOk, dayName, digits, ready, suggest, whenOk } from "./lib";
const w = (...ids: any[]) => ids.map((id) => ({ id, label: id })), D = (date: string, ...ids: any[]): Day => ({ date, windows: w(...ids), maintenance: true });
const days = [D("2026-12-28"), D("2026-12-29", "EVENING"), D("2026-12-30", "MORNING", "AFTERNOON"), D("2026-12-31", "MORNING")];
it("suggests what they asked for, then the next open time", () => {
  expect(suggest(days, "today", "2026-12-28").map((p) => p.date)).toEqual(["2026-12-29", "2026-12-30", "2026-12-30"]);
  expect(suggest(days, "week", "2026-12-28").map((p) => p.date)).toEqual(["2026-12-29", "2026-12-30", "2026-12-31"]); expect(suggest([], "week")).toEqual([]);
});
it("maintenance needs three different days", () => {
  const b = (dates: string[]): Booking => ({ ...EMPTY, need: "maintenance", days: dates.map((date) => ({ date, window: "MORNING" })) });
  expect([whenOk(b(["a", "b"])), whenOk(b(["a", "a", "b"])), whenOk(b(["a", "b", "c"]))]).toEqual([false, false, true]);
});
it("nothing is booked half filled in", () => {
  const b: Booking = { ...EMPTY, phone: "9195550142", pass: "x", need: "estimate", system: "heat_pump", slot: { date: "2026-12-30", window: "MORNING" }, name: "Dana Whitfield", street: "118 Old Mill Rd", city: "Garner", zip: "27529" };
  expect(ready(b)).toBe(true); for (const p of [{ system: null }, { slot: null }, { name: "Dana" }, { zip: "275" }, { street: "Old Mill" }, { pass: "" }]) expect(ready({ ...b, ...p })).toBe(false);
});
it("small things", () => { expect([digits("+1 (919) 555-0142 x9"), dayName("2026-12-29", "2026-12-28"), dayName("2027-01-05", "2026-12-28"), addressOk({ street: "12 A St", city: "Apex", zip: "27502" })]).toEqual(["9195550142", "Tomorrow", "Tue, Jan 5", true]); });
