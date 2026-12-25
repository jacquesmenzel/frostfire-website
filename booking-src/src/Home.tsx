import { CalendarCheck, Check, ChevronRight, ClipboardList, MapPin, Pencil, Phone, Sparkles, Wrench } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

import * as api from "./api";
import { DaysPicker, LiveCalendar } from "./Calendar";
import { type Booking, type Day, type Need, type Step, EMPTY, LABEL, MIN_DAYS, NEEDS, PHONE, SOON, SYSTEMS, TEL, cn, dayName, digits, ready, same, showPhone, suggest, when, whenOk, youOk } from "./lib";
import { Choice, Cta, DoneMark, Field, Oops, Pills, SoonCards, StepHead, fieldClass, focus } from "./ui";

type P = { b: Booking; set: (p: Partial<Booking>) => void; days: Day[] | null; load: (pass: string) => Promise<void>; calendarError: string };
const ORDER: Step[] = ["phone", "need", "when", "you", "review"], ICONS: Record<Need, typeof Wrench> = { repair: Wrench, maintenance: CalendarCheck, estimate: ClipboardList };
const first = (b: Booking) => b.name.trim().split(/\s+/)[0] ?? "";
export const times = (b: Booking) => b.need === "maintenance" ? [...new Set(b.days.map((d) => d.date))].map((d) => `${dayName(d)}, ${b.days.filter((x) => x.date === d).map((x) => LABEL[x.window]).join(" or ")}`) : b.slot ? [when(b.slot)] : [];

export function Home(p: P) {
  const { b } = p, box = useRef<HTMLDivElement>(null), begun = useRef(false), done = b.step === "done" ? 100 : ((ORDER.indexOf(b.step) + 1) / ORDER.length) * 100;
  useEffect(() => { if (!begun.current) { begun.current = true; return; } const el = box.current; if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: "start" }); el?.querySelector<HTMLElement>("[data-step-title]")?.focus({ preventScroll: true }); api.track("booking_step", { cta_type: b.step }); }, [b.step]);
  const S = { phone: PhoneStep, need: NeedStep, when: WhenStep, you: YouStep, review: ReviewStep, done: DoneStep }[b.step];
  return (
    <div ref={box} className="scroll-mt-4">
      <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-sand" role="progressbar" aria-label="Booking progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(done)}><div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${done}%` }} /></div>
      <div key={b.step} className="animate-in duration-300 fade-in slide-in-from-bottom-2"><S {...p} /></div>
    </div>
  );
}

function PhoneStep({ b, set, load }: P) {
  const [busy, setBusy] = useState(false), [oops, setOops] = useState(""), ok = b.phone.length === 10;
  const next = async () => {
    if (busy) return; if (!ok) { setOops("Enter your 10-digit mobile number."); document.getElementById("phone")?.focus(); return; } setBusy(true); setOops("");
    try { const r = await api.start(b.phone); void load(r.booking_pass); set({ pass: r.booking_pass, known: r.known, step: b.back && ready({ ...b, pass: r.booking_pass }) ? "review" : "need", back: false }); } catch (e) { setOops((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void next(); }}>
      <StepHead eyebrow="Step 1 of 5" title="What's the best number to reach you?" sub="We text your confirmation here. If we've been to your home before, this makes the rest faster." {...(b.back ? { onBack: () => set({ step: "review" }) } : {})} />
      <label htmlFor="phone" className="sr-only">Mobile number</label>
      <div className="relative"><Phone className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <input id="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="(919) 555-0100" value={showPhone(b.phone)} onChange={(e) => set({ phone: digits(e.target.value) })} className={cn(fieldClass, "h-16 pl-12 font-display text-2xl font-bold tracking-wide")} />
        {ok && <span className="pop-in absolute top-1/2 right-4 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-success text-primary-foreground"><Check className="size-4" aria-hidden /></span>}</div>
      <Oops>{oops}</Oops>
      <Cta type="submit" disabled={busy} className="mt-4">{busy ? "One moment" : "Continue"}{!busy && <ChevronRight className="size-5" aria-hidden />}</Cta>
    </form>
  );
}

function NeedStep({ b, set }: P) {
  const choose = (need: Need) => { const reset = need === b.need ? {} : { need, soon: null, slot: null, days: [], system: null }, after = { ...b, ...reset }; set({ ...reset, step: b.back && ready(after) ? "review" : "when" }); };
  return (
    <div>
      {b.known && !b.back && <p className="mb-4 flex w-fit items-center gap-1.5 rounded-full bg-night px-3.5 py-2 text-sm font-semibold text-on-night"><Sparkles className="size-4 text-flame-soft" aria-hidden />Welcome back. Good to hear from you again.</p>}
      <StepHead eyebrow="Step 2 of 5" title="What can we do for you?" onBack={() => set({ step: b.back ? "review" : "phone" })} />
      <div className="grid gap-3">{NEEDS.map((n) => { const I = ICONS[n.id]; return <Choice key={n.id} picked={b.need === n.id} onClick={() => choose(n.id)} icon={<I className="size-5" aria-hidden />} title={n.title} blurb={n.blurb} trailing={<ChevronRight className="size-5 text-muted-foreground" aria-hidden />} />; })}</div>
    </div>
  );
}

function WhenStep({ b, set, days, calendarError, load }: P) {
  const ok = whenOk(b), n = new Set(b.days.map((d) => d.date)).size, best = days && b.soon ? suggest(days, b.soon) : [], after = useRef<HTMLDivElement>(null);
  const label = b.need === "maintenance" ? (ok ? `Continue with ${n} days` : `Pick ${MIN_DAYS - n} more ${MIN_DAYS - n === 1 ? "day" : "days"}`) : b.need === "repair" && !b.soon ? "Choose how soon" : b.need === "estimate" && !b.system ? "Pick the kind of system" : b.slot ? when(b.slot) : "Pick a time";
  const calendar = calendarError ? <div className="mt-5"><Oops>{calendarError}</Oops><Cta className="mt-3" onClick={() => void load(b.pass)}>Try again</Cta></div> : !days ? <div className="mt-5 h-72 animate-pulse rounded-3xl bg-sand" role="status" aria-label="Loading open times" /> : !days.some((d) => d.windows.length) ? <p className="mt-5 rounded-2xl bg-muted p-4">Every time is taken right now. Call <a href={TEL} className="font-semibold underline">{PHONE}</a> and we'll find you one.</p> : null;
  return (
    <div>
      {b.need === "repair" && <>
        <StepHead eyebrow="Step 3 of 5" title="How soon do you need us?" onBack={() => set({ step: b.back ? "review" : "need" })} />
        <SoonCards options={SOON} value={b.soon} onPick={(soon) => { set({ soon }); requestAnimationFrame(() => after.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })); }} />
        <p className="mt-3 text-sm text-muted-foreground">No heat and it can't wait? Call <a href={TEL} className="font-semibold text-foreground underline">{PHONE}</a>. We're open 24/7.</p>
        <div ref={after} className="scroll-mt-4">{b.soon && (calendar ?? <div className="mt-6 animate-in duration-300 fade-in slide-in-from-bottom-2">
          <h3 className="mb-2 text-lg font-bold">{b.soon === "week" ? "Good fits this week" : "Soonest we can be there"}</h3>
          <ul className="grid gap-2 sm:grid-cols-3">{best.map((s, i) => { const on = same(b.slot, s); return <li key={s.date + s.window}><button type="button" aria-pressed={on} onClick={() => set({ slot: s })} className={cn("w-full cursor-pointer rounded-2xl border p-3.5 text-left transition active:scale-[0.99]", focus, on ? "border-primary bg-primary text-primary-foreground shadow-lift" : "bg-card hover:border-primary hover:shadow-lift")}><span className={cn("block text-xs font-semibold tracking-wide uppercase", on ? "text-primary-foreground/90" : "text-primary")}>{i === 0 ? "Soonest · " : ""}{dayName(s.date)}</span><span className="block font-display text-xl leading-tight font-bold">{LABEL[s.window]}</span></button></li>; })}</ul>
          <h3 className="mt-6 mb-2 text-lg font-bold">Or pick any open time</h3><LiveCalendar days={days!} selected={b.slot} onSelect={(slot) => set({ slot })} best={best} />
        </div>)}</div></>}
      {b.need === "maintenance" && <>
        <StepHead eyebrow="Step 3 of 5" title="Which days work for you?" sub={`Pick at least ${MIN_DAYS} days and a time for each. We'll confirm one of them. It can also depend on the weather.`} onBack={() => set({ step: b.back ? "review" : "need" })} />
        {calendar ?? <DaysPicker days={days!} value={b.days} onChange={(d) => set({ days: d })} />}</>}
      {b.need === "estimate" && <>
        <StepHead eyebrow="Step 3 of 5" title="What kind of system do you have now?" sub="This visit is for replacing the full system. If something is broken and you want it fixed, choose Repair." onBack={() => set({ step: b.back ? "review" : "need" })} />
        <Pills label="Kind of system" options={SYSTEMS} picked={(id) => b.system === id} onPick={(id) => set({ system: id as Booking["system"] })} />
        <h3 className="mt-7 mb-2 text-2xl font-bold">Pick a time for your estimate</h3>{calendar ?? <LiveCalendar days={days!} selected={b.slot} onSelect={(slot) => set({ slot })} best={[]} />}</>}
      <div className={cn("z-10 -mx-4 mt-4 border-t bg-background px-4 pt-6 pr-[5.25rem] pb-4 sm:-mx-6 sm:px-6 sm:pr-[5.25rem] lg:pr-6", ok && "sticky bottom-0")}><Cta disabled={!ok} onClick={() => set({ step: youOk(b) ? "review" : "you", back: false })} className="px-4"><span className="truncate">{label}</span>{ok && <ChevronRight className="size-5 shrink-0" aria-hidden />}</Cta></div>
    </div>
  );
}

function YouStep({ b, set }: P) {
  const asked = useRef("");
  useEffect(() => { // a returning customer: once enough of the street is typed, the rest of that same address fills in
    const t = b.street.trim(); if (!b.known || b.filled || asked.current === t || !/^\d+[A-Za-z]?\s+\S{2,}/.test(t) || t.replace(/^\d+\w?\s+/, "").replace(/\W/g, "").length < 4) return;
    const go = window.setTimeout(() => { asked.current = t; void api.matchAddress(b.pass, t).then((m) => m && set({ street: m.street, city: m.city, zip: m.zip, filled: true })); }, 450); return () => window.clearTimeout(go);
  }, [b.street, b.known, b.filled, b.pass]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (youOk(b)) set({ step: "review", back: false }); }}>
      <StepHead eyebrow="Step 4 of 5" title="Where are we headed?" sub={b.known ? "Start typing your address. If we've been there, the rest fills in." : "Your full name and the address for the visit."} onBack={() => set({ step: b.back ? "review" : "when" })} />
      <div className="grid gap-3 sm:grid-cols-6">
        <Field id="street" label="Street address" className="sm:col-span-6" autoComplete="address-line1" placeholder="House number and street" value={b.street} onChange={(e) => set({ street: e.target.value, filled: false })} />
        <Field id="city" label="City" className="sm:col-span-4" autoComplete="address-level2" value={b.city} onChange={(e) => set({ city: e.target.value })} />
        <Field id="zip" label="ZIP code" className="sm:col-span-2" inputMode="numeric" autoComplete="postal-code" maxLength={5} value={b.zip} onChange={(e) => set({ zip: e.target.value.replace(/\D/g, "") })} />
        <Field id="name" label="Full name" className="sm:col-span-6" autoComplete="name" placeholder="First and last name" value={b.name} onChange={(e) => set({ name: e.target.value })} />
      </div>
      {b.filled && <p className="mt-3 flex items-center gap-2 text-sm font-medium" role="status"><MapPin className="size-4 text-success" aria-hidden />Is this the address? If not, just change it.</p>}
      <Cta type="submit" disabled={!youOk(b)} className="mt-5">Review my visit<ChevronRight className="size-5" aria-hidden /></Cta>
    </form>
  );
}

function ReviewStep({ b, set, load }: P) {
  const [busy, setBusy] = useState(false), [oops, setOops] = useState(""), [more, setMore] = useState(!!b.note), hp = useRef<HTMLInputElement>(null), edit = (step: Step) => set({ step, back: true });
  const go = async () => {
    if (busy) return; setBusy(true); setOops("");
    try { const r = await api.book(b, hp.current?.value ?? ""); api.track("form_submit", { lead_channel: "form", cta_type: "online_booking" }); set({ step: "done", result: r }); }
    catch (e) { const p = e as api.Problem; setOops(p.message); if (p.status === 409) { set({ slot: null }); void load(b.pass); } if (p.status === 401) set({ step: "phone", back: true, pass: "" }); } finally { setBusy(false); }
  };
  return (
    <div>
      <StepHead eyebrow="Last step" title="Everything look right?" sub="Tap any line to change it." onBack={() => set({ step: "you" })} />
      <div className="divide-y overflow-hidden rounded-3xl border bg-card shadow-lift">
        <Row label="Service" onClick={() => edit("need")}>{NEEDS.find((n) => n.id === b.need)?.title}{b.system && <Small>Full system replacement. Now: {SYSTEMS.find((s) => s.id === b.system)?.title.replace("I don't know", "not sure")}</Small>}</Row>
        <Row label={b.need === "maintenance" ? "Days that work" : "When"} onClick={() => edit("when")}>{times(b).length ? times(b).map((t) => <span key={t} className="block">{t}</span>) : "Pick another time"}{b.need === "maintenance" && <Small>We'll confirm one of these</Small>}</Row>
        <Row label="Where" onClick={() => edit("you")}>{b.street}, {b.city} {b.zip}<Small>{b.name}</Small></Row>
        <Row label="Phone" onClick={() => edit("phone")}>{showPhone(b.phone)}</Row>
      </div>
      {b.need !== "estimate" && <div className="mt-5"><Field id="problem" label={b.need === "repair" ? "What's going on? A few words is fine" : "Anything acting up?"} maxLength={200} placeholder={b.need === "repair" ? "No heat upstairs since last night" : "Optional"} value={b.problem} onChange={(e) => set({ problem: e.target.value })} /></div>}
      {more ? <div className="mt-4"><label htmlFor="note" className="mb-1.5 block text-sm font-semibold">Your note</label><textarea id="note" rows={2} maxLength={500} autoFocus value={b.note} onChange={(e) => set({ note: e.target.value })} placeholder="Gate code, pets, where to park" className={cn(fieldClass, "h-auto resize-none py-3 text-base")} /></div>
        : <button type="button" onClick={() => setMore(true)} className={cn("mt-4 h-11 cursor-pointer rounded-full border bg-card px-4 text-sm font-semibold hover:border-primary", focus)}>+ Add a note, like a gate code or pets</button>}
      <div className="absolute -left-[9999px]" aria-hidden><label>Leave empty<input ref={hp} name="company_website" tabIndex={-1} autoComplete="off" /></label></div>
      <Oops>{oops}</Oops>
      <Cta disabled={!ready(b) || busy} onClick={() => void go()} className="mt-6 h-16 text-xl">{busy ? "Saving your visit" : b.need === "maintenance" ? "Send my days" : "Book my visit"}</Cta>
      <p className="mt-3 text-center text-sm text-muted-foreground">By booking you agree that we may text {showPhone(b.phone)} about this visit. Message and data rates may apply. Reply STOP to opt out. <a href="/privacy" className="underline">Privacy</a> · <a href="/terms" className="underline">Terms</a></p>
    </div>
  );
}
const Small = ({ children }: { children: ReactNode }) => <span className="block text-sm font-normal text-muted-foreground">{children}</span>;
const Row = ({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" onClick={onClick} className="grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3.5 text-left transition hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
    <span className="min-w-0"><span className="block text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">{label}</span><span className="mt-0.5 block text-lg leading-snug font-semibold break-words">{children}</span></span>
    <span className="inline-flex items-center gap-1 rounded-full bg-tint px-2.5 py-1.5 text-sm font-semibold text-primary"><Pencil className="size-3.5" aria-hidden />Change</span>
  </button>
);

function DoneStep({ b, set }: P) {
  const booked = b.result?.status === "booked";
  return (
    <div data-clarity-mask="true">
      <DoneMark />
      <h2 tabIndex={-1} data-step-title className="mt-4 text-4xl leading-[1.05] font-extrabold outline-none">{booked ? "You're booked" : "Got it"}, {first(b)}.</h2>
      <p className="mt-2 text-muted-foreground">{booked ? `A text with the details is on its way to ${showPhone(b.phone)}.` : b.need === "maintenance" ? `We'll reach out at ${showPhone(b.phone)} to confirm one of your days.` : `We'll reach out at ${showPhone(b.phone)} to confirm your time.`}</p>
      <div className="mt-6 overflow-hidden rounded-3xl bg-night text-on-night shadow-lift"><div className="h-1.5 bg-primary" />
        <div className="p-5"><p className="text-xs font-semibold tracking-[0.14em] text-on-night-soft uppercase">{NEEDS.find((n) => n.id === b.need)?.title}</p><div className="mt-1 font-display text-2xl leading-tight font-bold">{times(b).map((t) => <span key={t} className="block">{t}</span>)}</div></div>
        <div className="border-t border-dashed border-on-night/25 p-5 text-sm text-on-night-soft"><p className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />{b.street}, {b.city} {b.zip}</p></div></div>
      <div className="mt-5 grid gap-2 sm:grid-cols-2"><a href={TEL} className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-2xl border bg-card font-semibold hover:border-primary", focus)}><Phone className="size-4" aria-hidden />Call to change it</a><button type="button" onClick={() => set(EMPTY)} className={cn("h-12 cursor-pointer rounded-2xl border bg-card font-semibold hover:border-primary", focus)}>Book another visit</button></div>
    </div>
  );
}
