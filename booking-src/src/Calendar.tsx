import { format, parseISO } from "date-fns";
import { Check, Moon, Sun, Sunrise, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { type Day, type Pick, type WindowId, LABEL, MAX_DAYS, cn, dayName, same, today } from "./lib";
import { focus } from "./ui";

const ICON: Record<WindowId, typeof Sun> = { MORNING: Sunrise, AFTERNOON: Sun, EVENING: Moon }, PART: Record<WindowId, string> = { MORNING: "Morning", AFTERNOON: "Afternoon", EVENING: "Evening" };
const ALL: WindowId[] = ["MORNING", "AFTERNOON", "EVENING"];

export const Live = () => (
  <div className="flex min-w-0 items-center gap-2 text-sm">
    <span className="relative grid size-2.5 shrink-0 place-items-center"><span className="live-ping absolute inset-0 rounded-full bg-success" /><span className="relative size-2.5 rounded-full bg-success" /></span>
    <span className="font-semibold whitespace-nowrap">Live calendar</span><span className="truncate text-muted-foreground">· real openings</span>
  </div>
);

export function LiveCalendar({ days, selected, onSelect, best }: { days: Day[]; selected: Pick | null; onSelect: (p: Pick) => void; best: Pick[] }) {
  const firstOpen = selected?.date ?? best[0]?.date ?? days.find((d) => d.windows.length)?.date ?? days[0]?.date ?? "", [at, setAt] = useState(firstOpen), strip = useRef<HTMLDivElement>(null);
  useEffect(() => { setAt(firstOpen); }, [firstOpen]);
  useEffect(() => { const s = strip.current, el = s?.querySelector<HTMLElement>(`[data-day="${at}"]`); if (s && el) s.scrollTo({ left: el.offsetLeft - s.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" }); }, [at]);
  const day = days.find((d) => d.date === at) ?? days[0]; if (!day) return null;
  return (
    <section aria-label="Live calendar" className="rounded-3xl border bg-card shadow-lift">
      <div className="flex items-center justify-between gap-3 px-4 pt-4"><Live /><span className="shrink-0 text-sm font-medium text-muted-foreground">{format(parseISO(day.date), "MMMM")}</span></div>
      <div ref={strip} className="no-scrollbar relative mt-3 flex snap-x gap-2 overflow-x-auto px-4 pb-1">
        {days.map((d) => { const n = d.windows.length, active = d.date === day.date, D = parseISO(d.date); return (
          <button key={d.date} type="button" data-day={d.date} aria-pressed={active} aria-label={`${format(D, "EEEE, MMMM d")}, ${n ? `${n} open` : "full"}`} onClick={() => setAt(d.date)} className={cn("flex w-[4.25rem] shrink-0 cursor-pointer snap-start flex-col items-center rounded-2xl border px-1 py-2 transition", focus, active ? "border-night bg-night text-on-night shadow-lift" : "border-border bg-background hover:border-line-strong", !n && !active && "border-dashed")}>
            <span className={cn("text-[11px] font-semibold tracking-wide uppercase", active ? "text-on-night-soft" : "text-muted-foreground")}>{dayName(d.date) === "Today" ? "Today" : format(D, "EEE")}</span>
            <span className="font-display text-2xl leading-tight font-bold">{format(D, "d")}</span>
            <span className="mt-1 flex gap-1" aria-hidden>{ALL.map((w, i) => <span key={w} className={cn("size-1.5 rounded-full", i < n ? "bg-success" : "bg-line-strong/30", active && i < n && "bg-ice")} />)}</span>
            <span className={cn("mt-1 text-[11px] leading-none font-medium", active ? "text-on-night-soft" : "text-muted-foreground")}>{n ? `${n} open` : "Full"}</span>
          </button>); })}
      </div>
      <div className="p-4" aria-live="polite">
        <h3 className="font-display text-xl font-bold">{dayName(day.date)}<span className="block font-sans text-sm font-normal tracking-normal text-muted-foreground">{format(parseISO(day.date), "EEEE, MMMM d")}</span></h3>
        {!day.windows.length && <p className="mt-3 rounded-2xl bg-muted p-4 text-sm text-muted-foreground">Nothing is open this day. Pick a day with green dots.</p>}
        <ul key={day.date} className="mt-3 grid animate-in gap-2 duration-300 fade-in slide-in-from-right-2 sm:grid-cols-3">
          {(day.windows.length ? ALL : []).map((id) => { const open = day.windows.some((w) => w.id === id), p = { date: day.date, window: id }, on = same(selected, p), Icon = ICON[id], fit = best.some((b) => same(b, p)); return (
            <li key={id}><button type="button" disabled={!open} aria-pressed={on} onClick={() => onSelect(p)} className={cn("grid min-h-16 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-2xl border px-4 py-2.5 text-left transition", focus, !open ? "border-dashed text-muted-foreground" : on ? "cursor-pointer border-primary bg-primary text-primary-foreground shadow-lift" : cn("cursor-pointer bg-background hover:border-primary hover:shadow-lift", fit && "border-primary/60"))}>
              <span className="min-w-0"><span className={cn("flex items-center gap-1.5 text-xs font-semibold", on ? "text-primary-foreground/90" : "text-muted-foreground")}><Icon className="size-3.5" aria-hidden />{PART[id]}</span><span className={cn("block text-lg leading-tight font-semibold", !open && "line-through")}>{LABEL[id]}</span>{!open && <span className="text-sm">Taken</span>}</span>
              {on && <Check className="size-5" aria-hidden />}
            </button></li>); })}
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">The time is when we arrive. We text you when we're on the way.</p>
      </div>
    </section>
  );
}

/** Maintenance: three or more days, Tuesday to Thursday, with a time for each. */
export function DaysPicker({ days, value, onChange }: { days: Day[]; value: Pick[]; onChange: (v: Pick[]) => void }) {
  const weeks: Day[][] = []; for (const d of days.filter((d) => d.date > today() && [2, 3, 4].includes(parseISO(d.date).getDay()))) { const w = weeks.at(-1), k = format(parseISO(d.date), "RRRR-II"); if (w?.[0] && format(parseISO(w[0].date), "RRRR-II") === k) w.push(d); else weeks.push([d]); }
  const picked = [...new Set(value.map((v) => v.date))], full = picked.length >= MAX_DAYS, sort = (v: Pick[]) => [...v].sort((a, b) => a.date.localeCompare(b.date) || ALL.indexOf(a.window) - ALL.indexOf(b.window));
  const toggleDay = (d: Day) => onChange(picked.includes(d.date) ? value.filter((v) => v.date !== d.date) : sort([...value, { date: d.date, window: d.windows[0]!.id }]));
  const toggleTime = (d: Day, w: WindowId) => { const p = { date: d.date, window: w }, on = value.some((v) => same(v, p)), mine = value.filter((v) => v.date === d.date); if (on && mine.length === 1) return; onChange(on ? value.filter((v) => !same(v, p)) : sort([...value, p])); };
  return (
    <div>
      <section aria-label="Days that work" className="rounded-3xl border bg-card p-4 shadow-lift">
        <div className="mb-3"><Live /></div>
        <div className="grid grid-cols-3 gap-2 text-center text-xs font-semibold tracking-wide text-muted-foreground uppercase"><span>Tue</span><span>Wed</span><span>Thu</span></div>
        {weeks.map((w) => <div key={w[0]!.date} className="mt-2 grid grid-cols-3 gap-2">{[2, 3, 4].map((n) => { const d = w.find((x) => parseISO(x.date).getDay() === n); if (!d) return <span key={n} />; const on = picked.includes(d.date), off = !d.maintenance || (full && !on), D = parseISO(d.date); return (
          <button key={n} type="button" disabled={off} aria-pressed={on} aria-label={`${format(D, "EEEE, MMMM d")}${d.maintenance ? "" : ", full"}`} onClick={() => toggleDay(d)} className={cn("flex h-16 flex-col items-center justify-center rounded-2xl border transition", focus, on ? "cursor-pointer border-primary bg-primary text-primary-foreground shadow-lift" : off ? "border-dashed text-muted-foreground" : "cursor-pointer bg-background hover:border-primary")}>
            <span className="text-xs">{format(D, "MMM")}</span><span className="font-display text-xl leading-none font-bold">{format(D, "d")}</span>{!d.maintenance && <span className="text-[11px]">Full</span>}
          </button>); })}</div>)}
      </section>
      <ul className="mt-3 grid gap-2">{picked.map((date) => { const d = days.find((x) => x.date === date); return d && (
        <li key={date} className="animate-in rounded-2xl border bg-card p-3 duration-200 fade-in"><div className="flex items-center justify-between"><span className="font-semibold">{dayName(date)}</span><button type="button" aria-label={`Remove ${dayName(date)}`} onClick={() => toggleDay(d)} className={cn("grid size-9 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted", focus)}><X className="size-4" aria-hidden /></button></div>
          <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label={`Times for ${dayName(date)}`}>{d.windows.map((w) => { const on = value.some((v) => same(v, { date, window: w.id })); return <button key={w.id} type="button" aria-pressed={on} onClick={() => toggleTime(d, w.id)} className={cn("h-10 cursor-pointer rounded-full border px-3 text-sm font-medium transition", focus, on ? "border-primary bg-accent text-primary" : "bg-background text-muted-foreground hover:border-primary")}>{w.label}</button>; })}</div></li>); })}</ul>
    </div>
  );
}
