import { Building2, Check, Clock, Home as House, Phone, ShieldCheck, Star } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { createRoot } from "react-dom/client";

import * as api from "./api";
import { Commercial } from "./Commercial";
import { Home, times } from "./Home";
import { type Booking, type Business, type Day, EMPTY, EMPTY_BUSINESS, NEEDS, PHONE, TEL, cn, showPhone } from "./lib";
import "./styles.css";

function App() {
  const [business, setBusiness] = useState(() => new URLSearchParams(location.search).get("for") === "business"), [b, setB] = useState<Booking>(EMPTY), [c, setC] = useState<Business>(EMPTY_BUSINESS), [days, setDays] = useState<Day[] | null>(null), [err, setErr] = useState("");
  const load = useCallback(async (pass: string) => { setErr(""); setDays(null); try { setDays(await api.openings(pass)); } catch (e) { setErr((e as Error).message); } }, []);
  const go = (to: boolean) => { setBusiness(to); history.replaceState(null, "", to ? "?for=business" : location.pathname); };
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-header"><div className="mx-auto max-w-5xl px-4 pt-3 pb-5 sm:px-6 sm:pb-7">
        <div className="flex items-center justify-between gap-3">
          <a href="/" className="flex min-w-0 items-center gap-2.5 rounded-xl focus-visible:outline-2 focus-visible:outline-ring"><img src="/images/2026/logo-80.webp" alt="" width={40} height={40} className="size-10 shrink-0" /><span className="min-w-0 leading-tight"><span className="block truncate font-display text-lg font-bold">Frost Fire</span><span className="block truncate text-xs text-muted-foreground">Heating And Cooling</span></span></a>
          <a href={TEL} data-track="call" className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full border bg-card px-3.5 text-sm font-semibold hover:border-primary focus-visible:outline-2 focus-visible:outline-ring"><Phone className="size-4" aria-hidden />{PHONE}</a></div>
        <div role="group" aria-label="Who is this visit for" className="mt-4 grid grid-cols-2 gap-2"><Tab on={!business} onClick={() => go(false)} icon={<House className="size-5" aria-hidden />} title="Residential" blurb="Home heating & cooling" /><Tab on={business} onClick={() => go(true)} icon={<Building2 className="size-5" aria-hidden />} title="Commercial" blurb="Business & offices" warm /></div>
        <h1 className="mt-5 text-[2rem] leading-[1.05] font-extrabold sm:text-5xl">{business ? "Commercial service, without the wait." : "Book your visit on our live calendar."}</h1>
        <p className="mt-2 text-muted-foreground">{business ? "Rooftop units, walk-in coolers and freezers, refrigeration. Open 24/7." : "Schedule it yourself in about a minute."}</p>
      </div></header>
      <main id="main" className="mx-auto grid max-w-5xl gap-8 px-4 pt-6 pb-28 sm:px-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-10">
        <div className="min-w-0">{business ? <Commercial c={c} set={(p) => setC((x) => ({ ...x, ...p }))} /> : <Home b={b} set={(p) => setB((x) => ({ ...x, ...p }))} days={days} load={load} calendarError={err} />}</div>
        <aside className="lg:sticky lg:top-6 lg:self-start">{!business && <div className="hidden lg:block"><Ticket b={b} /></div>}
          <ul className="grid gap-3 border-t pt-5 text-sm text-muted-foreground sm:grid-cols-3 lg:mt-5 lg:grid-cols-1 lg:border-0 lg:pt-0"><Fact I={Star}>4.8 stars from 69 Google reviews</Fact><Fact I={Clock}>Open 24/7</Fact><Fact I={ShieldCheck}>Licensed and insured in NC</Fact></ul></aside>
      </main>
    </div>
  );
}
const Tab = ({ on, onClick, icon, title, blurb, warm = false }: { on: boolean; onClick: () => void; icon: ReactNode; title: string; blurb: string; warm?: boolean }) => (
  <button type="button" aria-pressed={on} onClick={onClick} className={cn("relative grid min-h-[4.75rem] cursor-pointer grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-2xl border-2 px-2 py-2 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:gap-3 sm:px-3", warm ? "bg-cream" : "bg-tint", on ? (warm ? "border-flame" : "border-primary") : "border-border hover:border-line-strong")}>
    <span className={cn("grid size-10 shrink-0 place-items-center rounded-full text-primary-foreground", warm ? "bg-flame" : "bg-primary")}>{icon}</span>
    <span className="min-w-0 leading-tight"><span className="block font-display text-[1.0625rem] font-bold sm:text-xl">{title}</span><span className="mt-0.5 block text-xs text-muted-foreground sm:text-sm">{blurb}</span></span>
    {on && <span className={cn("absolute -top-2 -right-1.5 grid size-5 place-items-center rounded-full text-primary-foreground", warm ? "bg-flame" : "bg-primary")}><Check className="size-3" strokeWidth={3} aria-hidden /></span>}
  </button>
);
const Fact = ({ I, children }: { I: typeof Star; children: ReactNode }) => <li className="flex items-center gap-2"><I className="size-4 shrink-0 text-primary" aria-hidden />{children}</li>;
function Ticket({ b }: { b: Booking }) {
  const rows: [string, string][] = [["Service", NEEDS.find((n) => n.id === b.need)?.title ?? ""], ["When", times(b).join("\n")], ["Where", [b.street, b.city].filter(Boolean).join(", ")], ["Contact", [b.name, b.phone.length === 10 ? showPhone(b.phone) : ""].filter(Boolean).join("\n")]];
  return <section aria-label="Your visit so far" data-clarity-mask="true" className="overflow-hidden rounded-3xl border bg-card shadow-lift"><div className="h-1.5 bg-primary" /><div className="p-5"><h2 className="text-xl font-bold">Your visit</h2><dl className="mt-3 grid gap-3">{rows.map(([k, v]) => <div key={k}><dt className="text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">{k}</dt><dd className={cn("mt-0.5 whitespace-pre-line break-words", v ? "font-semibold" : "text-muted-foreground")}>{v || "Not yet"}</dd></div>)}</dl></div></section>;
}
createRoot(document.getElementById("book")!).render(<App />);
