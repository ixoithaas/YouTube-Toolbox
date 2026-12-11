import { AlertTriangle, Check, Info, Loader2, X } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { cn } from "@/utils/cn";

/* ───────────────────────────── Button ───────────────────────────── */

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

const variantCls: Record<Variant, string> = {
  primary:
    "bg-gradient-to-b from-brand-500 to-brand-600 text-white shadow-[0_1px_0_0_rgba(255,255,255,0.15)_inset,0_8px_24px_-8px_rgba(255,59,59,0.6)] hover:from-brand-400 hover:to-brand-600 active:translate-y-px",
  secondary: "bg-zinc-800 text-zinc-100 hover:bg-zinc-700 border border-zinc-700/60",
  outline: "border border-zinc-700 text-zinc-200 hover:bg-zinc-800/70 hover:border-zinc-600",
  ghost: "text-zinc-300 hover:bg-zinc-800/70 hover:text-white",
  danger: "bg-red-950/60 text-red-200 border border-red-900/60 hover:bg-red-900/50",
};

const sizeCls: Record<Size, string> = {
  sm: "h-8 px-3 text-xs gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-6 text-base gap-2.5 rounded-xl",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = "primary", size = "md", loading, icon, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        "inline-flex items-center justify-center font-medium transition-all duration-150 select-none whitespace-nowrap",
        "disabled:opacity-50 disabled:pointer-events-none",
        variantCls[variant],
        sizeCls[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
});

/* ───────────────────────────── Input ───────────────────────────── */

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  invalid?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, leftIcon, rightSlot, invalid, ...rest }, ref) {
  return (
    <div className={cn("relative flex items-center", className)}>
      {leftIcon && <span className="pointer-events-none absolute left-3.5 text-zinc-500">{leftIcon}</span>}
      <input
        ref={ref}
        className={cn(
          "h-12 w-full rounded-xl border bg-zinc-900/70 text-sm text-zinc-100 placeholder:text-zinc-500 transition-colors",
          "border-zinc-800 hover:border-zinc-700 focus:border-brand-500/70 focus:outline-none focus:ring-4 focus:ring-brand-500/10",
          leftIcon ? "pl-10" : "pl-4",
          rightSlot ? "pr-12" : "pr-4",
          invalid && "border-red-500/60 focus:border-red-500/70 focus:ring-red-500/10",
        )}
        {...rest}
      />
      {rightSlot && <span className="absolute right-2">{rightSlot}</span>}
    </div>
  );
});

/* ───────────────────────────── Select ───────────────────────────── */

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className={cn("relative", className)}>
      <select
        className={cn(
          "h-10 w-full appearance-none rounded-lg border border-zinc-800 bg-zinc-900/70 pl-3 pr-9 text-sm text-zinc-100",
          "hover:border-zinc-700 focus:border-brand-500/70 focus:outline-none focus:ring-4 focus:ring-brand-500/10",
        )}
        {...rest}
      >
        {children}
      </select>
      <svg className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
        <path d="m6 9 6 6 6-6" />
      </svg>
    </div>
  );
}

/* ───────────────────────────── Toggle ───────────────────────────── */

export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3 select-none", disabled && "cursor-not-allowed opacity-50")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors duration-200",
          checked ? "bg-brand-500" : "bg-zinc-700",
        )}
      >
        <span className={cn("absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform duration-200", checked && "translate-x-4")} />
      </button>
      <span className="flex flex-col">
        <span className="text-sm text-zinc-200">{label}</span>
        {hint && <span className="text-xs text-zinc-500">{hint}</span>}
      </span>
    </label>
  );
}

/* ───────────────────────────── Segmented ───────────────────────────── */

export function Segmented<T extends string>({ value, onChange, options, className, size = "md" }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; title?: string }[]; className?: string; size?: "sm" | "md" }) {
  return (
    <div className={cn("inline-flex rounded-lg border border-zinc-800 bg-zinc-900/70 p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md font-medium transition-all",
            size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm",
            value === o.value ? "bg-zinc-700 text-white shadow-sm" : "text-zinc-400 hover:text-zinc-200",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ───────────────────────────── Card ───────────────────────────── */

export function Card({ className, children, glow }: { className?: string; children: ReactNode; glow?: boolean }) {
  return (
    <div
      className={cn(
        "relative rounded-2xl border border-zinc-800/80 bg-zinc-900/50 backdrop-blur-sm",
        glow && "shadow-[0_0_0_1px_rgba(255,59,59,0.08),0_30px_80px_-40px_rgba(255,59,59,0.35)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

/* ───────────────────────────── Badge ───────────────────────────── */

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "brand" | "green" | "amber" | "blue"; className?: string }) {
  const tones = {
    neutral: "bg-zinc-800 text-zinc-300 border-zinc-700/60",
    brand: "bg-brand-500/10 text-brand-300 border-brand-500/30",
    green: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
    amber: "bg-amber-500/10 text-amber-300 border-amber-500/30",
    blue: "bg-sky-500/10 text-sky-300 border-sky-500/30",
  };
  return <span className={cn("inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-wide", tones[tone], className)}>{children}</span>;
}

/* ───────────────────────────── Progress ───────────────────────────── */

export function ProgressBar({ value, indeterminate, className }: { value?: number; indeterminate?: boolean; className?: string }) {
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-zinc-800", className)}>
      {indeterminate ? (
        <div className="h-full w-1/3 rounded-full bg-gradient-to-r from-brand-500 to-rose-400 animate-[indeterminate_1.2s_ease-in-out_infinite]" />
      ) : (
        <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-rose-400 transition-[width] duration-300" style={{ width: `${Math.min(100, Math.max(0, value ?? 0))}%` }} />
      )}
    </div>
  );
}

/* ───────────────────────────── Alert ───────────────────────────── */

export function Alert({ tone = "info", title, children, onClose, className }: { tone?: "info" | "warn" | "error" | "success"; title?: ReactNode; children?: ReactNode; onClose?: () => void; className?: string }) {
  const map = {
    info: { cls: "border-sky-500/30 bg-sky-500/5 text-sky-100", icon: <Info className="h-4 w-4 text-sky-400" /> },
    warn: { cls: "border-amber-500/30 bg-amber-500/5 text-amber-100", icon: <AlertTriangle className="h-4 w-4 text-amber-400" /> },
    error: { cls: "border-red-500/30 bg-red-500/5 text-red-100", icon: <AlertTriangle className="h-4 w-4 text-red-400" /> },
    success: { cls: "border-emerald-500/30 bg-emerald-500/5 text-emerald-100", icon: <Check className="h-4 w-4 text-emerald-400" /> },
  }[tone];
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border px-4 py-3 text-sm", map.cls, className)}>
      <span className="mt-0.5 shrink-0">{map.icon}</span>
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <div className="font-medium">{title}</div>}
        {children && <div className="text-[13px] leading-relaxed opacity-90">{children}</div>}
      </div>
      {onClose && (
        <button onClick={onClose} className="shrink-0 rounded-md p-1 opacity-60 hover:opacity-100 hover:bg-white/5" aria-label="Dismiss">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/* ───────────────────────────── Misc ───────────────────────────── */

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">{children}</kbd>;
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("h-4 w-4 animate-spin", className)} />;
}

export function Field({ label, hint, children, className }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="text-xs font-medium uppercase tracking-wider text-zinc-500">{label}</div>
      {children}
      {hint && <div className="text-xs text-zinc-500">{hint}</div>}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-900/40 px-4 py-3">
      <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{label}</div>
      <div className="mt-1 font-display text-xl font-semibold text-zinc-100">{value}</div>
      {sub && <div className="text-xs text-zinc-500">{sub}</div>}
    </div>
  );
}
