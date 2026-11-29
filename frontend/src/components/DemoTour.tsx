"use client";

import React, { useState } from "react";
import { ArrowRight, Loader2, X } from "lucide-react";

export type TourStep = {
  title: string;
  body: string;
  action: string;
  /** Runs the step. Return false to stay on this step (e.g. the call failed). */
  run: () => void | boolean | Promise<void | boolean>;
};

/** Floating guide that walks a judge through the seller journey in a few clicks. */
export default function DemoTour({
  steps,
  step,
  onStep,
  onClose,
}: {
  steps: TourStep[];
  step: number;
  onStep: (next: number) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const current = steps[step];
  if (!current) return null;
  const last = step === steps.length - 1;

  async function go() {
    setBusy(true);
    try {
      const ok = await current.run();
      if (ok === false) return;
      if (last) onClose();
      else onStep(step + 1);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-label="Guided demo"
      className="panel fixed bottom-4 right-4 z-40 w-[min(360px,calc(100vw-2rem))] animate-fade-up border-pulse-400/25 bg-ink-850/95 p-4 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.8)] backdrop-blur-xl"
    >
      <div className="flex items-center justify-between">
        <span className="eyebrow">
          Guided demo · {step + 1}/{steps.length}
        </span>
        <button onClick={onClose} aria-label="Exit demo" className="rounded-lg p-1 text-fog-500 hover:bg-white/[0.06] hover:text-fog-50">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="mt-2 flex gap-1">
        {steps.map((_, i) => (
          <span key={i} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-pulse-400" : "bg-white/[0.08]"}`} />
        ))}
      </div>
      <h4 className="mt-3 font-display text-[15px] font-semibold text-fog-50">{current.title}</h4>
      <p className="mt-1 text-xs leading-relaxed text-fog-400">{current.body}</p>
      <div className="mt-3 flex items-center gap-2">
        <button onClick={go} disabled={busy} className="btn-primary h-9 px-3.5 text-xs">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {current.action}
          {!busy && !last && <ArrowRight className="h-3.5 w-3.5" />}
        </button>
        {step > 0 && (
          <button onClick={() => onStep(step - 1)} disabled={busy} className="text-xs text-fog-500 hover:text-fog-50">
            Back
          </button>
        )}
      </div>
    </div>
  );
}
