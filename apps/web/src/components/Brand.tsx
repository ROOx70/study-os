import type { CSSProperties, SVGProps } from "react";
import { cn } from "../lib/cn";

type LogoMarkProps = SVGProps<SVGSVGElement> & {
  label?: string;
  variant?: "brand" | "rail" | "plain";
};

export function LogoMark({ className, label, variant = "brand", style, ...props }: LogoMarkProps) {
  const variantStyle =
    variant === "rail"
      ? ({
          "--mark-bg": "var(--rail-raised)",
          "--mark-ink": "var(--rail-ink)",
        } as CSSProperties)
      : variant === "plain"
        ? ({
            "--mark-bg": "transparent",
            "--mark-ink": "var(--ink)",
          } as CSSProperties)
        : ({
            "--mark-bg": "#153f35",
            "--mark-ink": "#f6f2e8",
          } as CSSProperties);

  return (
    <svg
      viewBox="0 0 64 64"
      className={cn("shrink-0", className)}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ ...variantStyle, ...style }}
      {...props}
    >
      <rect width="64" height="64" rx="17" fill="var(--mark-bg)" />
      <path
        d="M45 17H24L12.5 30H38.5L51.5 43H17"
        fill="none"
        stroke="var(--mark-ink)"
        strokeWidth="7"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <rect x="43" y="42" width="10" height="10" rx="1.6" fill="#e86f38" />
    </svg>
  );
}

export function BrandLockup({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-3 text-rail-ink", className)} aria-label="STUDY OS">
      <LogoMark variant="rail" className={compact ? "size-9" : "size-10"} />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className="flex items-baseline text-[1.16rem] font-extrabold tracking-[-0.045em]">
            STUDY
            <span className="ml-[0.18em] font-light text-rail-accent">OS</span>
          </span>
          <span className="mt-1.5 whitespace-nowrap font-mono text-[0.46rem] uppercase tracking-[0.15em] text-rail-muted">
            Personal learning space
          </span>
        </span>
      ) : null}
    </span>
  );
}

export function BrandLoader({ label = "正在整理你的学习空间…", fullHeight = false }: { label?: string; fullHeight?: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "flex w-full flex-col items-center justify-center gap-4 text-center",
        fullHeight ? "min-h-screen bg-paper px-6" : "min-h-[48vh] px-6",
      )}
    >
      <div className="relative">
        <LogoMark className="size-12" />
        <span className="brand-dot absolute -right-1.5 -top-1.5 size-2.5 rounded-full bg-highlight" aria-hidden="true" />
      </div>
      <div className="h-0.5 w-24 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <span className="brand-track-fill block h-full w-full rounded-full bg-highlight" />
      </div>
      <p className="text-[0.78rem] tracking-[0.04em] text-muted">{label}</p>
    </div>
  );
}
