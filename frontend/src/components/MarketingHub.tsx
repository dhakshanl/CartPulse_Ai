"use client";

import React, { useState } from "react";
import {
  Megaphone,
  Ban,
  Check,
  Copy,
  AlertTriangle,
  ArrowRight,
  Target,
  Instagram,
  MessageCircle,
  X,
  Rocket,
  ExternalLink,
  Download,
} from "lucide-react";
import { PersonaCluster, PersonaDiscoveryResponse } from "@/lib/api";

interface Props {
  data: PersonaDiscoveryResponse;
  onSimulateAdClick: (persona: PersonaCluster) => void;
  onLaunchCampaign?: (persona: PersonaCluster) => void;
}

export default function MarketingHub({ data, onSimulateAdClick, onLaunchCampaign }: Props) {
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState<string | null>(null);
  const [reviewPersona, setReviewPersona] = useState<PersonaCluster | null>(null);

  function copyText(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedSnippet(key);
    setTimeout(() => setCopiedSnippet(null), 1500);
  }

  function copyAdKit(p: PersonaCluster) {
    const text = [
      `Persona: ${p.persona_name}`,
      `Targeting Keywords: ${p.ad_kit.meta_google_keywords.join(", ")}`,
      `Negative Exclusions: ${p.ad_kit.negative_exclusions.join(", ")}`,
      `Headlines: ${p.ad_kit.ad_headlines.join(" | ")}`,
      `Primary Copy: ${p.ad_kit.ad_primary_copy}`,
      `Instagram Reel Hook: ${p.ad_kit.instagram_reel_hook}`,
      `WhatsApp Recovery DM: ${p.ad_kit.whatsapp_recovery_msg}`,
    ].join("\n");
    navigator.clipboard.writeText(text);
    setCopiedId(p.cluster_id);
    setTimeout(() => setCopiedId(null), 1800);
  }

  function openReview(p: PersonaCluster) {
    setReviewPersona(p);
  }

  function handleLaunch() {
    if (reviewPersona) {
      if (onLaunchCampaign) {
        onLaunchCampaign(reviewPersona);
      } else {
        onSimulateAdClick(reviewPersona);
      }
      setReviewPersona(null);
    }
  }

  function downloadAdKit(p: PersonaCluster) {
    const json = JSON.stringify(p.ad_kit, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ad-kit-${p.persona_name.replace(/\s+/g, "-").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Review Campaign Modal */}
      {reviewPersona && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Review Campaign</h3>
                <p className="text-xs text-slate-500">
                  {reviewPersona.persona_name} • {reviewPersona.share_pct}% of signals
                </p>
              </div>
              <button
                onClick={() => setReviewPersona(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
              <div>
                <div className="text-xs font-bold uppercase text-slate-500">Headlines</div>
                <div className="mt-1 space-y-1">
                  {reviewPersona.ad_kit.ad_headlines.map((h, i) => (
                    <div key={i} className="text-sm font-semibold text-slate-900">{h}</div>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold uppercase text-slate-500">Primary Copy</div>
                <p className="mt-1 text-sm text-slate-700">{reviewPersona.ad_kit.ad_primary_copy}</p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-pink-200 bg-pink-50/70 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-pink-700">
                    <Instagram className="h-3.5 w-3.5" />
                    Instagram Reel Hook
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-pink-950">{reviewPersona.ad_kit.instagram_reel_hook}</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-emerald-700">
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp Cart / DM Follow-Up
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-emerald-950">{reviewPersona.ad_kit.whatsapp_recovery_msg}</p>
                </div>
              </div>
              <div>
                <div className="text-xs font-bold uppercase text-slate-500">Target Keywords</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {reviewPersona.ad_kit.meta_google_keywords.map((kw, i) => (
                    <span key={i} className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                      + {kw}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold uppercase text-rose-500">Negative Exclusions</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {reviewPersona.ad_kit.negative_exclusions.map((neg, i) => (
                    <span key={i} className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700">
                      − {neg}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                onClick={() => downloadAdKit(reviewPersona)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download JSON
              </button>
              <button
                onClick={() => setReviewPersona(null)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={handleLaunch}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Rocket className="h-3.5 w-3.5" />
                Launch Campaign
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Persona Ad-Kit Cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {data.personas.map((persona) => (
          <div
            key={persona.cluster_id}
            className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                      Cluster #{persona.cluster_id} • {persona.share_pct}% share
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      {persona.signal_count} signals
                    </span>
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-slate-900">
                    {persona.persona_name}
                  </h3>
                  <p className="text-xs text-slate-600">{persona.tagline}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => copyAdKit(persona)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {copiedId === persona.cluster_id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Ad Kit
                      </>
                    )}
                  </button>
                  <button
                    onClick={() => openReview(persona)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Review & Launch
                  </button>
                </div>
              </div>

              {/* Pain Points & Triggers */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-3">
                  <div className="text-xs font-bold uppercase text-slate-500">
                    Buyer Pain Points
                  </div>
                  <ul className="mt-1.5 space-y-1 text-xs text-slate-700">
                    {persona.pain_points.map((pt, i) => (
                      <li key={i}>• {pt}</li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-xl bg-emerald-50/70 p-3">
                  <div className="text-xs font-bold uppercase text-emerald-700">
                    Buying Triggers
                  </div>
                  <ul className="mt-1.5 space-y-1 text-xs text-emerald-950">
                    {persona.buying_triggers.map((tr, i) => (
                      <li key={i}>• {tr}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Meta/Google Target Keywords & Exclusions */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <Target className="h-3.5 w-3.5 text-indigo-600" />
                  Target Audience Keywords (Meta / Google)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {persona.ad_kit.meta_google_keywords.map((kw, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700"
                    >
                      + {kw}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700">
                  <Ban className="h-3.5 w-3.5" />
                  Negative Exclusions (Stop Wasted Clicks)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {persona.ad_kit.negative_exclusions.map((neg, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700"
                    >
                      − {neg}
                    </span>
                  ))}
                </div>
              </div>

              {/* Ad Copy + IG Reel + WhatsApp Recovery Preview */}
              <div className="space-y-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-900 p-4 text-white">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                    <Megaphone className="h-3.5 w-3.5" />
                    AI-Generated Meta / Ad Preview
                  </div>
                  <div className="mt-1.5 text-sm font-bold">
                    {persona.ad_kit.ad_headlines[0]}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">
                    {persona.ad_kit.ad_primary_copy}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-pink-200 bg-pink-50/70 p-3">
                    <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase text-pink-700">
                      <span className="flex items-center gap-1.5">
                        <Instagram className="h-3.5 w-3.5" />
                        Instagram Reel Hook
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(`ig-${persona.cluster_id}`, persona.ad_kit.instagram_reel_hook)
                        }
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold text-pink-700 hover:bg-pink-100"
                      >
                        {copiedSnippet === `ig-${persona.cluster_id}` ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-pink-950">
                      {persona.ad_kit.instagram_reel_hook}
                    </p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                    <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase text-emerald-700">
                      <span className="flex items-center gap-1.5">
                        <MessageCircle className="h-3.5 w-3.5" />
                        WhatsApp Cart / DM Follow-Up
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyText(`wa-${persona.cluster_id}`, persona.ad_kit.whatsapp_recovery_msg)
                        }
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-100"
                      >
                        {copiedSnippet === `wa-${persona.cluster_id}` ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-emerald-950">
                      {persona.ad_kit.whatsapp_recovery_msg}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
              <div className="text-xs text-slate-500">
                Top SKUs:{" "}
                <span className="font-semibold text-slate-700">
                  {persona.recommended_skus.map((s) => s.sku).join(", ")}
                </span>
              </div>
              <button
                onClick={() => onSimulateAdClick(persona)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
              >
                Simulate Ad Click &rarr; Store
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Demand-Gap Radar */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-6">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-5 w-5 text-amber-600" />
          <h3 className="text-base font-bold text-slate-900">
            Demand-Gap Radar (Unmet Buyer Intent &amp; Out-of-Stock Alerts)
          </h3>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          High-intent queries and cart-exit objections with weak catalog match
          — pause ads on these or stock the missing SKU.
        </p>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {data.demand_gaps.length === 0 ? (
            <div className="text-xs text-slate-500">
              No unmet demand gaps detected in current signals.
            </div>
          ) : (
            data.demand_gaps.map((gap) => (
              <div
                key={gap.signal_id}
                className="rounded-xl border border-amber-200 bg-white p-4"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-700">
                    {gap.category}
                  </span>
                  <span className="font-mono text-slate-500">
                    Match: {(gap.best_match_score * 100).toFixed(0)}%
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  &ldquo;{gap.query_text}&rdquo;
                </p>
                <p className="mt-1 text-xs text-slate-600">{gap.reason}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
