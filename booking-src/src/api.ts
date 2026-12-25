import type { Booking, Business, Day } from "./lib";
import { PHONE, today } from "./lib";

const HOST = (window as any).FF_BOOKING_API ?? "https://get-forge-flow-api.fly.dev", BASE = `${HOST}/api/v1/public/website/booking`;
export class Problem extends Error { constructor(message: string, public status: number) { super(message); } }
const FAILED = `That didn't go through. Please try again, or call ${PHONE}.`;

async function post<T>(path: string, body: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(`${BASE}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); } catch { throw new Problem(FAILED, 0); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Problem(typeof j?.detail === "string" && r.status < 500 && r.status !== 404 ? j.detail : FAILED, r.status);
  return j as T;
}
/** The site's own visit numbers, so the booking is counted under the ad or page that brought them. */
const context = () => { const a = (window as any).FrostFireAttribution; return a?.getContext ? a.getContext() : { website: "frostfire", session_key: `session-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`, page_url: location.href, page_path: location.pathname, page_title: document.title }; };
export const track = (event: string, extra: Record<string, unknown> = {}) => { try { (window as any).FrostFireAttribution?.trackEvent?.(event, extra); } catch { /* counting never gets in the way */ } };

export const start = (phone: string) => post<{ booking_pass: string; known: boolean }>("start", { phone });
export const matchAddress = (pass: string, typed: string) => post<{ match: { street: string; city: string; zip: string } | null }>("address", { booking_pass: pass, typed }).then((r) => r.match).catch(() => null);
export async function openings(pass: string): Promise<Day[]> { // four weeks, both halves at once
  const next = new Date(`${today()}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 14);
  const [one, two] = await Promise.all([post<{ days: Day[] }>("openings", { booking_pass: pass, days: 14 }), post<{ days: Day[] }>("openings", { booking_pass: pass, start: next.toISOString().slice(0, 10), days: 14 }).catch(() => ({ days: [] as Day[] }))]);
  return [...one.days, ...two.days.filter((d) => d.date > (one.days.at(-1)?.date ?? ""))];
}
type Result = { ok: boolean; status: "booked" | "requested" };
export const book = (b: Booking, hp: string) => post<Result>("book", { booking_pass: b.pass, kind: b.need, context: context(), name: b.name.trim(), street: b.street.trim(), city: b.city.trim(), zip: b.zip.trim(), times: b.need === "maintenance" ? b.days : b.slot ? [b.slot] : [], soon: b.soon, system: b.system, need: b.problem.trim(), note: b.note.trim(), hp });
export const send = (pass: string, c: Business, hp: string) => post<Result>("book", { booking_pass: pass, kind: "commercial", context: context(), name: c.name.trim(), business: c.business.trim(), street: c.street.trim(), city: c.city.trim(), zip: c.zip.trim(), times: [], soon: c.soon, need: c.needs.join(", "), note: c.detail.trim(), hp });
