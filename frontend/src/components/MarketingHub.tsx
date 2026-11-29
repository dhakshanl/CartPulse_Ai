"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCheck,
  Copy,
  Download,
  Heart,
  Instagram,
  MessageCircle,
  Rocket,
  Send,
  ShoppingBag,
  X,
} from "lucide-react";
import { PersonaCluster, PersonaDiscoveryResponse } from "@/lib/api";
import { seriesColor } from "@/lib/palette";
import { SectionHeader, Swatch, formatPrice } from "./ui";

interface Props {
  data: PersonaDiscoveryResponse;
  onSimulateAdClick: (persona: PersonaCluster) => void;
  onLaunchCampaign?: (persona: PersonaCluster) => void;
  /** Connected Shopify store, if any. */
  storeName?: string;
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  function copy(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  }
  return { copied, copy };
}

function adKitText(p: PersonaCluster) {
  return [
    `Persona: ${p.persona_name}`,
    `Targeting Keywords: ${p.ad_kit.meta_google_keywords.join(", ")}`,
    `Negative Exclusions: ${p.ad_kit.negative_exclusions.join(", ")}`,
    `Headlines: ${p.ad_kit.ad_headlines.join(" | ")}`,
    `Primary Copy: ${p.ad_kit.ad_primary_copy}`,
    `Instagram Reel Hook: ${p.ad_kit.instagram_reel_hook}`,
    `WhatsApp Recovery DM: ${p.ad_kit.whatsapp_recovery_msg}`,
  ].join("\n");
}

function downloadAdKit(p: PersonaCluster) {
  const blob = new Blob([JSON.stringify(p.ad_kit, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ad-kit-${p.persona_name.replace(/\s+/g, "-").toLowerCase()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function MarketingHub({ data, onSimulateAdClick, onLaunchCampaign, storeName }: Props) {
  const [activeId, setActiveId] = useState<number>(data.personas[0]?.cluster_id ?? 0);
  const [headlineIdx, setHeadlineIdx] = useState(0);
  const [reviewPersona, setReviewPersona] = useState<PersonaCluster | null>(null);
  const { copied, copy } = useCopy();

  useEffect(() => {
    setActiveId(data.personas[0]?.cluster_id ?? 0);
  }, [data]);
  useEffect(() => setHeadlineIdx(0), [activeId]);

  const persona = data.personas.find((p) => p.cluster_id === activeId) ?? data.personas[0];
  if (!persona) return null;
  const color = seriesColor(persona.cluster_id);
  const kit = persona.ad_kit;
  const headline = kit.ad_headlines[headlineIdx] ?? kit.ad_headlines[0] ?? "";
  // Sample personas recommend sample products: don't advertise those for a connected store.
  const sampleOverStore = Boolean(storeName) && !data.research_meta;
  const hero = sampleOverStore ? undefined : persona.recommended_skus[0];

  function handleLaunch() {
    if (!reviewPersona) return;
    (onLaunchCampaign ?? onSimulateAdClick)(reviewPersona);
    setReviewPersona(null);
  }

  return (
    <div className="space-y-6">
      {reviewPersona && (
        <ReviewModal
          persona={reviewPersona}
          onClose={() => setReviewPersona(null)}
          onLaunch={handleLaunch}
        />
      )}

      <SectionHeader
        index="03"
        eyebrow="Pitch"
        title={
          <>
            One message <span className="text-gradient">per buyer</span>, ready to ship
          </>
        }
        description="Gemini wrote each persona its own targeting, ad copy, reel hook and WhatsApp follow-up. Preview them as shoppers would see them."
      />

      {sampleOverStore && (
        <p className="rounded-xl border border-warn/25 bg-warn/[0.06] px-4 py-2.5 text-xs text-fog-200">
          These ad kits come from sample shoppers, so they don&apos;t feature your products. Run{" "}
          <span className="font-semibold text-fog-50">Research real shoppers</span> on one of your products to get
          ads built around {storeName}&apos;s catalog.
        </p>
      )}

      {/* Persona switcher */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {data.personas.map((p) => {
          const active = p.cluster_id === persona.cluster_id;
          return (
            <button
              key={p.cluster_id}
              onClick={() => setActiveId(p.cluster_id)}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-medium transition ${
                active
                  ? "border-white/20 bg-white/[0.08] text-fog-50"
                  : "border-white/[0.06] text-fog-400 hover:border-white/15 hover:text-fog-200"
              }`}
            >
              <Swatch color={seriesColor(p.cluster_id)} />
              {p.persona_name}
              <span className="font-mono text-[10.5px] text-fog-500">{p.share_pct}%</span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_1.25fr]">
        {/* Strategy column */}
        <div className="panel relative overflow-hidden p-6">
          <div className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: color }} />
          <div className="eyebrow">Cluster #{persona.cluster_id} · {persona.signal_count} signals</div>
          <h3 className="mt-1.5 font-display text-2xl font-semibold text-fog-50">{persona.persona_name}</h3>
          <p className="mt-1 text-sm text-fog-400">{persona.tagline}</p>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <ListBlock title="What hurts" items={persona.pain_points} mark="—" />
            <ListBlock title="What makes them buy" items={persona.buying_triggers} mark="+" accent />
          </div>

          <div className="mt-6">
            <div className="text-xs text-fog-500">Target these keywords</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {kit.meta_google_keywords.map((kw) => (
                <span key={kw} className="rounded-md border border-good/20 bg-good/[0.06] px-2 py-1 text-xs text-fog-50">
                  <span className="mr-1 text-good">+</span>
                  {kw}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-4">
            <div className="text-xs text-fog-500">Exclude to stop wasted clicks</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {kit.negative_exclusions.map((kw) => (
                <span key={kw} className="rounded-md border border-bad/20 bg-bad/[0.06] px-2 py-1 text-xs text-fog-200">
                  <span className="mr-1 text-bad">−</span>
                  {kw}
                </span>
              ))}
            </div>
          </div>

          {kit.recommended_bundle_angle && (
            <div className="mt-6 rounded-xl border border-white/[0.06] bg-ink-950/50 p-3.5 text-sm text-fog-200">
              <span className="text-fog-500">Bundle angle → </span>
              {kit.recommended_bundle_angle}
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-2 border-t border-white/[0.05] pt-5">
            <button onClick={() => setReviewPersona(persona)} className="btn-primary">
              <Rocket className="h-4 w-4" />
              Review &amp; launch
            </button>
            <button onClick={() => onSimulateAdClick(persona)} className="btn-ghost">
              Simulate ad click
              <ArrowRight className="h-4 w-4" />
            </button>
            <button onClick={() => copy(`kit-${persona.cluster_id}`, adKitText(persona))} className="btn-ghost">
              {copied === `kit-${persona.cluster_id}` ? <Check className="h-4 w-4 text-good" /> : <Copy className="h-4 w-4" />}
              {copied === `kit-${persona.cluster_id}` ? "Copied" : "Copy kit"}
            </button>
          </div>
        </div>

        {/* Creative previews */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {/* Feed ad */}
          <div className="sm:col-span-2">
            <PreviewLabel
              label="Feed ad"
              onCopy={() => copy("ad", `${headline}\n\n${kit.ad_primary_copy}`)}
              copied={copied === "ad"}
            />
            <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#fafafa] text-[#111]">
              <div className="flex items-center gap-2.5 px-4 py-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: color }}>
                  <ShoppingBag className="h-3.5 w-3.5" />
                </div>
                <div className="leading-tight">
                  <div className="text-[13px] font-semibold">{storeName ?? "Your Store"}</div>
                  <div className="text-[11px] text-[#666]">Sponsored</div>
                </div>
              </div>
              <p className="px-4 pb-3 text-[13px] leading-relaxed text-[#222]">{kit.ad_primary_copy}</p>
              <div
                className="relative flex aspect-[2/1] items-end overflow-hidden p-4"
                style={{ background: `linear-gradient(135deg, ${color}, #11131a 140%)` }}
              >
                {hero?.image_url && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={hero.image_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                )}
                {hero && (
                  <div className="relative rounded-lg bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur">
                    {hero.name} · {formatPrice(hero.price_inr, hero.currency)}
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-[#e5e5e5] px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate text-[14px] font-semibold">{headline}</div>
                  {kit.ad_headlines.length > 1 && (
                    <div className="mt-1 flex gap-1">
                      {kit.ad_headlines.map((_, i) => (
                        <button
                          key={i}
                          onClick={() => setHeadlineIdx(i)}
                          aria-label={`Headline ${i + 1}`}
                          className={`h-1.5 rounded-full transition-all ${i === headlineIdx ? "w-5 bg-[#111]" : "w-1.5 bg-[#ccc]"}`}
                        />
                      ))}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => onSimulateAdClick(persona)}
                  className="shrink-0 rounded-md bg-[#e4e6eb] px-3 py-1.5 text-[13px] font-semibold hover:bg-[#d8dadf]"
                >
                  Shop now
                </button>
              </div>
            </div>
          </div>

          {/* Reel */}
          <div>
            <PreviewLabel
              label="Reel hook"
              icon={<Instagram className="h-3.5 w-3.5" />}
              onCopy={() => copy("ig", kit.instagram_reel_hook)}
              copied={copied === "ig"}
            />
            <div
              className="relative flex aspect-[9/14] flex-col justify-end overflow-hidden rounded-2xl border border-white/[0.08] p-4"
              style={{ background: `radial-gradient(120% 80% at 30% 10%, ${color}cc, #0c0e14 75%)` }}
            >
              <div className="absolute right-3 top-1/2 flex -translate-y-1/2 flex-col gap-4 text-white/90">
                <Heart className="h-5 w-5" />
                <MessageCircle className="h-5 w-5" />
                <Send className="h-5 w-5" />
              </div>
              <div className="absolute inset-x-4 top-4 h-0.5 overflow-hidden rounded-full bg-white/25">
                <div className="h-full w-1/3 bg-white" />
              </div>
              <p className="relative pr-8 font-display text-[17px] font-semibold leading-snug text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.5)]">
                {kit.instagram_reel_hook}
              </p>
            </div>
          </div>

          {/* WhatsApp */}
          <div>
            <PreviewLabel
              label="WhatsApp follow-up"
              icon={<MessageCircle className="h-3.5 w-3.5" />}
              onCopy={() => copy("wa", kit.whatsapp_recovery_msg)}
              copied={copied === "wa"}
            />
            <div className="flex aspect-[9/14] flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b141a]">
              <div className="flex items-center gap-2.5 bg-[#1f2c34] px-3 py-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold text-white" style={{ backgroundColor: color }}>
                  <ShoppingBag className="h-3.5 w-3.5" />
                </div>
                <div className="leading-tight">
                  <div className="text-[12.5px] font-semibold text-[#e9edef]">Your Store</div>
                  <div className="text-[10px] text-[#8696a0]">online</div>
                </div>
              </div>
              <div className="dot-grid flex flex-1 flex-col justify-end gap-2 p-3">
                <div className="max-w-[80%] self-end rounded-lg rounded-tr-none bg-[#005c4b] px-2.5 py-1.5 text-[12px] text-[#e9edef]">
                  Left something in my cart…
                </div>
                <div className="max-w-[90%] rounded-lg rounded-tl-none bg-[#1f2c34] px-2.5 py-2 text-[12.5px] leading-relaxed text-[#e9edef]">
                  {kit.whatsapp_recovery_msg}
                  <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#8696a0]">
                    10:24 <CheckCheck className="h-3 w-3 text-[#53bdeb]" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Demand gap radar */}
      <div className="panel p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warn" />
            <h3 className="font-display text-base font-semibold text-fog-50">Demand gaps</h3>
            <span className="rounded-full bg-warn/10 px-2 py-0.5 font-mono text-[10.5px] text-warn">
              {data.demand_gaps.length} unmet
            </span>
          </div>
          <span className="text-xs text-fog-500">
            People asked, your catalog can&apos;t answer. Stock it or pause ads on it.
          </span>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.demand_gaps.length === 0 ? (
            <div className="text-sm text-fog-500">No unmet demand detected in current signals.</div>
          ) : (
            data.demand_gaps.map((gap) => (
              <div key={gap.signal_id} className="rounded-xl border border-white/[0.06] bg-ink-950/50 p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-fog-400">{gap.category}</span>
                  <span className="font-mono text-fog-500">
                    match <span className="text-warn">{(gap.best_match_score * 100).toFixed(0)}%</span>
                  </span>
                </div>
                <p className="mt-2 text-sm font-medium leading-snug text-fog-50">&ldquo;{gap.query_text}&rdquo;</p>
                <p className="mt-1.5 text-xs text-fog-500">{gap.reason}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function ListBlock({ title, items, mark, accent }: { title: string; items: string[]; mark: string; accent?: boolean }) {
  return (
    <div>
      <div className="text-xs text-fog-500">{title}</div>
      <ul className="mt-2 space-y-1.5">
        {items.map((it, i) => (
          <li key={i} className="flex gap-2 text-sm leading-snug text-fog-200">
            <span className={`font-mono ${accent ? "text-pulse-400" : "text-fog-600"}`}>{mark}</span>
            {it}
          </li>
        ))}
      </ul>
    </div>
  );
}

function PreviewLabel({
  label,
  icon,
  onCopy,
  copied,
}: {
  label: string;
  icon?: React.ReactNode;
  onCopy: () => void;
  copied: boolean;
}) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <span className="eyebrow inline-flex items-center gap-1.5">
        {icon}
        {label}
      </span>
      <button onClick={onCopy} className="inline-flex items-center gap-1 text-[11px] font-medium text-fog-500 hover:text-fog-50">
        {copied ? <Check className="h-3 w-3 text-good" /> : <Copy className="h-3 w-3" />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

function ReviewModal({
  persona,
  onClose,
  onLaunch,
}: {
  persona: PersonaCluster;
  onClose: () => void;
  onLaunch: () => void;
}) {
  const kit = persona.ad_kit;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Review campaign"
        className="panel max-h-[90vh] w-full max-w-2xl animate-fade-up overflow-y-auto bg-ink-850 p-6"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <div className="eyebrow">Review campaign</div>
            <h3 className="mt-1 font-display text-xl font-semibold text-fog-50">{persona.persona_name}</h3>
            <p className="text-xs text-fog-500">{persona.share_pct}% of signals</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-fog-500 hover:bg-white/[0.06] hover:text-fog-50">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5 border-t border-white/[0.05] pt-5 text-sm">
          <div>
            <div className="text-xs text-fog-500">Headlines</div>
            <ol className="mt-1.5 space-y-1">
              {kit.ad_headlines.map((h, i) => (
                <li key={i} className="flex gap-2 font-medium text-fog-50">
                  <span className="font-mono text-xs text-fog-600">{i + 1}</span>
                  {h}
                </li>
              ))}
            </ol>
          </div>
          <div>
            <div className="text-xs text-fog-500">Primary copy</div>
            <p className="mt-1.5 leading-relaxed text-fog-200">{kit.ad_primary_copy}</p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/[0.06] bg-ink-950/50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-fog-500">
                <Instagram className="h-3.5 w-3.5" /> Reel hook
              </div>
              <p className="mt-1.5 text-fog-200">{kit.instagram_reel_hook}</p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-ink-950/50 p-3.5">
              <div className="flex items-center gap-1.5 text-xs text-fog-500">
                <MessageCircle className="h-3.5 w-3.5" /> WhatsApp follow-up
              </div>
              <p className="mt-1.5 text-fog-200">{kit.whatsapp_recovery_msg}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {kit.meta_google_keywords.map((kw) => (
              <span key={kw} className="rounded-md bg-good/[0.08] px-2 py-0.5 text-xs text-fog-50">
                + {kw}
              </span>
            ))}
            {kit.negative_exclusions.map((kw) => (
              <span key={kw} className="rounded-md bg-bad/[0.08] px-2 py-0.5 text-xs text-fog-200">
                − {kw}
              </span>
            ))}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.05] pt-5">
          <button onClick={() => downloadAdKit(persona)} className="btn-ghost text-xs">
            <Download className="h-3.5 w-3.5" />
            JSON
          </button>
          <button onClick={onClose} className="btn-ghost text-xs">
            Cancel
          </button>
          <button onClick={onLaunch} className="btn-primary text-xs">
            <Rocket className="h-3.5 w-3.5" />
            Launch campaign (simulated)
          </button>
        </div>
      </div>
    </div>
  );
}
