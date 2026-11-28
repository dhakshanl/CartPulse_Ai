"use client";

import React, { useState } from "react";
import { MapPin, TrendingUp, Copy, Check, Ban, Radio } from "lucide-react";
import { PersonaDiscoveryResponse } from "@/lib/api";

interface Props {
  data: PersonaDiscoveryResponse;
}

export default function SalesAreasPanel({ data }: Props) {
  const [copiedGeo, setCopiedGeo] = useState(false);

  function copyGeoTargeting() {
    const lines = [
      `Domain: ${data.active_domain} (${data.active_sub_niche})`,
      "Top Sales Areas & Budget Split:",
      ...data.top_sales_areas.map(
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
      {/* Header Summary Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-900 p-6 text-white">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-cyan-400">
            Geo-Market &amp; Sales Opportunity Finder
          </div>
          <h2 className="mt-1 text-xl font-bold">
            Where You Will Make the Most Sales —{" "}
            <span className="text-indigo-300">
              {data.active_domain}
              {data.active_sub_niche !== "All"
                ? ` › ${data.active_sub_niche}`
                : ""}
            </span>
          </h2>
          <p className="mt-1 text-xs text-slate-300">
            Ranked by regional buyer signal density, climate/demographic fit,
            and high-intent DM/cart urgency.
          </p>
        </div>

        <button
          onClick={copyGeoTargeting}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-500"
        >
          {copiedGeo ? (
            <>
              <Check className="h-4 w-4 text-emerald-300" />
              Copied Geo Plan
            </>
          ) : (
            <>
              <Copy className="h-4 w-4" />
              Copy Meta / Google Geo Plan
            </>
          )}
        </button>
      </div>

      {/* Budget Allocation Overview Bar */}
      {data.top_sales_areas.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              Recommended Ad Budget Split Across Top 5 Regions (100%)
            </h3>
          </div>
          <div className="mt-3 flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
            {data.top_sales_areas.map((area, idx) => {
              const colors = [
                "bg-indigo-600",
                "bg-cyan-600",
                "bg-emerald-600",
                "bg-amber-500",
                "bg-rose-500",
              ];
              return (
                <div
                  key={area.area_name}
                  className={`${colors[idx % colors.length]} h-full transition-all`}
                  style={{ width: `${area.recommended_budget_share_pct}%` }}
                  title={`${area.area_name}: ${area.recommended_budget_share_pct}%`}
                />
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-xs">
            {data.top_sales_areas.map((area, idx) => {
              const dots = [
                "bg-indigo-600",
                "bg-cyan-600",
                "bg-emerald-600",
                "bg-amber-500",
                "bg-rose-500",
              ];
              return (
                <div key={area.area_name} className="flex items-center gap-1.5">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${dots[idx % dots.length]}`}
                  />
                  <span className="font-semibold text-slate-800">
                    {area.area_name}
                  </span>
                  <span className="font-mono text-slate-500">
                    {area.recommended_budget_share_pct}%
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Ranked Area Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {data.top_sales_areas.map((area, idx) => (
          <div
            key={area.area_name}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-bold text-white">
                      #{idx + 1} Best Area
                    </span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700">
                      {area.recommended_budget_share_pct}% Budget
                    </span>
                  </div>
                  <h3 className="mt-2 flex items-center gap-1.5 text-lg font-bold text-slate-900">
                    <MapPin className="h-4 w-4 text-indigo-600" />
                    {area.area_name}
                  </h3>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-black text-indigo-600">
                    {area.opportunity_score}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-400">
                    / 100 Score
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {area.cities.map((city) => (
                  <span
                    key={city}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                  >
                    {city}
                  </span>
                ))}
              </div>

              <p className="text-xs leading-relaxed text-slate-700">
                {area.why_this_area}
              </p>

              <div className="rounded-xl bg-slate-50 p-3 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Top Buyer Persona Here:</span>
                  <span className="font-bold text-slate-900">
                    {area.dominant_persona}
                  </span>
                </div>
                <div className="mt-1 flex justify-between text-slate-600">
                  <span>Observed Buyer Signals:</span>
                  <span className="font-semibold text-indigo-700">
                    {area.signal_count} ({area.share_of_demand_pct}% of demand)
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
              <Radio className="h-3.5 w-3.5 text-cyan-600" />
              <span className="text-[11px] font-bold text-slate-500">
                Best Channels:
              </span>
              {area.best_channels.map((ch) => (
                <span
                  key={ch}
                  className="rounded-full bg-cyan-50 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-800"
                >
                  {ch}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Low-Fit Geo Exclusions */}
      {data.geo_exclusions.length > 0 && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-rose-800">
            <Ban className="h-4 w-4" />
            Areas to Exclude Initially (Prevent Wasted Pan-India Ad Spend)
          </div>
          <ul className="mt-2 space-y-1 text-xs text-rose-900">
            {data.geo_exclusions.map((ex, i) => (
              <li key={i}>• {ex}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
