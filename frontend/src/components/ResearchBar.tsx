"use client";

import React, { useState } from "react";
import { ArrowRight, KeyRound, Radar } from "lucide-react";
import type { LiveSourceId, ResearchSourceSettings, ResearchSourceStatus } from "@/lib/api";
import { activeSources, isSourceOn, sourceHasKey } from "@/lib/researchSources";
import { LiveDot } from "./ui";

const EXAMPLES = ["gel sunscreen", "anti tarnish earrings", "probiotic supplement", "kurta set for haldi"];

export default function ResearchBar({
  available,
  settings,
  onSettingsChange,
  loading,
  onResearch,
  inputRef,
}: {
  /** Live sources the server knows about; null while loading. */
  available: ResearchSourceStatus[] | null;
  settings: ResearchSourceSettings;
  onSettingsChange: (settings: ResearchSourceSettings) => void;
  loading: boolean;
  onResearch: (query: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [query, setQuery] = useState("");
  const [keysOpen, setKeysOpen] = useState(false);
  const active = available ? activeSources(available, settings) : [];

  function toggle(source: ResearchSourceStatus) {
    const on = !isSourceOn(source, settings);
    onSettingsChange({ ...settings, enabled: { ...settings.enabled, [source.id]: on } });
    // Switched on without a key: show where to add one.
    if (on && !sourceHasKey(source, settings)) setKeysOpen(true);
  }

  function setKey(name: keyof ResearchSourceSettings["keys"], value: string) {
    onSettingsChange({ ...settings, keys: { ...settings.keys, [name]: value } });
  }

  const serverHasKey = (id: LiveSourceId) => Boolean(available?.find((x) => x.id === id)?.serverKey);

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
            Type your product. We read public posts from the sources you switch on, remove names and
            links, and find the buyer groups.
          </p>
        </div>

        <form onSubmit={submit} className="min-w-0 flex-1">
          <div className="flex items-center gap-2 rounded-xl border border-edge/[0.08] bg-ink-950/70 p-1.5 pl-3 transition focus-within:border-pulse-400/50 focus-within:ring-4 focus-within:ring-pulse-400/10">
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
              {available === null ? (
                "Checking sources…"
              ) : active.length > 0 ? (
                <>
                  <LiveDot /> Live
                </>
              ) : (
                <>
                  <LiveDot color="var(--color-warn)" /> Demo mode: simulated sample data
                </>
              )}
            </span>
            {available?.map((source) => {
              const on = isSourceOn(source, settings);
              const ready = on && sourceHasKey(source, settings);
              return (
                <button
                  key={source.id}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  disabled={loading}
                  onClick={() => toggle(source)}
                  title={source.note}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 transition disabled:opacity-40 ${
                    ready
                      ? "border-pulse-400/40 bg-pulse-400/10 text-fog-50"
                      : on
                        ? "border-warn/40 text-warn"
                        : "border-edge/[0.08] text-fog-500 hover:text-fog-50"
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{
                      backgroundColor: ready
                        ? "var(--color-pulse-400)"
                        : on
                          ? "var(--color-warn)"
                          : "var(--color-fog-600)",
                    }}
                  />
                  {source.label}
                  {on && !ready ? " · needs key" : ""}
                </button>
              );
            })}
            {available && available.length > 0 && (
              <button
                type="button"
                onClick={() => setKeysOpen((o) => !o)}
                aria-expanded={keysOpen}
                className="inline-flex items-center gap-1 text-fog-500 hover:text-fog-50"
              >
                <KeyRound className="h-3 w-3" />
                Keys
              </button>
            )}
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

          {keysOpen && available && (
            <div className="mt-3 rounded-xl border border-edge/[0.08] bg-ink-950/50 p-3 text-xs">
              <p className="leading-relaxed text-fog-500">
                Use your own keys if the server has none. They stay in this browser and are sent only
                with your research requests; our server never stores them.
              </p>
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className="text-fog-400">
                    YouTube API key{serverHasKey("youtube") ? " (optional, server has one)" : ""}
                  </span>
                  <input
                    type="password"
                    value={settings.keys.youtubeKey ?? ""}
                    onChange={(e) => setKey("youtubeKey", e.target.value)}
                    placeholder="AIza…"
                    autoComplete="off"
                    className="field mt-1.5 font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-fog-400">
                    Reddit client ID{serverHasKey("reddit") ? " (optional, server has one)" : ""}
                  </span>
                  <input
                    value={settings.keys.redditClientId ?? ""}
                    onChange={(e) => setKey("redditClientId", e.target.value)}
                    autoComplete="off"
                    className="field mt-1.5 font-mono text-xs"
                  />
                </label>
                <label className="block">
                  <span className="text-fog-400">Reddit client secret</span>
                  <input
                    type="password"
                    value={settings.keys.redditClientSecret ?? ""}
                    onChange={(e) => setKey("redditClientSecret", e.target.value)}
                    autoComplete="off"
                    className="field mt-1.5 font-mono text-xs"
                  />
                </label>
              </div>
              <p className="mt-2 text-fog-600">
                YouTube: Google Cloud, APIs &amp; Services, Credentials, with YouTube Data API v3 turned on.
                Reddit: reddit.com/prefs/apps, create a &ldquo;script&rdquo; app (non-commercial use only).
              </p>
              {(settings.keys.youtubeKey || settings.keys.redditClientId || settings.keys.redditClientSecret) && (
                <button
                  type="button"
                  onClick={() => onSettingsChange({ ...settings, keys: {} })}
                  className="mt-2 text-fog-500 hover:text-bad"
                >
                  Forget my keys
                </button>
              )}
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
