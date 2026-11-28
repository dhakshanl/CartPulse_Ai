"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ShoppingCart,
  Sparkles,
  Plus,
  Trash2,
  Star,
  Tag,
} from "lucide-react";
import {
  api,
  CopilotResponse,
  PersonaCluster,
  Product,
} from "@/lib/api";

interface Props {
  catalog: Product[];
  activeAdPersona: PersonaCluster | null;
}

export default function StorefrontCopilot({ catalog, activeAdPersona }: Props) {
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [query, setQuery] = useState<string>(
    "acne safe moisturizer and sunscreen under 1200"
  );
  const [budget, setBudget] = useState<string>("1500");
  const [copilotRes, setCopilotRes] = useState<CopilotResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [cart, setCart] = useState<Product[]>([]);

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
    runCopilot(adQuery, undefined, activeAdPersona.cluster_id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeAdPersona]);

  async function runCopilot(
    q: string,
    maxBudget?: number,
    utmPersonaId?: number
  ) {
    setLoading(true);
    try {
      const res = await api.copilotRecommend(q, maxBudget, utmPersonaId);
      setCopilotRes(res);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    runCopilot(
      query.trim(),
      budget ? Number(budget) : undefined,
      activeAdPersona?.cluster_id
    );
  }

  function addBundleToCart(items: Product[]) {
    setCart((prev) => [...prev, ...items]);
  }

  const cartTotal = cart.reduce((sum, item) => sum + item.price_inr, 0);

  return (
    <div className="space-y-6">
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
              Grounded strictly in live in-stock SKUs — zero hallucinated
              products or prices.
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <textarea
                rows={2}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Describe what you need..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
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
                  {loading ? "Matching..." : "Build Bundle"}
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
                  {copilotRes.copilot_message}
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
