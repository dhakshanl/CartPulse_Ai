"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Crosshair, Grid3x3, Map as MapIcon, Sparkles } from "lucide-react";
import {
  api,
  ClassifyVisitorResponse,
  PersonaDiscoveryResponse,
  Product,
  SignalPoint,
  toResearchSnapshot,
} from "@/lib/api";
import { seriesColor } from "@/lib/palette";
import { priceBucketLabel } from "@/lib/budget";
import { SectionHeader, Stat, Swatch, formatPrice } from "./ui";
import ResearchSources from "./ResearchSources";

interface Props {
  data: PersonaDiscoveryResponse;
  /** Seller's imported catalog (e.g. Shopify); replaces sample products when set. */
  importedCatalog?: Product[] | null;
  /** Show the ML numbers (K, silhouette, BIC, embeddings) and the table view. */
  showDetails?: boolean;
}

const SVG_W = 720;
const SVG_H = 420;

export default function PersonaExplorer({ data, importedCatalog = null, showDetails = false }: Props) {
  const storeCurrency = importedCatalog?.[0]?.currency;
  const budgetSymbol = !storeCurrency || storeCurrency === "INR" ? "₹" : storeCurrency;
  const [selectedPoint, setSelectedPoint] = useState<SignalPoint | null>(data.points[0] ?? null);
  const [hoverPoint, setHoverPoint] = useState<SignalPoint | null>(null);
  const [filterCluster, setFilterCluster] = useState<number | null>(null);
  const [view, setView] = useState<"map" | "table">("map");
  const [visitorQuery, setVisitorQuery] = useState(
    "haldi mustard kurta set and waterproof anti tarnish earrings under 3000"
  );
  const [visitorBudget, setVisitorBudget] = useState<string>("3000");
  const [visitorResult, setVisitorResult] = useState<ClassifyVisitorResponse | null>(null);
  const [classifying, setClassifying] = useState(false);
  const [classifyError, setClassifyError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPoint(data.points[0] ?? null);
    setFilterCluster(null);
    setVisitorResult(null);
  }, [data]);

  const bounds = useMemo(() => {
    const xs = data.points.map((p) => p.umap_x);
    const ys = data.points.map((p) => p.umap_y);
    if (visitorResult) {
      xs.push(visitorResult.umap_x);
      ys.push(visitorResult.umap_y);
    }
    const minX = Math.min(...xs, -1);
    const maxX = Math.max(...xs, 1);
    const minY = Math.min(...ys, -1);
    const maxY = Math.max(...ys, 1);
    const padX = Math.max(0.6, (maxX - minX) * 0.12);
    const padY = Math.max(0.6, (maxY - minY) * 0.12);
    return { minX: minX - padX, maxX: maxX + padX, minY: minY - padY, maxY: maxY + padY };
  }, [data.points, visitorResult]);

  const toX = (x: number) => ((x - bounds.minX) / (bounds.maxX - bounds.minX || 1)) * SVG_W;
  const toY = (y: number) => SVG_H - ((y - bounds.minY) / (bounds.maxY - bounds.minY || 1)) * SVG_H;

  const maxSil = Math.max(...data.k_diagnostics.map((d) => d.silhouette_score), 0.01);
  const sortedPersonas = useMemo(
    () => [...data.personas].sort((a, b) => b.share_pct - a.share_pct),
    [data.personas]
  );
  const topPersona = sortedPersonas[0];
  const inspected = hoverPoint ?? selectedPoint;

  async function handleClassify(e: React.FormEvent) {
    e.preventDefault();
    if (!visitorQuery.trim()) return;
    setClassifying(true);
    setClassifyError(null);
    try {
      const budget = visitorBudget ? Number(visitorBudget) : undefined;
      setVisitorResult(
        await api.classifyVisitor(visitorQuery.trim(), budget, toResearchSnapshot(data), importedCatalog)
      );
    } catch (err) {
      setClassifyError(err instanceof Error ? err.message : "Classification failed.");
    } finally {
      setClassifying(false);
    }
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        index="01"
        eyebrow="Personas"
        title={
          <>
            Your market has{" "}
            <span className="text-gradient">{data.personas.length} distinct buyers</span>
          </>
        }
        description={
          topPersona ? (
            <>
              The largest is <span className="text-fog-50">{topPersona.persona_name}</span> at{" "}
              {topPersona.share_pct}% of {data.total_signals} shopper posts, grouped by what people
              search, ask and review.
            </>
          ) : undefined
        }
      />

      {data.research_meta && <ResearchSources meta={data.research_meta} />}

      {showDetails && (
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Signals read" value={data.total_signals} sub={`${data.cluster_dim}D → 2D ${data.research_meta ? "PCA" : "UMAP"}`} />
        <Stat
          label="Best K"
          value={`K = ${data.best_k}`}
          sub={`silhouette ${data.best_silhouette_score.toFixed(3)}`}
          accent
        />
        <Stat label="Soft clustering" value={`BIC ${data.gmm_bic}`} sub="GMM membership" />
        <Stat label="Embeddings" value={<span className="text-base">{data.embedding_backend}</span>} sub={data.naming_backend} />
      </div>
      )}

      {/* Persona cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {sortedPersonas.map((p) => {
          const color = seriesColor(p.cluster_id);
          const active = filterCluster === p.cluster_id;
          return (
            <button
              key={p.cluster_id}
              onClick={() => setFilterCluster(active ? null : p.cluster_id)}
              className={`panel panel-hover group relative overflow-hidden p-4 text-left ${
                active ? "!border-edge/20 !bg-ink-800" : ""
              }`}
            >
              <div className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: color }} />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-display text-[15px] font-semibold text-fog-50">
                    {p.persona_name}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-fog-500">
                    {p.tagline}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-display text-xl font-semibold text-fog-50">{p.share_pct}%</div>
                  <div className="text-[10px] text-fog-600">{p.signal_count} posts</div>
                </div>
              </div>
              <div className="mt-3 h-1 overflow-hidden rounded-full bg-edge/[0.05]">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${p.share_pct}%`, backgroundColor: color }}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-1">
                {p.top_keywords.slice(0, 3).map((k) => (
                  <span key={k} className="rounded-md bg-edge/[0.04] px-1.5 py-0.5 text-[10.5px] text-fog-400">
                    {k}
                  </span>
                ))}
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Intent map */}
        <div className="panel p-5 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold text-fog-50">Buyer map</h3>
              <p className="text-xs text-fog-500">
                Each dot is one shopper post. Dots close together want similar things. Hover to read.
              </p>
            </div>
            {showDetails && (
            <div className="flex rounded-lg border border-edge/[0.07] bg-ink-950/60 p-0.5 text-xs">
              {(
                [
                  ["map", "Map", MapIcon],
                  ["table", "Table", Grid3x3],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  onClick={() => setView(id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                    view === id ? "bg-edge/[0.08] text-fog-50" : "text-fog-500 hover:text-fog-200"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
            )}
          </div>

          {/* Legend (always present) */}
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fog-400">
            {data.personas.map((p) => (
              <button
                key={p.cluster_id}
                onClick={() => setFilterCluster(filterCluster === p.cluster_id ? null : p.cluster_id)}
                className={`inline-flex items-center gap-1.5 transition ${
                  filterCluster !== null && filterCluster !== p.cluster_id ? "opacity-40" : ""
                } hover:text-fog-50`}
              >
                <Swatch color={seriesColor(p.cluster_id)} />
                {p.persona_name}
              </button>
            ))}
            {visitorResult && (
              <span className="inline-flex items-center gap-1.5 text-fog-200">
                <span className="h-2.5 w-2.5 rotate-45 border-2 border-fog-50" />
                Your shopper
              </span>
            )}
          </div>

          {view === "map" || !showDetails ? (
            <div className="relative mt-4 overflow-hidden rounded-xl border border-edge/[0.05] bg-ink-950/70">
              <div className="dot-grid pointer-events-none absolute inset-0 opacity-50" />
              <svg
                viewBox={`-12 -12 ${SVG_W + 24} ${SVG_H + 24}`}
                className="relative h-auto w-full select-none"
                onMouseLeave={() => setHoverPoint(null)}
              >
                {/* Persona halos */}
                {data.personas.map((p) => {
                  const muted = filterCluster !== null && filterCluster !== p.cluster_id;
                  return (
                    <circle
                      key={`halo-${p.cluster_id}`}
                      cx={toX(p.centroid_2d[0])}
                      cy={toY(p.centroid_2d[1])}
                      r={46 + p.share_pct * 1.2}
                      fill={seriesColor(p.cluster_id)}
                      opacity={muted ? 0.015 : 0.07}
                      className="pointer-events-none transition-opacity"
                    />
                  );
                })}

                {/* Points */}
                {data.points.map((pt) => {
                  const color = seriesColor(pt.cluster_id);
                  const muted = filterCluster !== null && filterCluster !== pt.cluster_id;
                  const pinned = selectedPoint?.id === pt.id;
                  const hovered = hoverPoint?.id === pt.id;
                  const cx = toX(pt.umap_x);
                  const cy = toY(pt.umap_y);
                  return (
                    <g
                      key={pt.id}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoverPoint(pt)}
                      onClick={() => setSelectedPoint(pt)}
                    >
                      <circle cx={cx} cy={cy} r={12} fill="transparent" />
                      <circle
                        cx={cx}
                        cy={cy}
                        r={pinned || hovered ? 7 : 4.5}
                        fill={color}
                        fillOpacity={muted ? 0.12 : 1}
                        style={{ stroke: pinned ? "var(--color-fog-50)" : "var(--color-ink-850)" }}
                        strokeWidth={2}
                        className="transition-all duration-150"
                      />
                    </g>
                  );
                })}

                {/* Centroid labels */}
                {data.personas.map((p) => {
                  const cx = toX(p.centroid_2d[0]);
                  const cy = toY(p.centroid_2d[1]);
                  const label = p.persona_name.length > 24 ? `${p.persona_name.slice(0, 23)}…` : p.persona_name;
                  const w = label.length * 6.2 + 24;
                  const x = Math.min(Math.max(cx - w / 2, 0), SVG_W - w);
                  const y = Math.max(cy - 34, 0);
                  const muted = filterCluster !== null && filterCluster !== p.cluster_id;
                  return (
                    <g key={`c-${p.cluster_id}`} className="pointer-events-none" opacity={muted ? 0.25 : 1}>
                      <rect
                        x={x}
                        y={y}
                        width={w}
                        height={20}
                        rx={10}
                        fillOpacity={0.92}
                        style={{
                          fill: "var(--color-ink-900)",
                          stroke: "color-mix(in srgb, var(--color-edge) 12%, transparent)",
                        }}
                      />
                      <circle cx={x + 11} cy={y + 10} r={3.5} fill={seriesColor(p.cluster_id)} />
                      <text x={x + 19} y={y + 13.5} style={{ fill: "var(--color-fog-50)" }} fontSize="10.5" fontWeight="600" fontFamily="var(--font-sans)">
                        {label}
                      </text>
                    </g>
                  );
                })}

                {/* Live visitor */}
                {visitorResult && (
                  <g className="pointer-events-none">
                    <circle cx={toX(visitorResult.umap_x)} cy={toY(visitorResult.umap_y)} r={10} fill="none" strokeOpacity={0.5} style={{ stroke: "var(--color-fog-50)" }}>
                      <animate attributeName="r" values="8;22;8" dur="2.2s" repeatCount="indefinite" />
                      <animate attributeName="stroke-opacity" values="0.6;0;0.6" dur="2.2s" repeatCount="indefinite" />
                    </circle>
                    <rect
                      x={toX(visitorResult.umap_x) - 6}
                      y={toY(visitorResult.umap_y) - 6}
                      width={12}
                      height={12}
                      transform={`rotate(45 ${toX(visitorResult.umap_x)} ${toY(visitorResult.umap_y)})`}
                      style={{ fill: "var(--color-fog-50)", stroke: "var(--color-ink-850)" }}
                      strokeWidth={2}
                    />
                  </g>
                )}
              </svg>

              {/* Hover tooltip */}
              {hoverPoint && (
                <div
                  className="pointer-events-none absolute z-10 w-64 rounded-xl border border-edge/10 bg-ink-850/95 p-3 text-xs shadow-2xl backdrop-blur"
                  style={{
                    left: `${Math.min(Math.max((toX(hoverPoint.umap_x) + 12) / (SVG_W + 24), 0.02), 0.62) * 100}%`,
                    top: `${Math.min(((toY(hoverPoint.umap_y) + 12) / (SVG_H + 24)) * 100 + 3, 70)}%`,
                  }}
                >
                  <div className="flex items-center gap-1.5 text-fog-400">
                    <Swatch color={seriesColor(hoverPoint.cluster_id)} />
                    <span className="truncate font-medium text-fog-200">
                      {hoverPoint.soft_memberships[0]?.persona_name}
                    </span>
                    {showDetails && <span className="ml-auto font-mono text-fog-500">{hoverPoint.source}</span>}
                  </div>
                  <p className="mt-1.5 line-clamp-3 leading-relaxed text-fog-50">&ldquo;{hoverPoint.text}&rdquo;</p>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 max-h-[440px] overflow-auto rounded-xl border border-edge/[0.05]">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-ink-850 text-fog-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Signal</th>
                    <th className="px-3 py-2 font-medium">Source</th>
                    <th className="px-3 py-2 font-medium">Region</th>
                    <th className="px-3 py-2 font-medium">Persona</th>
                    <th className="px-3 py-2 text-right font-medium">Fit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-edge/[0.04]">
                  {data.points
                    .filter((pt) => filterCluster === null || pt.cluster_id === filterCluster)
                    .map((pt) => (
                      <tr
                        key={pt.id}
                        onClick={() => setSelectedPoint(pt)}
                        className={`cursor-pointer transition hover:bg-edge/[0.03] ${
                          selectedPoint?.id === pt.id ? "bg-edge/[0.05]" : ""
                        }`}
                      >
                        <td className="max-w-[280px] truncate px-3 py-2 text-fog-200">{pt.text}</td>
                        <td className="px-3 py-2 font-mono text-fog-500">{pt.source}</td>
                        <td className="px-3 py-2 text-fog-400">{pt.region ?? "—"}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-1.5 text-fog-200">
                            <Swatch color={seriesColor(pt.cluster_id)} />
                            {pt.soft_memberships[0]?.persona_name}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-fog-400">
                          {Math.round((pt.soft_memberships[0]?.probability ?? 0) * 100)}%
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Inspector + silhouette */}
        <div className="space-y-6">
          <div className="panel p-5">
            <div className="eyebrow">Shopper post</div>
            {inspected ? (
              <div className="mt-3 space-y-4">
                <p className="font-display text-[15px] leading-snug text-fog-50">&ldquo;{inspected.text}&rdquo;</p>
                <div className="flex flex-wrap gap-1.5">
                  {showDetails && <span className="chip font-mono">{inspected.source}</span>}
                  <span className="chip">{inspected.category}</span>
                  {inspected.region && <span className="chip">{inspected.region}</span>}
                  {priceBucketLabel(inspected.price_bucket, budgetSymbol) && (
                    <span className="chip">{priceBucketLabel(inspected.price_bucket, budgetSymbol)}</span>
                  )}
                </div>
                <div>
                  <div className="text-xs text-fog-500">
                    {showDetails ? "Belongs to (soft membership)" : "Closest buyer groups"}
                  </div>
                  <div className="mt-2 space-y-2.5">
                    {inspected.soft_memberships.slice(0, 3).map((m) => (
                      <div key={m.cluster_id}>
                        <div className="flex justify-between text-xs">
                          <span className="flex items-center gap-1.5 text-fog-200">
                            <Swatch color={seriesColor(m.cluster_id)} />
                            {m.persona_name}
                          </span>
                          <span className="font-mono text-fog-50">{Math.round(m.probability * 100)}%</span>
                        </div>
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-edge/[0.05]">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${Math.max(2, m.probability * 100)}%`,
                              backgroundColor: seriesColor(m.cluster_id),
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-fog-500">Hover any dot on the map.</p>
            )}
          </div>

          {showDetails && (
          <div className="panel p-5">
            <div className="flex items-baseline justify-between">
              <h3 className="font-display text-sm font-semibold text-fog-50">Why K = {data.best_k}?</h3>
              <span className="text-[11px] text-fog-500">silhouette score</span>
            </div>
            <p className="mt-1 text-xs text-fog-500">Higher means tighter, better-separated groups.</p>
            <div className="mt-4 space-y-2">
              {data.k_diagnostics.map((d) => {
                const best = d.k === data.best_k;
                return (
                  <div key={d.k} className="group flex items-center gap-2.5 text-xs" title={`K=${d.k}: ${d.silhouette_score.toFixed(4)}`}>
                    <span className={`w-8 font-mono ${best ? "text-pulse-400" : "text-fog-500"}`}>K{d.k}</span>
                    <div className="h-2 flex-1">
                      <div
                        className={`h-full rounded-r-[4px] transition-all ${
                          best ? "bg-pulse-400" : "bg-fog-600/60 group-hover:bg-fog-500"
                        }`}
                        style={{ width: `${Math.max(4, (d.silhouette_score / maxSil) * 100)}%` }}
                      />
                    </div>
                    <span className={`w-12 text-right font-mono ${best ? "text-fog-50" : "text-fog-500"}`}>
                      {d.silhouette_score.toFixed(3)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          )}
        </div>
      </div>

      {/* Live visitor classifier */}
      <div className="panel relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-[#338ced]/10 blur-3xl" />
        <div className="relative">
          <div className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-pulse-400" />
            <span className="eyebrow">Try a shopper</span>
          </div>
          <h3 className="mt-1.5 font-display text-xl font-semibold text-fog-50">
            Which group does this shopper belong to?
          </h3>
          <form onSubmit={handleClassify} className="mt-4 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={visitorQuery}
              onChange={(e) => setVisitorQuery(e.target.value)}
              placeholder="e.g. waterproof running shoes for flat feet under 4000"
              className="field flex-1"
            />
            <div className="flex gap-2">
              <div className="relative w-full sm:w-32">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-fog-500">
                  {budgetSymbol}
                </span>
                <input
                  type="number"
                  value={visitorBudget}
                  onChange={(e) => setVisitorBudget(e.target.value)}
                  placeholder="max"
                  aria-label="Maximum budget"
                  className={`field ${budgetSymbol.length > 1 ? "pl-11" : "pl-7"}`}
                />
              </div>
              <button type="submit" disabled={classifying} className="btn-primary shrink-0">
                <Sparkles className={`h-4 w-4 ${classifying ? "animate-spin" : ""}`} />
                {classifying ? "Reading…" : "Check"}
              </button>
            </div>
          </form>
          {classifyError && <p className="mt-2 text-xs text-bad">{classifyError}</p>}

          {visitorResult && (
            <div className="mt-5 grid grid-cols-1 gap-4 animate-fade-up md:grid-cols-2">
              <div className="rounded-xl border border-edge/[0.06] bg-ink-950/50 p-4">
                <div className="text-xs text-fog-500">This shopper is</div>
                <div className="mt-1 font-display text-lg font-semibold text-fog-50">
                  {visitorResult.membership_summary}
                </div>
                <div className="mt-3 flex h-2 w-full gap-[2px] overflow-hidden rounded-full">
                  {visitorResult.soft_memberships.map((m) => (
                    <div
                      key={m.cluster_id}
                      title={m.percentage_label}
                      style={{ width: `${m.probability * 100}%`, backgroundColor: seriesColor(m.cluster_id) }}
                    />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                  {visitorResult.soft_memberships.map((m) => (
                    <span key={m.cluster_id} className="inline-flex items-center gap-1.5 text-[11px] text-fog-400">
                      <Swatch color={seriesColor(m.cluster_id)} size={6} />
                      {m.percentage_label}
                    </span>
                  ))}
                </div>
                <p className="mt-4 border-t border-edge/[0.05] pt-3 text-xs leading-relaxed text-fog-400">
                  <span className="text-fog-200">What to tell them → </span>
                  {visitorResult.recommended_ad_angle}
                </p>
              </div>
              <div className="rounded-xl border border-edge/[0.06] bg-ink-950/50 p-4">
                <div className="text-xs text-fog-500">Best in-stock matches</div>
                <div className="mt-2 divide-y divide-edge/[0.05]">
                  {visitorResult.matched_products.map((prod) => (
                    <div key={prod.sku} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <div className="min-w-0">
                        <div className="truncate font-medium text-fog-50">{prod.name}</div>
                        <div className="text-xs text-fog-500">{prod.category}</div>
                      </div>
                      <span className="font-mono text-fog-50">{formatPrice(prod.price_inr, prod.currency)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
