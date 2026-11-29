"use client";

import React, { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { PulseLine } from "./ui";

const ML_STAGES = [
  { key: "embed", label: "Reading what shoppers say", detail: "gemini-embedding-001 · 768D" },
  { key: "umap", label: "Finding similar shoppers", detail: "UMAP · 8D cluster space" },
  { key: "kmeans", label: "Choosing how many groups", detail: "K = 3 … 8 by silhouette" },
  { key: "gmm", label: "Placing each shopper in a group", detail: "Gaussian mixture" },
  { key: "name", label: "Naming groups and writing ads", detail: "Gemini structured JSON" },
  { key: "geo", label: "Finding the best places to sell", detail: "regional intent density" },
];

const RESEARCH_STAGES = [
  { key: "youtube", label: "Reading YouTube comments", detail: "top review videos · IN" },
  { key: "reddit", label: "Searching Reddit", detail: "Indian shopping subreddits" },
  { key: "clean", label: "Removing names, links and spam", detail: "privacy scrub" },
  { key: "embed", label: "Reading what shoppers say", detail: "Gemini or TF-IDF" },
  { key: "cluster", label: "Grouping similar shoppers", detail: "K-Means + GMM" },
  { key: "name", label: "Naming groups and writing ads", detail: "Gemini" },
];

export default function PipelineLoader({
  label,
  variant = "ml",
  sources,
  showDetails = false,
}: {
  label?: string;
  variant?: "ml" | "research";
  sources?: string[];
  /** Show the method behind each step. */
  showDetails?: boolean;
}) {
  // Only show the Reddit step when Reddit is switched on.
  const STAGES =
    variant === "research"
      ? RESEARCH_STAGES.filter((s) => s.key !== "reddit" || sources?.includes("reddit"))
      : ML_STAGES;
  const [step, setStep] = useState(0);

  useEffect(() => {
    const t = setInterval(
      () => setStep((s) => Math.min(s + 1, STAGES.length - 1)),
      variant === "research" ? 2600 : 900
    );
    return () => clearInterval(t);
  }, [STAGES.length, variant]);

  return (
    <div className="panel relative overflow-hidden px-6 py-12 sm:px-12">
      <div className="dot-grid pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <div className="relative mx-auto max-w-xl text-center">
        <div className="eyebrow">Working on it</div>
        <h3 className="mt-2 font-display text-2xl font-semibold tracking-tight text-fog-50">
          {label ?? "Taking the pulse of your market"}
        </h3>
        <PulseLine width={560} height={64} beats={4} className="mx-auto mt-6 h-16 w-full" />
        <ol className="mx-auto mt-8 max-w-sm space-y-2.5 text-left">
          {STAGES.map((s, i) => {
            const done = i < step;
            const active = i === step;
            return (
              <li
                key={s.key}
                className={`flex items-center gap-3 text-sm transition duration-300 ${
                  done ? "text-fog-400" : active ? "text-fog-50" : "text-fog-600"
                }`}
              >
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] ${
                    done
                      ? "border-pulse-400/40 bg-pulse-400/10 text-pulse-400"
                      : active
                        ? "border-pulse-400 text-pulse-400"
                        : "border-white/10"
                  }`}
                >
                  {done ? (
                    <Check className="h-3 w-3" />
                  ) : active ? (
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-pulse-400" />
                  ) : null}
                </span>
                <span className="flex-1">{s.label}</span>
                {showDetails && <span className="font-mono text-[10.5px] text-fog-600">{s.detail}</span>}
              </li>
            );
          })}
        </ol>
        <p className="mt-8 text-xs text-fog-600">
          This can take up to 30 seconds.
        </p>
      </div>
    </div>
  );
}
