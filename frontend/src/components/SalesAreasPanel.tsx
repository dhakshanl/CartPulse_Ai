"use client";

import React, { useState } from "react";
import { Ban, Check, Copy, MapPin, Radio } from "lucide-react";
import { PersonaDiscoveryResponse } from "@/lib/api";
import { seriesColor } from "@/lib/palette";
import { SectionHeader, Swatch } from "./ui";

interface Props {
  data: PersonaDiscoveryResponse;
}

export default function SalesAreasPanel({ data }: Props) {
  const [copiedGeo, setCopiedGeo] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const areas = data.top_sales_areas;
  const top = areas[0];

  function copyGeoTargeting() {
    const lines = [
      `Domain: ${data.active_domain} (${data.active_sub_niche})`,
      "Top Sales Areas & Budget Split:",
      ...areas.map(
        (a, idx) =>
          `${idx + 1}. ${a.area_name} [${a.cities.join(", ")}] — Score ${a.opportunity_score}/100 | Budget ${a.recommended_budget_share_pct}% | Dominant Persona: ${a.dominant_persona}`
      ),
      `Exclude Low-Fit Regions: ${data.geo_exclusions.join(" | ")}`,
    ];
    navigator.clipboard.writeText(lines.join("\n"));
    setCopiedGeo(true);
    setTimeout(() => setCopiedGeo(false), 1800);
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        index="02"
        eyebrow="Places"
        title={
          top ? (
            <>
              Your money goes furthest in <span className="text-gradient">{top.area_name}</span>
            </>
          ) : (
            "Where your buyers are"
          )
        }
        description={
          <>
            Regions ranked by how many shoppers there talk about{" "}
            <span className="text-fog-50">
              {data.research_meta
                ? `“${data.research_meta.query}”`
                : data.active_domain === "All"
                  ? "your market"
                  : `${data.active_domain}${data.active_sub_niche !== "All" ? ` › ${data.active_sub_niche}` : ""}`}
            </span>
            , and how ready they are to buy.
          </>
        }
        action={
          areas.length > 0 && (
          <button onClick={copyGeoTargeting} className="btn-primary">
            {copiedGeo ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copiedGeo ? "Copied geo plan" : "Copy Meta / Google geo plan"}
          </button>
          )
        }
      />

      {/* Live research often has too few posts naming a city: say so instead of guessing. */}
      {areas.length === 0 && (
        <div className="panel flex items-start gap-4 p-6">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warn/10">
            <MapPin className="h-5 w-5 text-warn" />
          </div>
          <div>
            <h3 className="font-display text-lg font-semibold text-fog-50">Not enough location clues yet</h3>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-fog-400">
              Too few of these {data.total_signals} public comments mention a city, so CartPulse won&apos;t guess a
              ranking. Regions appear when shoppers name places, for example “need this delivered in Pune”. Try a
              broader product name to read more comments.
            </p>
            <p className="mt-3 text-sm text-fog-200">
              Meanwhile, your personas and their ads in <span className="text-fog-50">Pitch</span> work for any region.
            </p>
          </div>
        </div>
      )}

      {/* Budget split */}
      {areas.length > 0 && (
        <div className="panel p-5">
          <div className="flex items-baseline justify-between">
            <h3 className="font-display text-sm font-semibold text-fog-50">Recommended ad budget split</h3>
            <span className="font-mono text-[11px] text-fog-500">100%</span>
          </div>
          <div className="mt-4 flex h-11 w-full gap-[2px]" onMouseLeave={() => setHoverIdx(null)}>
            {areas.map((area, idx) => (
              <div
                key={area.area_name}
                onMouseEnter={() => setHoverIdx(idx)}
                className="group relative flex h-full items-end overflow-hidden rounded-[4px] px-2 pb-1.5 transition-opacity first:rounded-l-lg last:rounded-r-lg"
                style={{
                  width: `${area.recommended_budget_share_pct}%`,
                  backgroundColor: seriesColor(idx),
                  opacity: hoverIdx === null || hoverIdx === idx ? 1 : 0.35,
                }}
                title={`${area.area_name}: ${area.recommended_budget_share_pct}%`}
              >
                {area.recommended_budget_share_pct >= 9 && (
                  <span className="font-mono text-[11px] font-semibold text-ink-950/85">
                    {area.recommended_budget_share_pct}%
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
            {areas.map((area, idx) => (
              <span
                key={area.area_name}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                className="inline-flex items-center gap-1.5 text-fog-400"
              >
                <Swatch color={seriesColor(idx)} />
                <span className="text-fog-200">{area.area_name}</span>
                <span className="font-mono text-fog-500">{area.recommended_budget_share_pct}%</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Leaderboard */}
      <div className="space-y-3">
        {areas.map((area, idx) => {
          const color = seriesColor(idx);
          const isTop = idx === 0;
          return (
            <div
              key={area.area_name}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              className={`panel panel-hover relative overflow-hidden p-5 ${
                isTop ? "!border-pulse-400/25" : ""
              }`}
            >
              {isTop && (
                <div className="pointer-events-none absolute -right-10 -top-16 h-48 w-48 rounded-full bg-pulse-400/[0.07] blur-3xl" />
              )}
              <div className="relative grid grid-cols-1 gap-5 md:grid-cols-[72px_1fr_220px] md:items-center">
                <div className="flex items-center gap-3 md:block">
                  <div
                    className={`font-display text-5xl font-semibold leading-none tracking-tighter ${
                      isTop ? "text-pulse-400" : "text-fog-600"
                    }`}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </div>
                  {isTop && <div className="eyebrow mt-1 !text-pulse-400/80">best bet</div>}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <MapPin className="h-4 w-4" style={{ color }} />
                    <h3 className="font-display text-lg font-semibold text-fog-50">{area.area_name}</h3>
                    <span className="text-xs text-fog-500">{area.cities.join(" · ")}</span>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-fog-400">{area.why_this_area}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="chip">
                      <span className="text-fog-500">persona</span> {area.dominant_persona}
                    </span>
                    <span className="chip">
                      <span className="text-fog-500">signals</span> {area.signal_count} ·{" "}
                      {area.share_of_demand_pct}% of demand
                    </span>
                    <span className="inline-flex items-center gap-1 pl-1 text-[11px] text-fog-500">
                      <Radio className="h-3 w-3" />
                      {area.best_channels.join(", ")}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.06] bg-ink-950/50 p-3.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-fog-500">Opportunity</span>
                    <span className="font-display text-2xl font-semibold text-fog-50">
                      {area.opportunity_score}
                      <span className="text-sm text-fog-600">/100</span>
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${area.opportunity_score}%`, backgroundColor: color }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between text-xs">
                    <span className="text-fog-500">Budget share</span>
                    <span className="font-mono text-fog-50">{area.recommended_budget_share_pct}%</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {data.geo_exclusions.length > 0 && (
        <div className="panel border-bad/20 p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-fog-50">
            <Ban className="h-4 w-4 text-bad" />
            Skip these at launch
            <span className="text-xs font-normal text-fog-500">— avoids wasted pan-India spend</span>
          </div>
          <ul className="mt-3 grid grid-cols-1 gap-2 text-sm text-fog-400 md:grid-cols-2">
            {data.geo_exclusions.map((ex, i) => (
              <li key={i} className="flex gap-2 rounded-lg bg-white/[0.02] px-3 py-2">
                <span className="text-bad">−</span>
                {ex}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
