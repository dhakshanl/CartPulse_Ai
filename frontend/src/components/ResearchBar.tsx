"use client";

import React, { useState } from "react";
import { ArrowRight, Radar } from "lucide-react";
import { LiveDot } from "./ui";

const EXAMPLES = ["gel sunscreen", "anti tarnish earrings", "probiotic supplement", "kurta set for haldi"];

const SOURCE_NAMES: Record<string, string> = { youtube: "YouTube", reddit: "Reddit" };

export default function ResearchBar({
  live,
  sources = [],
  loading,
  onResearch,
  inputRef,
}: {
  live: boolean | null;
  sources?: string[];
  loading: boolean;
  onResearch: (query: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [query, setQuery] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length >= 3 && !loading) onResearch(query.trim());
  }

  return (
    <section className="panel relative overflow-hidden p-5">
      <div className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-[#338ced]/10 blur-3xl" />
      <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="min-w-0 lg:w-[300px]">
          <div className="flex items-center gap-2">
            <Radar className="h-4 w-4 text-pulse-400" />
            <span className="eyebrow">Research real shoppers</span>
          </div>
          <p className="mt-1.5 text-sm leading-snug text-fog-400">
            Type your product. We read public YouTube review comments, remove names and links, and
            find the buyer groups.
          </p>
        </div>

        <form onSubmit={submit} className="min-w-0 flex-1">
          <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-ink-950/70 p-1.5 pl-3 transition focus-within:border-pulse-400/50 focus-within:ring-4 focus-within:ring-pulse-400/10">
            <span className="font-mono text-sm text-pulse-400">›</span>
            <input
              ref={inputRef}
              type="text"
              value={query}
              maxLength={80}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. gel sunscreen for oily skin"
              aria-label="Product to research"
              className="min-w-0 flex-1 bg-transparent text-sm text-fog-50 placeholder:text-fog-600 outline-none"
            />
            <button type="submit" disabled={loading || query.trim().length < 3} className="btn-primary h-9 px-3.5 text-xs">
              Research
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px]">
            <span className="inline-flex items-center gap-1.5 text-fog-500">
              {live === null ? (
                "Checking sources…"
              ) : live ? (
                <>
                  <LiveDot /> Live: {sources.map((s) => SOURCE_NAMES[s] ?? s).join(" + ") || "public posts"}
                </>
              ) : (
                <>
                  <LiveDot color="#f5b301" /> Demo mode: API keys not set, uses simulated sample data
                </>
              )}
            </span>
            <span className="text-fog-600">·</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                disabled={loading}
                onClick={() => {
                  setQuery(ex);
                  onResearch(ex);
                }}
                className="text-fog-500 underline-offset-2 hover:text-fog-50 hover:underline disabled:opacity-40"
              >
                {ex}
              </button>
            ))}
          </div>
        </form>
      </div>
    </section>
  );
}
