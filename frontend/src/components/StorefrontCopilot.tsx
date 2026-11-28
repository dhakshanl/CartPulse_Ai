"use client";

import React, { useEffect, useMemo, useState, useRef } from "react";
import {
  ShoppingCart,
  Sparkles,
  Plus,
  Trash2,
  Star,
  Tag,
  Mic,
  MicOff,
  CheckCircle2,
  Rocket,
  ExternalLink,
  Loader2,
} from "lucide-react";
import {
  api,
  CopilotResponse,
  CopilotStreamEvent,
  EvidenceSnippet,
  PersonaCluster,
  Product,
  MembershipScore,
} from "@/lib/api";

interface Campaign {
  id: string;
  personaId: number;
  personaName: string;
  headline: string;
  utmParams: string;
  createdAt: string;
}

interface Props {
  catalog: Product[];
  activeAdPersona: PersonaCluster | null;
  utmPersonaId?: number | null;
  campaigns?: Campaign[];
  topAreaName?: string;
}

interface DemoReceipt {
  orderId: string;
  items: Product[];
  totalInr: number;
  persona: string;
  utmSource: string;
  targetArea: string;
}

export default function StorefrontCopilot({
  catalog,
  activeAdPersona,
  utmPersonaId = null,
  campaigns = [],
  topAreaName = "Mumbai & Coastal West",
}: Props) {
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [query, setQuery] = useState<string>(
    "haldi mustard kurta set and lightweight earrings under 3000"
  );
  const [budget, setBudget] = useState<string>("3000");
  const [copilotRes, setCopilotRes] = useState<CopilotResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [streamingMessage, setStreamingMessage] = useState<string>("");
  const [listening, setListening] = useState(false);
  const [cart, setCart] = useState<Product[]>([]);
  const [receipt, setReceipt] = useState<DemoReceipt | null>(null);
  const messageRef = useRef<string>("");

  const QUICK_INTENTS = [
    { label: "Haldi Outfit + Jewelry", q: "haldi mustard kurta set and chandbali earrings", max: "3000" },
    { label: "Anti-Tarnish Gift", q: "waterproof anti tarnish gold hoops and necklace gift", max: "1600" },
    { label: "Acne Hostel Skincare", q: "salicylic acne serum and matte gel sunscreen", max: "1200" },
    { label: "Diwali Candle Hamper", q: "handmade soy candle gift hamper", max: "2000" },
  ];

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

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(catalog.map((p) => p.category)))],
    [catalog]
  );

  const visibleCatalog = useMemo(
    () =>
      selectedCategory === "All"
        ? catalog
        : catalog.filter((p) => p.category === selectedCategory),
    [catalog, selectedCategory]
  );

  useEffect(() => {
    if (!activeAdPersona) return;
    const adQuery =
      activeAdPersona.sample_signals[0] ||
      activeAdPersona.top_keywords.join(" ");
    setQuery(adQuery);
    setBudget("");
    const pid = utmPersonaId ?? activeAdPersona.cluster_id;
    runCopilot(adQuery, undefined, pid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAdPersona, utmPersonaId]);

  async function runCopilot(
    q: string,
    maxBudget?: number,
    utmPersonaId?: number
  ) {
    setLoading(true);
    setStreaming(true);
    setStreamingMessage("");
    messageRef.current = "";
    try {
      // Try streaming first
      const stream = api.copilotRecommendStream(q, maxBudget, utmPersonaId);
      let dataReceived = false;
      for await (const event of stream) {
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
          });
        } else if (event.type === "message_chunk" && event.content) {
          messageRef.current += event.content;
          setStreamingMessage(messageRef.current);
        } else if (event.type === "done") {
          // Finalize the copilot response with the streamed message
          setCopilotRes((prev) =>
            prev
              ? { ...prev, copilot_message: messageRef.current.trim() }
              : null
          );
        }
      }
      // If streaming didn't work (no data event), fall back to non-streaming
      if (!dataReceived) {
        const res = await api.copilotRecommend(q, maxBudget, utmPersonaId);
        setCopilotRes(res);
      }
    } catch (error) {
      // Fallback to non-streaming on any error
      try {
        const res = await api.copilotRecommend(q, maxBudget, utmPersonaId);
        setCopilotRes(res);
      } catch {
        setCopilotRes(null);
      }
    } finally {
      setLoading(false);
      setStreaming(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    runCopilot(
      query.trim(),
      budget ? Number(budget) : undefined,
      utmPersonaId ?? activeAdPersona?.cluster_id
    );
  }

  function addBundleToCart(items: Product[]) {
    setCart((prev) => [...prev, ...items]);
    setReceipt(null);
  }

  function completeDemoCheckout() {
    if (cart.length === 0) return;
    const orderId = `CP-DEMO-${Math.floor(100000 + Math.random() * 900000)}`;
    const persona =
      activeAdPersona?.persona_name ||
      copilotRes?.detected_persona ||
      "Direct Storefront Shopper";
    const utmSource = activeAdPersona
      ? `meta_ig_ad / cluster_${activeAdPersona.cluster_id}`
      : "storefront_ai_copilot";
    setReceipt({
      orderId,
      items: [...cart],
      totalInr: cart.reduce((sum, item) => sum + item.price_inr, 0),
      persona,
      utmSource,
      targetArea: topAreaName,
    });
    setCart([]);
  }

  const cartTotal = cart.reduce((sum, item) => sum + item.price_inr, 0);

  return (
    <div className="space-y-6">
      {/* Launched Campaigns */}
      {campaigns.length > 0 && (
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-bold text-indigo-900">
              <Rocket className="h-4 w-4" />
              Launched Campaigns (Simulated)
            </h3>
            <span className="text-[11px] text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
              {campaigns.length} active
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {campaigns.map((campaign) => (
              <div
                key={campaign.id}
                className="rounded-xl border border-indigo-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      {campaign.personaName}
                    </div>
                    <div className="text-xs text-slate-500 truncate">
                      {campaign.headline}
                    </div>
                    <div className="mt-1 text-[10px] font-mono text-indigo-700 bg-indigo-50 px-2 py-1 rounded">
                      ?{campaign.utmParams}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                    Simulated
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Incoming Ad Context Banner */}
      {activeAdPersona && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-5 py-4 text-white">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
              Simulated Ad Click Landed • UTM Persona Detected
            </div>
            <div className="mt-0.5 text-sm font-bold">
              Campaign: {activeAdPersona.persona_name} — &ldquo;
              {activeAdPersona.ad_kit.ad_headlines[0]}&rdquo;
            </div>
            <div className="mt-1 text-[11px] text-cyan-300">
              UTM: ?utm_source=meta&utm_campaign=persona_{activeAdPersona.cluster_id}&utm_content={activeAdPersona.ad_kit.ad_headlines[0].replace(/\s+/g, "_").slice(0, 50)}
            </div>
          </div>
          <span className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-semibold">
            Intent-Matched Copilot Active
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: AI Ad-to-Cart Copilot + Cart */}
        <div className="space-y-5 lg:col-span-1">
          <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Ad-to-Cart AI Copilot
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Grounded strictly in live in-stock SKUs — voice or text intent,
              zero hallucinated products.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_INTENTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setQuery(item.q);
                    setBudget(item.max);
                    runCopilot(item.q, Number(item.max), utmPersonaId ?? activeAdPersona?.cluster_id);
                  }}
                  className="rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="mt-3 space-y-3">
              <div className="relative">
                <textarea
                  rows={2}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Describe what you need (or click mic)..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 pr-10 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={startVoiceInput}
                  title="Voice query (like talking to KartAI Tanu)"
                  className={`absolute right-2 top-2 rounded-lg p-1.5 transition ${
                    listening
                      ? "bg-rose-100 text-rose-600"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {listening ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="Max INR (optional)"
                  className="w-36 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  {streaming ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Streaming...
                    </>
                  ) : loading ? (
                    "Matching..."
                  ) : (
                    "Build Bundle"
                  )}
                </button>
              </div>
            </form>

            {copilotRes && (
              <div className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                {copilotRes.detected_persona && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                      {copilotRes.detected_persona}
                    </span>
                    {copilotRes.soft_memberships.slice(0, 2).map((m) => (
                      <span
                        key={m.cluster_id}
                        className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200"
                      >
                        {m.percentage_label}
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-xs leading-relaxed text-slate-700">
                  {streaming ? (
                    <>
                      {streamingMessage}
                      <span className="inline-block w-4 animate-pulse text-indigo-600">▌</span>
                    </>
                  ) : (
                    copilotRes.copilot_message
                  )}
                </p>

                <div className="space-y-2">
                  {copilotRes.bundle_products.map((prod) => (
                    <div
                      key={prod.sku}
                      className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-200"
                    >
                      <div className="pr-2">
                        <div className="font-semibold text-slate-900">
                          {prod.name}
                        </div>
                        <div className="text-slate-500">{prod.sku}</div>
                      </div>
                      <span className="font-bold text-slate-900">
                        ₹{prod.price_inr}
                      </span>
                    </div>
                  ))}
                </div>

                {copilotRes.bundle_products.length > 0 && (
                  <button
                    onClick={() => addBundleToCart(copilotRes.bundle_products)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <ShoppingCart className="h-4 w-4" />
                    Add Curated Bundle (₹{copilotRes.bundle_total_inr})
                  </button>
                )}

                {/* Why this match — Evidence snippets */}
                {(copilotRes.evidence?.length ?? 0) > 0 && (
                  <div className="mt-4 space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase text-amber-700">
                      <Tag className="h-3.5 w-3.5" />
                      Why this match — grounded in catalog data
                    </div>
                    <div className="space-y-1.5">
                      {copilotRes.evidence.map((evi, idx) => (
                        <div
                          key={idx}
                          className="flex items-start gap-2 text-xs text-slate-700 bg-white p-2 rounded-lg ring-1 ring-slate-200"
                        >
                          <span className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            evi.source === "catalog"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-pink-100 text-pink-800"
                          }`}>
                            {evi.source === "catalog" ? "Catalog" : "Review (sample)"}
                          </span>
                          <span className="flex-1 leading-relaxed">
                            {evi.sku && <code className="font-mono text-indigo-700 mr-1">{evi.sku}</code>}
                            {evi.text}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Cart Box */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ShoppingCart className="h-4 w-4 text-emerald-600" />
                Demo Cart ({cart.length})
              </h3>
              {cart.length > 0 && (
                <button
                  onClick={() => setCart([])}
                  className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>
            {cart.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Cart is empty. Use the Copilot or click any product to add.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {cart.map((item, i) => (
                  <div
                    key={`${item.sku}-${i}`}
                    className="flex items-center justify-between text-xs text-slate-700"
                  >
                    <span className="truncate pr-2">{item.name}</span>
                    <span className="font-semibold">₹{item.price_inr}</span>
                  </div>
                ))}
                <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
                  <span>Total</span>
                  <span>₹{cartTotal}</span>
                </div>
                <button
                  onClick={completeDemoCheckout}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-indigo-600"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  Complete Demo Checkout (Simulated)
                </button>
              </div>
            )}

            {receipt && (
              <div className="mt-4 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                    Demo Order (Simulated)
                  </span>
                  <span className="font-mono font-bold text-emerald-900">
                    {receipt.orderId}
                  </span>
                </div>
                <div className="font-bold text-slate-900">
                  Demo Receipt — ₹{receipt.totalInr} ({receipt.items.length} items)
                </div>
                <div className="space-y-1 rounded-lg bg-white p-2.5 text-[11px] text-slate-700 ring-1 ring-emerald-200">
                  <div>
                    <strong>Attributed Persona:</strong> {receipt.persona}
                  </div>
                  <div>
                    <strong>UTM Source:</strong>{" "}
                    <code className="font-mono">{receipt.utmSource}</code>
                  </div>
                  <div>
                    <strong>Top Sales Area:</strong> {receipt.targetArea}
                  </div>
                </div>
                <p className="text-[10px] text-slate-500">
                  Simulated demo checkout for attribution walkthrough — no real payment processed.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right: Storefront Product Catalog */}
        <div className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Live Storefront Catalog ({visibleCatalog.length} SKUs)
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    selectedCategory === cat
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {visibleCatalog.map((product) => (
              <div
                key={product.sku}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                      <Tag className="h-3 w-3" />
                      {product.category}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {product.rating}
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-bold text-slate-900">
                    {product.name}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {product.highlights}
                  </p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <div>
                    <span className="text-base font-bold text-slate-900">
                      ₹{product.price_inr}
                    </span>
                    <span className="ml-2 text-[11px] text-slate-400">
                      {product.stock > 0
                        ? `${product.stock} in stock`
                        : "Out of stock"}
                    </span>
                  </div>
                  <button
                    onClick={() => addBundleToCart([product])}
                    disabled={product.stock <= 0}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
