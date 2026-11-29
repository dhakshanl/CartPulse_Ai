// Product name → Reddit + YouTube posts → embeddings → K-Means/GMM → named personas.
import type {
  Product,
  AreaOpportunity,
  DemandGapItem,
  PersonaCluster,
  PersonaDiscoveryResponse,
  ResearchMeta,
  SignalPoint,
} from "../api";
import { D2C_CATALOG, D2C_SIGNALS, REGION_BASE, coherentPicks, rankCatalog } from "../serverPipeline";
import { inferPriceBucket, inferRegion, intentScore } from "./clean";
import { clusterSignals } from "./cluster";
import { embedTexts, tokenize } from "./embed";
import { namePersonas, ClusterBrief } from "./name";
import { fetchReddit } from "./reddit";
import { LiveSourceId, SellerSourceKeys, defaultSources, resolveSources } from "./sources";
import { FetchedSignal, SourceLink } from "./types";
import { fetchYouTube } from "./youtube";

export class ResearchError extends Error {
  constructor(message: string, public status = 422) {
    super(message);
  }
}

const MIN_SIGNALS = 12;
const MAX_SIGNALS = 160;

/** True when a research run with no source choice would read live posts. */
export function liveResearchAvailable(): boolean {
  return liveSources().length > 0;
}

/** Live sources that run by default (for the UI). */
export function liveSources(): LiveSourceId[] {
  return defaultSources();
}

export interface ResearchOptions {
  /** Sources the seller switched on. Missing → the server defaults. */
  sources?: LiveSourceId[] | null;
  /** Seller's own API keys for this request only. */
  keys?: SellerSourceKeys;
}

function demoSignals(query: string): { signals: FetchedSignal[]; links: SourceLink[] } {
  const qTokens = new Set(tokenize(query));
  const scored = D2C_SIGNALS.map((s) => ({
    s,
    score: tokenize(`${s.text} ${s.sub_niche || ""} ${s.category || ""}`).filter((t) => qTokens.has(t)).length,
  }));
  const matched = scored.filter((x) => x.score > 0).map((x) => x.s);
  // Few direct matches: use the whole category the matches come from (e.g. all Skincare
  // posts for "gel sunscreen") instead of mixing unrelated categories into the personas.
  const byCategory = new Map<string, number>();
  for (const x of scored) if (x.score > 0 && x.s.category) byCategory.set(x.s.category, (byCategory.get(x.s.category) || 0) + x.score);
  const bestCategory = [...byCategory.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const categoryPool = bestCategory ? D2C_SIGNALS.filter((s) => s.category === bestCategory) : [];
  const pool =
    matched.length >= MIN_SIGNALS * 2
      ? matched
      : categoryPool.length >= MIN_SIGNALS
        ? categoryPool
        : D2C_SIGNALS;
  return {
    signals: pool.map((s) => ({
      id: s.id,
      source: "sample" as const,
      text: s.text,
      url: "",
      context: s.sub_niche || s.category || "Sample",
    })),
    links: [{ source: "sample", title: "Bundled CartPulse sample signals (simulated)", url: "", count: pool.length }],
  };
}

/** Words that are frequent in this cluster but not across all posts. */
function distinctiveKeywords(clusterTexts: string[], allDf: Map<string, number>, total: number, product: string): string[] {
  const productTokens = new Set(tokenize(product));
  const tf = new Map<string, number>();
  for (const t of clusterTexts) for (const w of new Set(tokenize(t))) tf.set(w, (tf.get(w) || 0) + 1);
  return [...tf.entries()]
    .filter(([w, c]) => c >= 2 && !productTokens.has(w))
    .map(([w, c]) => [w, (c / clusterTexts.length) * Math.log(total / (allDf.get(w) || 1))] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w]) => w);
}

function mode<T>(xs: T[], fallback: T): T {
  const counts = new Map<T, number>();
  for (const x of xs) counts.set(x, (counts.get(x) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallback;
}

export async function runResearch(
  rawQuery: string,
  catalogOverride?: Product[] | null,
  options: ResearchOptions = {}
): Promise<PersonaDiscoveryResponse> {
  const catalog = catalogOverride ?? D2C_CATALOG;
  const query = rawQuery.trim().slice(0, 80);
  if (query.length < 3) throw new ResearchError("Type a product name of at least 3 characters.", 400);

  const notes: string[] = [];
  let signals: FetchedSignal[];
  let links: SourceLink[];
  let mode_: ResearchMeta["mode"];

  const chosen = resolveSources(options.sources, options.keys);
  notes.push(...chosen.skipped);

  if (chosen.youtubeKey || chosen.reddit) {
    const [reddit, youtube] = await Promise.all([
      fetchReddit(query, chosen.reddit),
      fetchYouTube(query, chosen.youtubeKey),
    ]);
    const errors = [reddit, youtube].flatMap((r) => (r.error ? [r.error] : []));
    notes.push(...errors);
    signals = [...reddit.signals, ...youtube.signals];
    links = [...reddit.links, ...youtube.links];
    mode_ = "live";
    // Every source failed (bad key, quota, outage): say so instead of blaming the product name.
    if (signals.length === 0 && errors.length > 0) {
      const rejected = errors.some((e) => /\b(400|401|403)\b/.test(e));
      throw new ResearchError(
        `Could not read the live sources: ${errors.map((e) => e.split("{")[0].trim()).join("; ")}.` +
          (rejected ? " Check the keys under Keys in the research bar." : " Try again in a minute."),
        502
      );
    }
    if (signals.length < MIN_SIGNALS) {
      throw new ResearchError(
        `Only ${signals.length} usable public posts found for “${query}”. Try a broader product name ` +
          `(e.g. “gel sunscreen” instead of a brand + variant).${notes.length ? ` (${notes.join("; ")})` : ""}`
      );
    }
  } else {
    ({ signals, links } = demoSignals(query));
    mode_ = "demo";
    notes.push(
      "Demo mode: no live source is switched on with a key, so this ran on the bundled simulated sample signals. Turn on YouTube or Reddit in the research bar, or add a key there."
    );
  }

  // Keep the most buyer-like posts when there are too many.
  if (signals.length > MAX_SIGNALS) {
    signals = [...signals].sort((a, b) => intentScore(b.text) - intentScore(a.text)).slice(0, MAX_SIGNALS);
  }

  const texts = signals.map((s) => s.text);
  const { vectors, backend: embeddingBackend } = await embedTexts(texts);
  const cl = clusterSignals(vectors, { kMin: 3, kMax: 8 });

  // Document frequency for keyword extraction.
  const allDf = new Map<string, number>();
  for (const t of texts) for (const w of new Set(tokenize(t))) allDf.set(w, (allDf.get(w) || 0) + 1);

  const regions = signals.map((s) => inferRegion(s.text));
  const buckets = signals.map((s) => inferPriceBucket(s.text));

  const members = Array.from({ length: cl.k }, (_, c) =>
    cl.labels.map((l, i) => (l === c ? i : -1)).filter((i) => i >= 0)
  );

  const briefs: ClusterBrief[] = members.map((idx, c) => ({
    size: idx.length,
    keywords: distinctiveKeywords(idx.map((i) => texts[i]), allDf, texts.length, query),
    // Most representative posts = highest membership in this cluster.
    samples: [...idx].sort((a, b) => cl.memberships[b][c] - cl.memberships[a][c]).slice(0, 8).map((i) => texts[i]),
    priceBucket: mode(idx.map((i) => buckets[i]).filter((b) => b !== "unspecified"), "unspecified"),
  }));

  const { copies, backend: namingBackend } = await namePersonas(query, briefs);

  const personas: PersonaCluster[] = members.map((idx, c) => {
    const cx = idx.reduce((s, i) => s + cl.coords2d[i][0], 0) / idx.length;
    const cy = idx.reduce((s, i) => s + cl.coords2d[i][1], 0) / idx.length;
    const skus = coherentPicks(rankCatalog(catalog, `${query} ${briefs[c].keywords.join(" ")}`, null, 6), 0.12);
    return {
      cluster_id: c,
      persona_name: copies[c].persona_name,
      tagline: copies[c].tagline,
      signal_count: idx.length,
      share_pct: Number(((idx.length / texts.length) * 100).toFixed(1)),
      top_keywords: briefs[c].keywords,
      pain_points: copies[c].pain_points,
      buying_triggers: copies[c].buying_triggers,
      dominant_price_bucket: briefs[c].priceBucket,
      centroid_2d: [Number(cx.toFixed(4)), Number(cy.toFixed(4))],
      sample_signals: briefs[c].samples.slice(0, 4),
      recommended_skus: skus,
      ad_kit: copies[c].ad_kit,
    };
  });

  const points: SignalPoint[] = signals.map((s, i) => {
    const soft = cl.memberships[i]
      .map((p, c) => ({ cluster_id: c, persona_name: personas[c].persona_name, probability: Number(p.toFixed(4)) }))
      .sort((a, b) => b.probability - a.probability)
      .filter((m, j) => j === 0 || m.probability >= 0.02)
      .map((m) => ({ ...m, percentage_label: `${Math.round(m.probability * 100)}% ${m.persona_name}` }));
    return {
      id: s.id,
      source: s.source,
      category: mode_ === "live" ? "Research" : "Sample",
      sub_niche: s.context,
      region: regions[i] ?? "Not mentioned",
      price_bucket: buckets[i],
      text: s.text,
      umap_x: cl.coords2d[i][0],
      umap_y: cl.coords2d[i][1],
      cluster_id: cl.labels[i],
      soft_memberships: soft,
    };
  });

  // Places: only from posts that actually mention a city.
  const regionCounts = new Map<string, number[]>();
  regions.forEach((r, i) => {
    if (!r) return;
    regionCounts.set(r, [...(regionCounts.get(r) ?? []), i]);
  });
  const mentioned = [...regionCounts.values()].reduce((s, v) => s + v.length, 0);
  let topAreas: AreaOpportunity[] = [];
  if (mentioned >= 3) {
    const ranked = [...regionCounts.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 5);
    const topTotal = ranked.reduce((s, [, v]) => s + v.length, 0);
    const maxCount = ranked[0][1].length;
    topAreas = ranked.map(([area, idx]) => {
      const meta = REGION_BASE[area] ?? {
        cities: [area],
        channels: ["Instagram Reels", "Google Search", "WhatsApp DM"],
        why: "",
      };
      const dominant = mode(idx.map((i) => cl.labels[i]), 0);
      return {
        area_name: area,
        cities: meta.cities,
        opportunity_score: Number((40 + (60 * idx.length) / maxCount).toFixed(1)),
        recommended_budget_share_pct: Number(((idx.length / topTotal) * 100).toFixed(1)),
        signal_count: idx.length,
        share_of_demand_pct: Number(((idx.length / mentioned) * 100).toFixed(1)),
        dominant_persona: personas[dominant]?.persona_name ?? "—",
        why_this_area: `${idx.length} of ${mentioned} posts that name a city mention ${area}.`,
        best_channels: meta.channels,
      };
    });
  } else {
    notes.push("Too few posts mention a city to rank regions reliably.");
  }

  const demandGaps: DemandGapItem[] = [];
  signals.forEach((s) => {
    if (demandGaps.length >= 6 || intentScore(s.text) < 2) return;
    const best = rankCatalog(catalog, s.text, null, 1)[0];
    if (!best || best.score < 0.14) {
      demandGaps.push({
        signal_id: s.id,
        query_text: s.text.length > 160 ? `${s.text.slice(0, 157)}…` : s.text,
        category: s.context,
        best_match_score: Number((best?.score ?? 0).toFixed(3)),
        reason: "Shoppers ask for this, but nothing in your current catalog matches it.",
      });
    }
  });

  const counts = { reddit: 0, youtube: 0, sample: 0 };
  for (const s of signals) {
    if (s.source.startsWith("reddit")) counts.reddit++;
    else if (s.source === "youtube_comment") counts.youtube++;
    else counts.sample++;
  }

  return {
    active_domain: "Research",
    active_sub_niche: query,
    embedding_backend: embeddingBackend,
    naming_backend: namingBackend,
    total_signals: signals.length,
    cluster_dim: cl.clusterDim,
    best_k: cl.k,
    best_silhouette_score: cl.silhouette,
    gmm_bic: cl.bic,
    k_diagnostics: cl.kDiagnostics,
    personas,
    points,
    demand_gaps: demandGaps,
    top_sales_areas: topAreas,
    geo_exclusions: [],
    research_meta: {
      query,
      mode: mode_,
      counts,
      links: [...links].sort((a, b) => b.count - a.count).slice(0, 12),
      notes,
      fetched_at: new Date().toISOString(),
    },
  };
}
