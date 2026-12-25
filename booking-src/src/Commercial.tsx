import { Phone } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

import * as api from "./api";
import { type Business, BUSINESS_NEEDS, EMPTY_BUSINESS, PHONE, SOON, TEL, businessOk, cn, digits, showPhone } from "./lib";
import { Cta, DoneMark, Field, Oops, Pills, SoonCards, focus } from "./ui";

const HOW = SOON.map((s) => ({ ...s, blurb: { today: "We're down or losing product", tomorrow: "It's a problem", week: "It can be scheduled" }[s.id] }));
export function Commercial({ c, set }: { c: Business; set: (p: Partial<Business>) => void }) {
  const [busy, setBusy] = useState(false), [oops, setOops] = useState(""), hp = useRef<HTMLInputElement>(null), ok = businessOk(c);
  const go = async () => { if (!ok || busy) return; setBusy(true); setOops(""); try { const { booking_pass } = await api.start(c.phone); await api.send(booking_pass, c, hp.current?.value ?? ""); api.track("form_submit", { lead_channel: "form", cta_type: "online_booking_commercial" }); set({ sent: true }); } catch (e) { setOops((e as Error).message); } finally { setBusy(false); } };
  if (c.sent) return (
    <div data-clarity-mask="true" className="animate-in duration-300 fade-in"><DoneMark /><h2 className="mt-4 text-4xl leading-[1.05] font-extrabold">We have it, {c.name.trim().split(/\s+/)[0]}.</h2><p className="mt-2 text-muted-foreground">We'll call {showPhone(c.phone)} about {c.business}.</p>
      <div className="mt-5 grid gap-2 sm:grid-cols-2"><a href={TEL} className={cn("inline-flex h-12 items-center justify-center gap-2 rounded-2xl border bg-card font-semibold hover:border-primary", focus)}><Phone className="size-4" aria-hidden />Call {PHONE}</a><button type="button" onClick={() => set(EMPTY_BUSINESS)} className={cn("h-12 cursor-pointer rounded-2xl border bg-card font-semibold hover:border-primary", focus)}>New request</button></div></div>);
  return (
    <form onSubmit={(e) => { e.preventDefault(); void go(); }} className="animate-in duration-300 fade-in slide-in-from-bottom-2">
      <h2 className="text-[1.75rem] leading-[1.1] font-bold sm:text-4xl">Three quick things and we're on it.</h2><p className="mt-2 text-muted-foreground">We call you back to set the time.</p>
      <Section n={1} title="What needs attention?"><Pills label="What needs attention" options={BUSINESS_NEEDS.map((n) => ({ id: n, title: n }))} picked={(n) => c.needs.includes(n)} onPick={(n) => set({ needs: c.needs.includes(n) ? c.needs.filter((x) => x !== n) : [...c.needs, n] })} /><Field id="detail" label="A few words, if you like" className="mt-3" maxLength={400} placeholder="The walk-in is at 48 degrees" value={c.detail} onChange={(e) => set({ detail: e.target.value })} /></Section>
      <Section n={2} title="How soon?"><SoonCards options={HOW} value={c.soon} onPick={(soon) => set({ soon })} /></Section>
      <Section n={3} title="Where, and who do we call?"><div className="grid gap-3 sm:grid-cols-6">
        <Field id="business" label="Business name" className="sm:col-span-6" autoComplete="organization" value={c.business} onChange={(e) => set({ business: e.target.value })} />
        <Field id="bname" label="Your full name" className="sm:col-span-3" autoComplete="name" value={c.name} onChange={(e) => set({ name: e.target.value })} /><Field id="bphone" label="Best number right now" className="sm:col-span-3" type="tel" inputMode="tel" autoComplete="tel" value={showPhone(c.phone)} onChange={(e) => set({ phone: digits(e.target.value) })} />
        <Field id="bstreet" label="Street address" className="sm:col-span-6" autoComplete="address-line1" value={c.street} onChange={(e) => set({ street: e.target.value })} /><Field id="bcity" label="City" className="sm:col-span-4" autoComplete="address-level2" value={c.city} onChange={(e) => set({ city: e.target.value })} /><Field id="bzip" label="ZIP code" className="sm:col-span-2" inputMode="numeric" maxLength={5} autoComplete="postal-code" value={c.zip} onChange={(e) => set({ zip: e.target.value.replace(/\D/g, "") })} /></div></Section>
      <div className="absolute -left-[9999px]" aria-hidden><label>Leave empty<input ref={hp} name="company_website" tabIndex={-1} autoComplete="off" /></label></div>
      <Oops>{oops}</Oops><Cta type="submit" disabled={!ok || busy} className="mt-7 h-16 text-xl">{busy ? "Sending" : "Request service"}</Cta>
      <p className="mt-3 text-center text-sm text-muted-foreground">Losing product right now? <a href={TEL} className="font-semibold text-foreground underline">Call {PHONE}</a></p>
    </form>
  );
}
const Section = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => <section className="mt-7"><h3 className="mb-3 flex items-center gap-2.5 text-xl font-bold"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-night font-sans text-sm font-bold text-on-night">{n}</span>{title}</h3>{children}</section>;
