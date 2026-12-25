import { type ClassValue, clsx } from "clsx";
import { addDays, format, parseISO } from "date-fns";
import { twMerge } from "tailwind-merge";

export const cn = (...x: ClassValue[]) => twMerge(clsx(x));
export const PHONE = "(919) 230-4439", TEL = "tel:9192304439";

export type WindowId = "MORNING" | "AFTERNOON" | "EVENING";
export type Day = { date: string; windows: { id: WindowId; label: string }[]; maintenance: boolean };
export type Pick = { date: string; window: WindowId };
export type Need = "repair" | "maintenance" | "estimate";
export type Soon = "today" | "tomorrow" | "week";
export type System = "gas_furnace" | "heat_pump" | "unknown";
export type Step = "phone" | "need" | "when" | "you" | "review" | "done";

export const LABEL: Record<WindowId, string> = { MORNING: "8 AM to 12 PM", AFTERNOON: "12 to 4 PM", EVENING: "3 to 7 PM" };
export const NEEDS: { id: Need; title: string; blurb: string }[] = [
  { id: "repair", title: "Repair", blurb: "Something is not working right" },
  { id: "maintenance", title: "Maintenance", blurb: "A tune-up before something breaks" },
  { id: "estimate", title: "New system estimate", blurb: "For replacing the full system, not a part" },
];
export const SOON: { id: Soon; title: string; blurb: string }[] = [
  { id: "today", title: "Today", blurb: "I need it today" },
  { id: "tomorrow", title: "By tomorrow", blurb: "Soon, please" },
  { id: "week", title: "This week", blurb: "I'm flexible" },
];
export const SYSTEMS: { id: System; title: string }[] = [{ id: "gas_furnace", title: "Gas furnace" }, { id: "heat_pump", title: "Heat pump" }, { id: "unknown", title: "I don't know" }];
export const MIN_DAYS = 3, MAX_DAYS = 5;

export type Booking = {
  step: Step; back: boolean; phone: string; pass: string; known: boolean; name: string; street: string; city: string; zip: string; filled: boolean;
  need: Need | null; soon: Soon | null; system: System | null; slot: Pick | null; days: Pick[]; problem: string; note: string; result: { status: "booked" | "requested" } | null;
};
export const EMPTY: Booking = { step: "phone", back: false, phone: "", pass: "", known: false, name: "", street: "", city: "", zip: "", filled: false, need: null, soon: null, system: null, slot: null, days: [], problem: "", note: "", result: null };

export type Business = { needs: string[]; detail: string; soon: Soon | null; business: string; name: string; phone: string; street: string; city: string; zip: string; sent: boolean };
export const EMPTY_BUSINESS: Business = { needs: [], detail: "", soon: null, business: "", name: "", phone: "", street: "", city: "", zip: "", sent: false };
export const BUSINESS_NEEDS = ["Walk-in cooler", "Walk-in freezer", "Rooftop unit", "Refrigeration", "No heat", "No cooling", "Something else"];

export const digits = (t: string) => { const d = t.replace(/\D/g, ""); return d.replace(/^1/, "").slice(0, 10); };  // no area code starts with 1
export const showPhone = (d: string) => (d.length <= 3 ? d : d.length <= 6 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`);
export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
export const dayName = (date: string, now = today()) => (date === now ? "Today" : date === format(addDays(parseISO(now), 1), "yyyy-MM-dd") ? "Tomorrow" : format(parseISO(date), "EEE, MMM d"));
export const when = (p: Pick) => `${dayName(p.date)}, ${LABEL[p.window]}`;
export const same = (a: Pick | null, b: Pick | null) => !!a && !!b && a.date === b.date && a.window === b.window;

/** The best three open times for how soon they need us. "This week" gives different days. When the wanted days are full, the next open times follow. */
export function suggest(days: Day[], soon: Soon, now = today()): Pick[] {
  const last = format(addDays(parseISO(now), soon === "today" ? 0 : soon === "tomorrow" ? 1 : 7), "yyyy-MM-dd");
  const all = days.flatMap((d) => d.windows.map((w) => ({ date: d.date, window: w.id }))), near = all.filter((p) => p.date <= last);
  const first = soon === "week" ? near.filter((p, i) => near.findIndex((q) => q.date === p.date) === i) : near;
  return [...first, ...all.filter((p) => !first.includes(p))].slice(0, 3);
}
export const addressOk = (a: { street: string; city: string; zip: string }) => /^\d+[A-Za-z]?\s+\S/.test(a.street.trim()) && a.city.trim().length > 1 && /^\d{5}$/.test(a.zip.trim());
export const nameOk = (n: string) => n.trim().split(/\s+/).filter((w) => w.length > 0).length >= 2;
export const whenOk = (b: Booking) => (b.need === "repair" ? !!b.soon && !!b.slot : b.need === "estimate" ? !!b.system && !!b.slot : b.need === "maintenance" ? new Set(b.days.map((d) => d.date)).size >= MIN_DAYS : false);
export const youOk = (b: Booking) => nameOk(b.name) && addressOk(b);
export const ready = (b: Booking) => b.phone.length === 10 && !!b.pass && whenOk(b) && youOk(b);
export const businessOk = (c: Business) => c.needs.length > 0 && !!c.soon && c.business.trim().length > 1 && nameOk(c.name) && c.phone.length === 10 && addressOk(c);
