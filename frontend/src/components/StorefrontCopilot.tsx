"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  ExternalLink,
  CheckCircle2,
  Mic,
  MicOff,
  Minus,
  Plus,
  ShoppingCart,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { api, CopilotResponse, PersonaCluster, Product, ResearchSnapshot } from "@/lib/api";
import { SERIES, seriesColor } from "@/lib/palette";
import { SectionHeader, Swatch, formatPrice } from "./ui";

interface Props {
  catalog: Product[];
  activeAdPersona: PersonaCluster | null;
  utmPersonaId?: number | null;
  topAreaName?: string;
  /** Researched personas to score against instead of the sample set. */
  research?: ResearchSnapshot | null;
  researchQuery?: string;
  /** Seller's imported catalog (e.g. Shopify), sent with copilot calls. */
  importedCatalog?: Product[] | null;
  storeName?: string;
  /** Shopper who arrived from an ad link sent outside the app (e.g. Telegram). */
  landing?: AdLanding | null;
}

export interface AdLanding {
  source: string;
  personaName: string;
  headline: string;
  query: string;
  campaign: string;
}

interface DemoReceipt {
  orderId: string;
  items: Product[];
  totalInr: number;
  persona: string;
  utmSource: string;
  targetArea: string;
}

const QUICK_INTENTS = [
  { label: "Haldi outfit + jewelry", q: "haldi mustard kurta set and chandbali earrings", max: "3000" },
  { label: "Anti-tarnish gift", q: "waterproof anti tarnish gold hoops and necklace gift", max: "1600" },
  { label: "Hostel acne kit", q: "salicylic acne serum and matte gel sunscreen", max: "1200" },
  { label: "Diwali candle hamper", q: "handmade soy candle gift hamper", max: "2000" },
];

function categoryColor(category: string, categories: string[]): string {
  const idx = Math.max(0, categories.indexOf(category));
  return SERIES[idx % SERIES.length];
}

export default function StorefrontCopilot({
  catalog,
  activeAdPersona,
  utmPersonaId = null,
  topAreaName = "Mumbai & Coastal West",
  research = null,
  researchQuery,
  importedCatalog = null,
  storeName,
  landing = null,
}: Props) {
  const currency = catalog.find((p) => p.currency)?.currency;
  const money = (n: number) => formatPrice(n, currency);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [query, setQuery] = useState<string>("haldi mustard kurta set and lightweight earrings under 3000");
  const [budget, setBudget] = useState<string>("3000");
  const [askedQuery, setAskedQuery] = useState<string | null>(null);
  const [copilotRes, setCopilotRes] = useState<CopilotResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [streamingMessage, setStreamingMessage] = useState<string>("");
  const [copilotError, setCopilotError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [cart, setCart] = useState<Product[]>([]);
  const [receipt, setReceipt] = useState<DemoReceipt | null>(null);
  const [bump, setBump] = useState(false);
  const messageRef = useRef<string>("");

  const productCategories = useMemo(() => Array.from(new Set(catalog.map((p) => p.category))), [catalog]);
  const categories = useMemo(() => ["All", ...productCategories], [productCategories]);
  const visibleCatalog = useMemo(
    () => (selectedCategory === "All" ? catalog : catalog.filter((p) => p.category === selectedCategory)),
    [catalog, selectedCategory]
  );
  const bundleSkus = useMemo(
    () => new Set(copilotRes?.bundle_products.map((p) => p.sku) ?? []),
    [copilotRes]
  );

  function startVoiceInput() {
    type SpeechRecCtor = new () => {
      lang: string;
      interimResults: boolean;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onend: () => void;
      onerror: () => void;
      start: () => void;
    };
    const w = window as unknown as {
      SpeechRecognition?: SpeechRecCtor;
      webkitSpeechRecognition?: SpeechRecCtor;
    };
    const Rec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Rec) return;
    const rec = new Rec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript;
      if (text) setQuery(text);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.start();
  }

  // A connected store replaces the sample catalog: drop sample-store defaults and the old cart.
  useEffect(() => {
    if (!storeName) return;
    setQuery("");
    setBudget("");
    setCopilotRes(null);
    setAskedQuery(null);
    setCart([]);
    setReceipt(null);
    setSelectedCategory("All");
  }, [storeName]);

  // Quick picks come from the connected store's own categories.
  const quickIntents = importedCatalog
    ? productCategories.slice(0, 4).map((c) => ({ label: c, q: c, max: "" }))
    : QUICK_INTENTS;

  // After a research run, start the copilot from the researched product.
  useEffect(() => {
    if (!researchQuery || activeAdPersona) return;
    setQuery(researchQuery);
    setBudget("");
    setCopilotRes(null);
    setAskedQuery(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [researchQuery]);

  useEffect(() => {
    if (!activeAdPersona) return;
    const adQuery = activeAdPersona.sample_signals[0] || activeAdPersona.top_keywords.join(" ");
    setQuery(adQuery);
    setBudget("");
    runCopilot(adQuery, undefined, utmPersonaId ?? activeAdPersona.cluster_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAdPersona, utmPersonaId]);

  // Arrived from an ad link (e.g. tapped "Shop" in Telegram): ask what that shopper would ask.
  useEffect(() => {
    if (!landing || activeAdPersona) return;
    setQuery(landing.query);
    setBudget("");
    runCopilot(landing.query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landing]);

  async function runCopilot(q: string, maxBudget?: number, personaId?: number) {
    setAskedQuery(q);
    setLoading(true);
    setStreaming(true);
    setStreamingMessage("");
    setCopilotError(null);
    messageRef.current = "";
    try {
      let dataReceived = false;
      for await (const event of api.copilotRecommendStream(q, maxBudget, personaId, research, importedCatalog)) {
        if (event.type === "data") {
          dataReceived = true;
          setCopilotRes({
            query: event.query || q,
            detected_persona: event.detected_persona || null,
            soft_memberships: event.soft_memberships || [],
            bundle_products: event.bundle_products || [],
            bundle_total_inr: event.bundle_total_inr || 0,
            copilot_message: "",
            is_demand_gap: event.is_demand_gap || false,
            evidence: event.evidence || [],
            budget_inr: event.budget_inr ?? null,
            budget_source: event.budget_source ?? null,
          });
        } else if (event.type === "message_chunk" && event.content) {
          messageRef.current += event.content;
          setStreamingMessage(messageRef.current);
        } else if (event.type === "done") {
          setCopilotRes((prev) => (prev ? { ...prev, copilot_message: messageRef.current.trim() } : null));
        }
      }
      if (!dataReceived) {
        setCopilotRes(await api.copilotRecommend(q, maxBudget, personaId, research, importedCatalog));
      }
    } catch {
      try {
        setCopilotRes(await api.copilotRecommend(q, maxBudget, personaId, research, importedCatalog));
      } catch (err) {
        setCopilotRes(null);
        setCopilotError(err instanceof Error ? err.message : "Copilot unavailable.");
      }
    } finally {
      setLoading(false);
      setStreaming(false);
    }
  }

  function handleSubmit(e: { preventDefault: () => void }) {
    e.preventDefault();
    if (!query.trim() || loading) return;
    runCopilot(query.trim(), budget ? Number(budget) : undefined, utmPersonaId ?? activeAdPersona?.cluster_id);
  }

  function addToCart(items: Product[]) {
    setCart((prev) => [...prev, ...items]);
    setReceipt(null);
    setBump(true);
    setTimeout(() => setBump(false), 350);
  }

  function removeOne(sku: string) {
    setCart((prev) => {
      const i = prev.findIndex((p) => p.sku === sku);
      return i < 0 ? prev : [...prev.slice(0, i), ...prev.slice(i + 1)];
    });
  }

  function completeDemoCheckout() {
    if (cart.length === 0) return;
    setReceipt({
      orderId: `CP-DEMO-${Math.floor(100000 + Math.random() * 900000)}`,
      items: [...cart],
      totalInr: cart.reduce((sum, item) => sum + item.price_inr, 0),
      persona:
        activeAdPersona?.persona_name || landing?.personaName || copilotRes?.detected_persona || "Direct Storefront Shopper",
      utmSource: activeAdPersona
        ? `meta_ig_ad / cluster_${activeAdPersona.cluster_id}`
        : landing
          ? `${landing.source} / ${landing.campaign}`
          : "storefront_ai_copilot",
      targetArea: topAreaName,
    });
    setCart([]);
  }

  const cartTotal = cart.reduce((sum, item) => sum + item.price_inr, 0);
  const cartLines = useMemo(() => {
    const map = new Map<string, { product: Product; qty: number }>();
    for (const p of cart) {
      const line = map.get(p.sku);
      if (line) line.qty += 1;
      else map.set(p.sku, { product: p, qty: 1 });
    }
    return Array.from(map.values());
  }, [cart]);

  const message = streaming ? streamingMessage : copilotRes?.copilot_message;

  return (
    <div className="space-y-6">
      <SectionHeader
        index="04"
        eyebrow="Purchase"
        title={
          <>
            From ad click to <span className="text-gradient">full cart</span> in one ask
          </>
        }
        description="A shopping copilot grounded only in in-stock SKUs. It recognizes which persona just landed and builds their bundle."
      />

      {/* Landing context */}
      {activeAdPersona && (
        <div className="panel relative flex flex-wrap items-center gap-4 overflow-hidden p-4">
          <div className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: seriesColor(activeAdPersona.cluster_id) }} />
          <div className="min-w-0 flex-1 pl-2">
            <div className="eyebrow">Ad click landed · persona detected from UTM</div>
            <div className="mt-1 truncate text-sm text-fog-50">
              <span className="font-semibold">{activeAdPersona.persona_name}</span>
              <span className="text-fog-500"> — “{activeAdPersona.ad_kit.ad_headlines[0]}”</span>
            </div>
            <div className="mt-1 truncate font-mono text-[10.5px] text-fog-600">
              ?utm_source=meta&utm_campaign=persona_{activeAdPersona.cluster_id}
            </div>
          </div>
          <span className="chip border-pulse-400/30 text-pulse-300">
            <span className="h-1.5 w-1.5 rounded-full bg-pulse-400" />
            Copilot primed
          </span>
        </div>
      )}
      {!activeAdPersona && landing && (
        <div className="panel relative flex flex-wrap items-center gap-4 overflow-hidden p-4">
          <div className="absolute inset-y-0 left-0 w-[3px] bg-[#2aabee]" />
          <div className="min-w-0 flex-1 pl-2">
            <div className="eyebrow">Ad click landed · from {landing.source}</div>
            <div className="mt-1 truncate text-sm text-fog-50">
              <span className="font-semibold">{landing.personaName}</span>
              <span className="text-fog-500"> — “{landing.headline}”</span>
            </div>
            <div className="mt-1 truncate font-mono text-[10.5px] text-fog-600">
              ?utm_source={landing.source}&utm_campaign={landing.campaign}
            </div>
          </div>
          <span className="chip border-pulse-400/30 text-pulse-300">
            <span className="h-1.5 w-1.5 rounded-full bg-pulse-400" />
            Copilot primed
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[400px_1fr]">
        {/* Copilot + cart */}
        <div className="space-y-6 xl:sticky xl:top-24 xl:self-start">
          <div className="panel flex flex-col overflow-hidden">
            <div className="flex items-center gap-2.5 border-b border-white/[0.05] px-5 py-3.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-pulse-400/10">
                <Sparkles className="h-3.5 w-3.5 text-pulse-400" />
              </div>
              <div className="leading-tight">
                <div className="text-sm font-semibold text-fog-50">Shopping copilot</div>
                <div className="text-[11px] text-fog-500">
                  Grounded in live stock ·{" "}
                  {research
                    ? "personas from your research"
                    : importedCatalog
                      ? "run Research on your store's products to add personas"
                      : "personas from sample data"}
                </div>
              </div>
            </div>

            <div className="max-h-[520px] min-h-[180px] space-y-3 overflow-y-auto px-5 py-4">
              {!askedQuery && !copilotRes && (
                <div className="py-4 text-center text-sm text-fog-500">
                  Ask for anything: an occasion, a budget, a problem to solve.
                </div>
              )}
              {askedQuery && (
                <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-white/[0.07] px-3.5 py-2.5 text-sm text-fog-50">
                  {askedQuery}
                </div>
              )}
              {(loading || copilotRes) && (
                <div className="max-w-[95%] space-y-3">
                  {copilotRes?.detected_persona && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-fog-500">Reads as</span>
                      {copilotRes.soft_memberships.slice(0, 2).map((m) => (
                        <span key={m.cluster_id} className="chip py-0.5 text-[11px]">
                          <Swatch color={seriesColor(m.cluster_id)} size={6} />
                          {m.percentage_label}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="rounded-2xl rounded-bl-md border border-white/[0.06] bg-ink-950/60 px-3.5 py-3 text-sm leading-relaxed text-fog-200">
                    {message ? (
                      <>
                        {message}
                        {streaming && <span className="ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 animate-pulse bg-pulse-400" />}
                      </>
                    ) : (
                      <span className="inline-flex gap-1">
                        {[0, 1, 2].map((i) => (
                          <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-fog-500" style={{ animationDelay: `${i * 120}ms` }} />
                        ))}
                      </span>
                    )}
                  </div>

                  {copilotRes?.budget_inr ? (
                    <div className="flex items-center gap-1.5 px-1 text-[11px] text-fog-500">
                      <span className="rounded-md bg-white/[0.05] px-1.5 py-0.5 font-mono text-fog-200">
                        Budget {money(copilotRes.budget_inr)}
                      </span>
                      {copilotRes.budget_source === "query" ? "read from the shopper's message" : "from the budget box"}
                    </div>
                  ) : null}

                  {copilotRes && copilotRes.bundle_products.length > 0 && (
                    <div className="rounded-2xl border border-white/[0.06] bg-ink-950/40 p-3">
                      <div className="flex items-center justify-between px-1 text-xs">
                        <span className="text-fog-500">Suggested bundle</span>
                        <span className="font-mono text-fog-50">{money(copilotRes.bundle_total_inr)}</span>
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {copilotRes.bundle_products.map((p) => (
                          <div key={p.sku} className="flex items-center gap-2.5 rounded-lg bg-white/[0.03] px-2.5 py-2 text-xs">
                            {p.image_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={p.image_url} alt="" className="h-6 w-6 shrink-0 rounded-md object-cover" loading="lazy" />
                            ) : (
                              <span className="h-6 w-6 shrink-0 rounded-md" style={{ background: `linear-gradient(135deg, ${categoryColor(p.category, productCategories)}, #11131a)` }} />
                            )}
                            <span className="min-w-0 flex-1 truncate text-fog-50">{p.name}</span>
                            <span className="font-mono text-fog-400">{money(p.price_inr)}</span>
                          </div>
                        ))}
                      </div>
                      <button onClick={() => addToCart(copilotRes.bundle_products)} className="btn-primary mt-3 w-full">
                        <ShoppingCart className="h-4 w-4" />
                        Add bundle to cart
                      </button>
                    </div>
                  )}

                  {(copilotRes?.evidence?.length ?? 0) > 0 && (
                    <details className="group rounded-xl border border-white/[0.05] px-3 py-2 text-xs">
                      <summary className="cursor-pointer list-none text-fog-500 hover:text-fog-200">
                        <span className="mr-1 inline-block transition group-open:rotate-90">›</span>
                        Why this match · {copilotRes!.evidence.length} sources
                      </summary>
                      <div className="mt-2 space-y-1.5">
                        {copilotRes!.evidence.map((evi, idx) => (
                          <div key={idx} className="flex gap-2 leading-relaxed text-fog-400">
                            <span className="shrink-0 font-mono text-[10px] text-fog-600">
                              {evi.source === "catalog" ? "CAT" : "REV"}
                            </span>
                            <span>
                              {evi.sku && <code className="mr-1 font-mono text-fog-200">{evi.sku}</code>}
                              {evi.text}
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}
              {copilotError && <p className="text-xs text-bad">{copilotError}</p>}
            </div>

            <div className="border-t border-white/[0.05] p-3">
              <div className="mb-2 flex gap-1.5 overflow-x-auto">
                {quickIntents.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      setQuery(item.q);
                      setBudget(item.max);
                      runCopilot(item.q, item.max ? Number(item.max) : undefined, utmPersonaId ?? activeAdPersona?.cluster_id);
                    }}
                    className="shrink-0 rounded-full border border-white/[0.07] px-2.5 py-1 text-[11px] text-fog-400 transition hover:border-white/20 hover:text-fog-50 disabled:opacity-40"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <form onSubmit={handleSubmit} className="rounded-xl border border-white/[0.08] bg-ink-950/70 p-2 transition focus-within:border-pulse-400/50">
                <textarea
                  rows={2}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) handleSubmit(e);
                  }}
                  placeholder="Describe what you need…"
                  className="w-full resize-none bg-transparent px-1.5 text-sm text-fog-50 placeholder:text-fog-600 outline-none"
                />
                <div className="mt-1 flex items-center gap-2">
                  <div className="flex items-center gap-1 rounded-lg bg-white/[0.04] px-2 py-1 text-xs text-fog-500">
                    ₹
                    <input
                      type="number"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      placeholder="max"
                      className="w-16 bg-transparent text-fog-50 placeholder:text-fog-600 outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={startVoiceInput}
                    title="Voice query"
                    className={`rounded-lg p-1.5 transition ${listening ? "bg-bad/15 text-bad" : "text-fog-500 hover:bg-white/[0.05] hover:text-fog-50"}`}
                  >
                    {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  </button>
                  <button type="submit" disabled={loading || !query.trim()} aria-label="Ask copilot" className="btn-primary ml-auto h-8 w-8 rounded-lg p-0">
                    <ArrowUp className="h-4 w-4" />
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Cart */}
          <div className={`panel p-5 transition ${bump ? "scale-[1.015] !border-pulse-400/40" : ""}`}>
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-fog-50">
                <ShoppingCart className="h-4 w-4 text-fog-400" />
                Cart
                <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10.5px] text-fog-400">{cart.length}</span>
              </h3>
              {cart.length > 0 && (
                <button onClick={() => setCart([])} className="inline-flex items-center gap-1 text-xs text-fog-500 hover:text-bad">
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>

            {cart.length === 0 && !receipt && (
              <p className="mt-3 text-xs text-fog-500">Empty. Ask the copilot or add products from the shelf.</p>
            )}

            {cartLines.length > 0 && (
              <div className="mt-3 space-y-2">
                {cartLines.map(({ product, qty }) => (
                  <div key={product.sku} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate text-fog-200">{product.name}</span>
                    <div className="flex items-center rounded-md border border-white/[0.07]">
                      <button onClick={() => removeOne(product.sku)} aria-label="Remove one" className="p-1 text-fog-500 hover:text-fog-50">
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center font-mono text-xs text-fog-50">{qty}</span>
                      <button onClick={() => addToCart([product])} aria-label="Add one" className="p-1 text-fog-500 hover:text-fog-50">
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="w-16 text-right font-mono text-xs text-fog-50">{money(product.price_inr * qty)}</span>
                  </div>
                ))}
                <div className="flex items-baseline justify-between border-t border-white/[0.05] pt-3">
                  <span className="text-sm text-fog-400">Total</span>
                  <span className="font-display text-xl font-semibold text-fog-50">{money(cartTotal)}</span>
                </div>
                <button onClick={completeDemoCheckout} className="btn-primary w-full">
                  <CheckCircle2 className="h-4 w-4" />
                  Demo checkout (simulated)
                </button>
              </div>
            )}

            {receipt && (
              <div className="relative mt-4 animate-fade-up rounded-xl bg-fog-50 p-4 font-mono text-[11.5px] text-ink-900">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">DEMO ORDER</span>
                  <span>{receipt.orderId}</span>
                </div>
                <div className="my-3 border-t border-dashed border-ink-900/25" />
                {receipt.items.map((it, i) => (
                  <div key={`${it.sku}-${i}`} className="flex justify-between gap-3">
                    <span className="truncate">{it.name}</span>
                    <span>{money(it.price_inr)}</span>
                  </div>
                ))}
                <div className="my-3 border-t border-dashed border-ink-900/25" />
                <div className="flex justify-between text-sm font-semibold">
                  <span>TOTAL</span>
                  <span>{money(receipt.totalInr)}</span>
                </div>
                <div className="mt-3 space-y-0.5 text-[10.5px] text-ink-900/70">
                  <div>persona · {receipt.persona}</div>
                  <div>source · {receipt.utmSource}</div>
                  <div>area · {receipt.targetArea}</div>
                </div>
                <div className="mt-3 text-[10px] text-ink-900/50">Simulated for attribution demo. No payment processed.</div>
              </div>
            )}
          </div>
        </div>

        {/* Shelf */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-base font-semibold text-fog-50">
              Storefront
              {storeName && <span className="ml-2 text-sm font-normal text-[#95bf47]">· {storeName}</span>}{" "}
              <span className="font-mono text-xs font-normal text-fog-500">{visibleCatalog.length} SKUs</span>
            </h3>
            <div className="flex flex-wrap gap-1">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    selectedCategory === cat ? "bg-white/[0.1] text-fog-50 ring-1 ring-white/15" : "text-fog-500 hover:text-fog-200"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
            {visibleCatalog.map((product) => {
              const color = categoryColor(product.category, productCategories);
              const inBundle = bundleSkus.has(product.sku);
              const out = product.stock <= 0;
              return (
                <div
                  key={product.sku}
                  className={`panel panel-hover group flex flex-col overflow-hidden ${inBundle ? "!border-pulse-400/40 ring-1 ring-pulse-400/20" : ""}`}
                >
                  <div
                    className={`relative overflow-hidden ${product.image_url ? "h-44 bg-white" : "h-28"}`}
                    style={product.image_url ? undefined : { background: `radial-gradient(120% 120% at 20% 0%, ${color}55, transparent 60%), linear-gradient(160deg, #1b1f2b, #0c0e14)` }}
                  >
                    {product.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={product.image_url}
                        alt={product.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <>
                        <div className="dot-grid absolute inset-0 opacity-40" />
                        <div className="absolute bottom-3 left-4 font-display text-4xl font-semibold tracking-tighter text-white/[0.08]">
                          {product.sku}
                        </div>
                      </>
                    )}
                    <div className="absolute left-3 top-3 flex gap-1.5">
                      <span className="rounded-md bg-black/40 px-2 py-0.5 text-[10.5px] text-fog-200 backdrop-blur">{product.category}</span>
                      {inBundle && (
                        <span className="rounded-md bg-pulse-400 px-2 py-0.5 text-[10.5px] font-semibold text-ink-950">copilot pick</span>
                      )}
                    </div>
                    {product.rating > 0 && (
                      <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-md bg-black/40 px-1.5 py-0.5 text-[10.5px] text-fog-50 backdrop-blur">
                        <Star className="h-3 w-3 fill-warn text-warn" />
                        {product.rating}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-4">
                    <h4 className="text-sm font-semibold leading-snug text-fog-50">
                      {product.url ? (
                        <a href={product.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 hover:underline">
                          {product.name}
                          <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-fog-500" />
                        </a>
                      ) : (
                        product.name
                      )}
                    </h4>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-fog-500">{product.highlights}</p>
                    <div className="mt-auto flex items-center justify-between pt-4">
                      <div>
                        <div className="font-display text-lg font-semibold text-fog-50">{money(product.price_inr)}</div>
                        <div
                          className={`text-[10.5px] ${
                            out ? "text-bad" : product.stock_known !== false && product.stock < 10 ? "text-warn" : "text-fog-600"
                          }`}
                        >
                          {out
                            ? "Out of stock"
                            : product.stock_known === false
                              ? "In stock"
                              : product.stock < 10
                                ? `Only ${product.stock} left`
                                : `${product.stock} in stock`}
                        </div>
                      </div>
                      <button
                        onClick={() => addToCart([product])}
                        disabled={out}
                        aria-label={`Add ${product.name}`}
                        className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 text-fog-200 transition hover:border-pulse-400 hover:bg-pulse-400 hover:text-ink-950 disabled:opacity-30"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
