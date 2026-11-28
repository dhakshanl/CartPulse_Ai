"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Sparkles, Crosshair, BarChart3, Layers } from "lucide-react";
import {
  api,
  ClassifyVisitorResponse,
  PersonaDiscoveryResponse,
  SignalPoint,
} from "@/lib/api";

const PALETTE = [
  "#4F46E5", // indigo
  "#0891B2", // cyan
  "#059669", // emerald
  "#D97706", // amber
  "#E11D48", // rose
  "#7C3AED", // violet
  "#0D9488", // teal
  "#EA580C", // orange
];

interface Props {
  data: PersonaDiscoveryResponse;
}

export default function PersonaExplorer({ data }: Props) {
  const [selectedPoint, setSelectedPoint] = useState<SignalPoint | null>(
    data.points[0] ?? null
  );
  const [filterCluster, setFilterCluster] = useState<number | null>(null);
  const [visitorQuery, setVisitorQuery] = useState(
    "haldi mustard kurta set and waterproof anti tarnish earrings under 3000"
  );
  const [visitorBudget, setVisitorBudget] = useState<string>("3000");
  const [visitorResult, setVisitorResult] =
    useState<ClassifyVisitorResponse | null>(null);
  const [classifying, setClassifying] = useState(false);

  useEffect(() => {
    setSelectedPoint(data.points[0] ?? null);
    setFilterCluster(null);
    setVisitorResult(null);
  }, [data]);

  const personaNameById = useMemo(() => {
    const map: Record<number, string> = {};
    for (const p of data.personas) {
      map[p.cluster_id] = p.persona_name;
    }
    return map;
  }, [data.personas]);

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
    const padX = Math.max(0.6, (maxX - minX) * 0.14);
    const padY = Math.max(0.6, (maxY - minY) * 0.14);
    return {
      minX: minX - padX,
      maxX: maxX + padX,
      minY: minY - padY,
      maxY: maxY + padY,
    };
  }, [data.points, visitorResult]);

  const svgW = 680;
  const svgH = 380;
  const toSvgX = (x: number) =>
    ((x - bounds.minX) / (bounds.maxX - bounds.minX || 1)) * (svgW - 60) + 30;
  const toSvgY = (y: number) =>
    svgH -
    (((y - bounds.minY) / (bounds.maxY - bounds.minY || 1)) * (svgH - 50) +
      25);

  const maxSil = Math.max(
    ...data.k_diagnostics.map((d) => d.silhouette_score),
    0.01
  );

  async function handleClassify(e: React.FormEvent) {
    e.preventDefault();
    if (!visitorQuery.trim()) return;
    setClassifying(true);
    try {
      const budget = visitorBudget ? Number(visitorBudget) : undefined;
      const res = await api.classifyVisitor(visitorQuery.trim(), budget);
      setVisitorResult(res);
    } finally {
      setClassifying(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Pipeline Metrics */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Embeddings &amp; Naming
          </div>
          <div className="mt-1 text-sm font-bold text-slate-900">
            {data.embedding_backend}
          </div>
          <div className="text-xs text-indigo-600">{data.naming_backend}</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            UMAP Compression
          </div>
          <div className="mt-1 text-xl font-bold text-slate-900">
            {data.cluster_dim}D &rarr; 2D
          </div>
          <div className="text-xs text-slate-500">
            {data.total_signals} shopper signals
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Optimal Clusters (K=3..8)
          </div>
          <div className="mt-1 text-xl font-bold text-emerald-600">
            K = {data.best_k}
          </div>
          <div className="text-xs text-slate-500">
            Silhouette: {data.best_silhouette_score.toFixed(3)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            GMM Soft Clustering
          </div>
          <div className="mt-1 text-xl font-bold text-cyan-700">
            BIC {data.gmm_bic}
          </div>
          <div className="text-xs text-slate-500">
            Calibrated probabilistic membership
          </div>
        </div>
      </div>

      {/* Main 2D Scatter Plot + Side Inspector */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Layers className="h-4 w-4 text-indigo-600" />
                UMAP 2D Buyer Intent Map
              </h2>
              <p className="text-xs text-slate-500">
                Click any shopper query or review dot to inspect its GMM soft
                persona probabilities.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setFilterCluster(null)}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                  filterCluster === null
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                All ({data.points.length})
              </button>
              {data.personas.map((p) => {
                const color = PALETTE[p.cluster_id % PALETTE.length];
                const active = filterCluster === p.cluster_id;
                return (
                  <button
                    key={p.cluster_id}
                    onClick={() =>
                      setFilterCluster(active ? null : p.cluster_id)
                    }
                    className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    {p.persona_name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-100 bg-slate-950 p-2">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="h-auto w-full select-none"
            >
              {/* Subtle Grid */}
              {[0.25, 0.5, 0.75].map((frac) => (
                <g key={frac} opacity={0.14}>
                  <line
                    x1={0}
                    y1={svgH * frac}
                    x2={svgW}
                    y2={svgH * frac}
                    stroke="#94A3B8"
                    strokeDasharray="4 4"
                  />
                  <line
                    x1={svgW * frac}
                    y1={0}
                    x2={svgW * frac}
                    y2={svgH}
                    stroke="#94A3B8"
                    strokeDasharray="4 4"
                  />
                </g>
              ))}

              {/* Points */}
              {data.points.map((pt) => {
                const color = PALETTE[pt.cluster_id % PALETTE.length];
                const isMuted =
                  filterCluster !== null && filterCluster !== pt.cluster_id;
                const isSelected = selectedPoint?.id === pt.id;
                return (
                  <circle
                    key={pt.id}
                    cx={toSvgX(pt.umap_x)}
                    cy={toSvgY(pt.umap_y)}
                    r={isSelected ? 8 : 5.5}
                    fill={color}
                    fillOpacity={isMuted ? 0.15 : 0.88}
                    stroke={isSelected ? "#FFFFFF" : "#0F172A"}
                    strokeWidth={isSelected ? 2.5 : 1}
                    className="cursor-pointer transition-all"
                    onClick={() => setSelectedPoint(pt)}
                  >
                    <title>{`[${pt.source}] ${pt.text}`}</title>
                  </circle>
                );
              })}

              {/* Cluster Centroid Labels */}
              {data.personas.map((p) => {
                const cx = toSvgX(p.centroid_2d[0]);
                const cy = toSvgY(p.centroid_2d[1]);
                const color = PALETTE[p.cluster_id % PALETTE.length];
                return (
                  <g key={`c-${p.cluster_id}`} className="pointer-events-none">
                    <circle
                      cx={cx}
                      cy={cy}
                      r={13}
                      fill="none"
                      stroke={color}
                      strokeWidth={1.5}
                      strokeDasharray="3 3"
                    />
                    <rect
                      x={Math.min(Math.max(cx - 70, 6), svgW - 146)}
                      y={Math.max(cy - 30, 6)}
                      width={140}
                      height={18}
                      rx={9}
                      fill="#0F172A"
                      fillOpacity={0.86}
                      stroke={color}
                      strokeWidth={1}
                    />
                    <text
                      x={Math.min(Math.max(cx, 76), svgW - 76)}
                      y={Math.max(cy - 18, 18)}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize="9.5"
                      fontWeight="700"
                    >
                      {p.persona_name.slice(0, 22)}
                    </text>
                  </g>
                );
              })}

              {/* Live Visitor Projection Marker */}
              {visitorResult && (
                <g>
                  <circle
                    cx={toSvgX(visitorResult.umap_x)}
                    cy={toSvgY(visitorResult.umap_y)}
                    r={12}
                    fill="#FACC15"
                    fillOpacity={0.28}
                  />
                  <circle
                    cx={toSvgX(visitorResult.umap_x)}
                    cy={toSvgY(visitorResult.umap_y)}
                    r={6.5}
                    fill="#FACC15"
                    stroke="#0F172A"
                    strokeWidth={2}
                  />
                  <text
                    x={toSvgX(visitorResult.umap_x)}
                    y={toSvgY(visitorResult.umap_y) - 14}
                    textAnchor="middle"
                    fill="#FEF08A"
                    fontSize="10"
                    fontWeight="700"
                  >
                    Live Visitor
                  </text>
                </g>
              )}
            </svg>
          </div>
        </div>

        {/* Right Side: Selected Point Inspector + Silhouette Chart */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900">
              Signal GMM Soft Membership
            </h3>
            {selectedPoint ? (
              <div className="mt-3 space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                    {selectedPoint.source}
                  </span>
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                    {selectedPoint.category}
                  </span>
                  {selectedPoint.region && (
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
                      {selectedPoint.region}
                    </span>
                  )}
                </div>
                <p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">
                  &ldquo;{selectedPoint.text}&rdquo;
                </p>
                <div className="space-y-2">
                  {selectedPoint.soft_memberships.slice(0, 3).map((m) => (
                    <div key={m.cluster_id}>
                      <div className="flex justify-between text-xs font-medium text-slate-700">
                        <span>{m.persona_name}</span>
                        <span>{Math.round(m.probability * 100)}%</span>
                      </div>
                      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max(4, m.probability * 100)}%`,
                            backgroundColor:
                              PALETTE[m.cluster_id % PALETTE.length],
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                Select any point on the scatter plot.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <BarChart3 className="h-4 w-4 text-emerald-600" />
              Silhouette Score Selection (K = 3..8)
            </h3>
            <div className="mt-3 space-y-2">
              {data.k_diagnostics.map((d) => {
                const isBest = d.k === data.best_k;
                return (
                  <div key={d.k} className="flex items-center gap-2 text-xs">
                    <span
                      className={`w-10 font-mono font-bold ${
                        isBest ? "text-emerald-700" : "text-slate-500"
                      }`}
                    >
                      K={d.k}
                    </span>
                    <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          isBest ? "bg-emerald-500" : "bg-indigo-300"
                        }`}
                        style={{
                          width: `${Math.max(
                            8,
                            (d.silhouette_score / maxSil) * 100
                          )}%`,
                        }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-slate-700">
                      {d.silhouette_score.toFixed(3)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Live Visitor Soft Membership Classifier */}
      <div className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Crosshair className="h-4 w-4 text-indigo-600" />
              Live Visitor Intent Classifier (UMAP Transform + GMM Probabilities)
            </h3>
            <p className="text-xs text-slate-500">
              Type any live shopper search query to project it onto the 2D map
              and compute soft persona membership (e.g. &ldquo;70% Persona A,
              30% Persona B&rdquo;).
            </p>
          </div>
        </div>
        <form
          onSubmit={handleClassify}
          className="mt-4 flex flex-col gap-3 sm:flex-row"
        >
          <input
            type="text"
            value={visitorQuery}
            onChange={(e) => setVisitorQuery(e.target.value)}
            placeholder="e.g. waterproof running shoes for flat feet under 4000"
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
          <input
            type="number"
            value={visitorBudget}
            onChange={(e) => setVisitorBudget(e.target.value)}
            placeholder="Max INR"
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm sm:w-32 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={classifying}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            {classifying ? "Classifying..." : "Classify Visitor"}
          </button>
        </form>

        {visitorResult && (
          <div className="mt-4 grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-2">
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">
                GMM Soft Membership
              </div>
              <div className="mt-1 text-base font-bold text-indigo-700">
                {visitorResult.membership_summary}
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {visitorResult.soft_memberships.map((m) => (
                  <span
                    key={m.cluster_id}
                    className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-slate-700 shadow-2xs ring-1 ring-slate-200"
                  >
                    {m.percentage_label}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-xs text-slate-600">
                <strong>Recommended Angle:</strong>{" "}
                {visitorResult.recommended_ad_angle}
              </p>
            </div>
            <div>
              <div className="text-xs font-semibold uppercase text-slate-500">
                Top Matched In-Stock SKUs
              </div>
              <div className="mt-2 space-y-2">
                {visitorResult.matched_products.map((prod) => (
                  <div
                    key={prod.sku}
                    className="flex items-center justify-between rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-200"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">
                        {prod.name}
                      </div>
                      <div className="text-slate-500">{prod.category}</div>
                    </div>
                    <span className="font-bold text-emerald-700">
                      ₹{prod.price_inr}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
