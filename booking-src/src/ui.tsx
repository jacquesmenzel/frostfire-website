import { ArrowLeft, Check } from "lucide-react";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

import { cn } from "./lib";

export const focus = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
export const fieldClass = "h-14 w-full rounded-2xl border border-input bg-card px-4 text-lg text-foreground placeholder:text-muted-foreground/80 transition focus:border-primary focus:outline-hidden focus:ring-3 focus:ring-primary/25";

export function Cta({ className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return <button type="button" {...p} className={cn("inline-flex h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-flame px-6 text-lg font-semibold text-flame-foreground shadow-lift transition hover:bg-flame-strong active:scale-[0.98] disabled:pointer-events-none disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none", focus, className)}>{children}</button>;
}
export function StepHead({ eyebrow, title, sub, onBack }: { eyebrow: string; title: string; sub?: string; onBack?: () => void }) {
  return (
    <div className="mb-5">
      <div className="mb-3 flex h-9 items-center gap-2">
        {onBack && <button type="button" onClick={onBack} className={cn("-ml-2 inline-flex h-9 cursor-pointer items-center gap-1 rounded-full px-2 text-sm font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground", focus)}><ArrowLeft className="size-4" aria-hidden />Back</button>}
        <span className="ml-auto text-xs font-semibold tracking-[0.14em] text-muted-foreground uppercase">{eyebrow}</span>
      </div>
      <h2 tabIndex={-1} data-step-title className="text-[1.75rem] leading-[1.1] font-bold outline-none sm:text-4xl">{title}</h2>
      {sub && <p className="mt-2 text-base text-muted-foreground">{sub}</p>}
    </div>
  );
}
export function Choice({ picked, onClick, icon, title, blurb, trailing }: { picked: boolean; onClick: () => void; icon: ReactNode; title: string; blurb: string; trailing?: ReactNode }) {
  return (
    <button type="button" aria-pressed={picked} onClick={onClick} className={cn("grid min-h-20 w-full cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-card p-4 text-left transition active:scale-[0.99]", focus, picked ? "border-primary bg-accent shadow-lift ring-2 ring-primary" : "border-border hover:border-line-strong hover:shadow-lift")}>
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-xl", picked ? "bg-primary text-primary-foreground" : "bg-tint text-primary")}>{icon}</span>
      <span className="min-w-0"><span className="block text-lg leading-tight font-semibold">{title}</span><span className="mt-0.5 block text-sm text-muted-foreground">{blurb}</span></span>
      {trailing}
    </button>
  );
}
/** Row of round choices. */
export function Pills({ label, options, picked, onPick }: { label: string; options: { id: string; title: string }[]; picked: (id: string) => boolean; onPick: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map((o) => <button key={o.id} type="button" aria-pressed={picked(o.id)} onClick={() => onPick(o.id)} className={cn("inline-flex h-12 cursor-pointer items-center gap-1.5 rounded-full border px-4 text-base font-semibold transition", focus, picked(o.id) ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:border-primary")}>{picked(o.id) && <Check className="size-4" aria-hidden />}{o.title}</button>)}
    </div>
  );
}
export function SoonCards<T extends string>({ options, value, onPick }: { options: { id: T; title: string; blurb: string }[]; value: T | null; onPick: (id: T) => void }) {
  const tone = ["bg-flame", "bg-flame-soft", "bg-primary"];
  return (
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="How soon">
      {options.map((u, i) => (
        <button key={u.id} type="button" aria-pressed={value === u.id} onClick={() => onPick(u.id)} className={cn("relative cursor-pointer overflow-hidden rounded-2xl border bg-card p-3 pt-5 text-left transition active:scale-[0.98] sm:p-4 sm:pt-6", focus, value === u.id ? "border-primary bg-accent shadow-lift ring-2 ring-primary" : "hover:border-line-strong")}>
          <span className={cn("absolute inset-x-0 top-0 h-1.5", tone[i])} /><span className="block leading-tight font-semibold sm:text-lg">{u.title}</span><span className="mt-0.5 block text-sm text-muted-foreground">{u.blurb}</span>
        </button>
      ))}
    </div>
  );
}
export function Field({ id, label, className, ...p }: InputHTMLAttributes<HTMLInputElement> & { id: string; label: string }) {
  return <div className={className}><label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label><input id={id} {...p} className={fieldClass} /></div>;
}
export const Oops = ({ children }: { children: ReactNode }) => (children ? <p role="alert" className="mt-4 rounded-2xl border border-flame/40 bg-flame/10 px-4 py-3 text-[15px] font-medium text-flame-strong">{children}</p> : null);
export const DoneMark = () => <span className="pop-in grid size-14 place-items-center rounded-full bg-success text-primary-foreground"><Check className="size-8" aria-hidden /></span>;
