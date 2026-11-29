"use client";

import React from "react";

/** ECG heartbeat path, tiled horizontally. */
export function ecgPath(width: number, height: number, beats = 3): string {
  const mid = height / 2;
  const seg = width / beats;
  let d = `M0 ${mid}`;
  for (let i = 0; i < beats; i++) {
    const x = i * seg;
    d += ` L${x + seg * 0.32} ${mid}`;
    d += ` L${x + seg * 0.38} ${mid - height * 0.12}`;
    d += ` L${x + seg * 0.43} ${mid}`;
    d += ` L${x + seg * 0.47} ${mid}`;
    d += ` L${x + seg * 0.52} ${height * 0.06}`;
    d += ` L${x + seg * 0.57} ${height * 0.94}`;
    d += ` L${x + seg * 0.62} ${mid}`;
    d += ` L${x + seg * 0.72} ${mid - height * 0.16}`;
    d += ` L${x + seg * 0.8} ${mid}`;
    d += ` L${x + seg} ${mid}`;
  }
  return d;
}

export function PulseLine({
  width = 240,
  height = 40,
  beats = 3,
  className = "",
  animate = true,
}: {
  width?: number;
  height?: number;
  beats?: number;
  className?: string;
  animate?: boolean;
}) {
  const d = ecgPath(width, height, beats);
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="none"
    >
      <path d={d} style={{ stroke: "color-mix(in srgb, var(--color-pulse-400) 14%, transparent)" }} strokeWidth={1.5} />
      <path
        d={d}
        pathLength={600}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="120 480"
        className={animate ? "animate-ecg" : ""}
        style={{
          stroke: "var(--color-pulse-400)",
          filter: "drop-shadow(0 0 6px color-mix(in srgb, var(--color-pulse-400) 70%, transparent))",
        }}
      />
    </svg>
  );
}

export function LiveDot({ color = "var(--color-pulse-400)" }: { color?: string }) {
  return (
    <span className="relative inline-flex h-2 w-2">
      <span
        className="absolute inset-0 rounded-full animate-pulse-ring"
        style={{ backgroundColor: color }}
      />
      <span className="relative h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
    </span>
  );
}

/** CartPulse mark: a cart whose basket rim is a heartbeat line. */
export function LogoMark({ className = "", strokeWidth = 34 }: { className?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="190 230 650 560" className={className} fill="none" aria-hidden="true">
      <g stroke="#eef0f5" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        <path d="M232 292 L312 312 L338 388" />
        <path d="M348 420 L410 585 L728 585 L795 402" />
        <path d="M410 585 C374 590 372 650 410 650 L718 650" />
      </g>
      <path
        d="M338 390 L462 390 L505 300 L565 505 L615 355 L650 445 L683 392 L800 392"
        stroke="#d0ff4f"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="452" cy="715" r="32" fill="#d0ff4f" />
      <circle cx="655" cy="715" r="32" fill="#d0ff4f" />
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <div
      className="relative flex shrink-0 items-center justify-center rounded-xl border border-edge/10 bg-[#0b0c10]"
      style={{ width: size, height: size }}
    >
      <LogoMark className="h-[72%] w-[72%]" />
    </div>
  );
}

export function SectionHeader({
  index,
  eyebrow,
  title,
  description,
  action,
}: {
  index?: string;
  eyebrow: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        <div className="flex items-center gap-2">
          {index && (
            <span className="font-mono text-[11px] font-semibold text-pulse-400">{index}</span>
          )}
          <span className="eyebrow">{eyebrow}</span>
        </div>
        <h2 className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-fog-50 sm:text-[28px]">
          {title}
        </h2>
        {description && (
          <p className="mt-1.5 text-sm leading-relaxed text-fog-400">{description}</p>
        )}
      </div>
      {action}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  accent = false,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div className="panel relative overflow-hidden p-4">
      {accent && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-pulse-400/70 to-transparent" />
      )}
      <div className="eyebrow">{label}</div>
      <div
        className={`mt-2 font-display text-2xl font-semibold tracking-tight ${
          accent ? "text-pulse-400" : "text-fog-50"
        }`}
      >
        {value}
      </div>
      {sub && <div className="mt-1 truncate text-xs text-fog-500">{sub}</div>}
    </div>
  );
}

export function Swatch({ color, size = 8 }: { color: string; size?: number }) {
  return (
    <span
      className="inline-block shrink-0 rounded-full"
      style={{ backgroundColor: color, width: size, height: size }}
    />
  );
}

export function formatInr(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

/** Price in the product's own currency (imported stores may not use INR). */
export function formatPrice(n: number, currency?: string): string {
  if (!currency || currency === "INR") return formatInr(n);
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${Math.round(n)}`;
  }
}
