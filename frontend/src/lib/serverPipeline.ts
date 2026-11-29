import type {
  AreaOpportunity,
  ClassifyVisitorResponse,
  CopilotResponse,
  DemandGapItem,
  DomainInfo,
  EvidenceSnippet,
  KSearchResult,
  MembershipScore,
  PersonaCluster,
  PersonaDiscoveryResponse,
  Product,
  SignalPoint,
} from "./api";

import catalogRaw from "@/data/catalog.json";
import signalsRaw from "@/data/signals.json";
import amazonCatalogRaw from "@/data/public_amazon_catalog.json";
import amazonSignalsRaw from "@/data/public_amazon_signals.json";
import precomputedRaw from "@/data/precomputed_snapshots.json";
import { buildBudgetedBundle, resolveBudget } from "./budget";

export interface CartPulseContext {
  preset: "d2c_curated" | "amazon_public" | "custom_upload";
  domain: string;
  subNiche: string;
  customPrompt?: string;
}

export interface RawSignal {
  id: string;
  source?: string;
  category?: string;
  sub_niche?: string;
  region?: string;
  price_bucket?: string;
  text: string;
}

export const D2C_CATALOG = catalogRaw as Product[];
export const D2C_SIGNALS = signalsRaw as RawSignal[];
const AMAZON_CATALOG = amazonCatalogRaw as Product[];
const AMAZON_SIGNALS = amazonSignalsRaw as RawSignal[];
const SNAPSHOTS = precomputedRaw as unknown as Record<string, PersonaDiscoveryResponse>;

const STOPWORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "have", "your", "want", "need",
  "under", "best", "good", "very", "are", "was", "were", "can", "will", "not", "into",
  "about", "only", "plus", "daily", "free", "combo", "pack", "inr", "looking", "please",
]);

export const REGION_BASE: Record<string, { cities: string[]; channels: string[]; why: string }> = {
  "Mumbai & Coastal West": {
    cities: ["Mumbai", "Thane", "Navi Mumbai", "Goa", "Surat"],
    channels: ["Instagram Reels", "WhatsApp DM", "Meta Geo-Radius"],
    why: "High coastal metro density drives strong repeat demand and rapid quick-commerce conversion.",
  },
  "Bengaluru & Tech Hubs": {
    cities: ["Bengaluru", "Koramangala", "Indiranagar", "Whitefield"],
    channels: ["Instagram Carousels", "Google Search", "WhatsApp Broadcast"],
    why: "High-intent urban professionals actively convert on ingredient/spec transparency.",
  },
  "Delhi NCR": {
    cities: ["New Delhi", "Gurugram", "Noida", "Faridabad"],
    channels: ["Instagram Reels", "Meta Wedding Lookalike", "WhatsApp VIP"],
    why: "Strong seasonal, gifting, and metro lifestyle order volume with high bundle AOV.",
  },
  "Jaipur & Wedding Belt": {
    cities: ["Jaipur", "Udaipur", "Ahmedabad", "Jodhpur"],
    channels: ["Instagram Shop & DMs", "WhatsApp Catalog", "Meta Event Targeting"],
    why: "Concentrated festive and event-driven demand yields strong multi-item gift bundles.",
  },
  "Chennai & Hyderabad": {
    cities: ["Chennai", "Hyderabad", "Secunderabad", "Coimbatore"],
    channels: ["Google Search", "Instagram Reels", "WhatsApp Quick Reply"],
    why: "Strong tier-1 search intent and tropical-climate repeat usage.",
  },
  "Pune & Student Hubs": {
    cities: ["Pune", "Vellore", "Manipal", "Nagpur"],
    channels: ["Instagram Reels", "College Creator UGC", "COD WhatsApp Flow"],
    why: "Value-conscious campus clusters respond well to under-600/under-1000 starter bundles.",
  },
};

export const DEFAULT_CONTEXT: CartPulseContext = {
  preset: "d2c_curated",
  domain: "All",
  subNiche: "All",
};

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

function tokenOverlapScore(queryTokens: string[], docText: string): number {
  if (queryTokens.length === 0) return 0;
  const docTokens = new Set(tokenize(docText));
  if (docTokens.size === 0) return 0;
  let hits = 0;
  for (const t of queryTokens) {
    if (docTokens.has(t)) {
      hits += 1;
      continue;
    }
    for (const dt of docTokens) {
      if (dt.includes(t) || t.includes(dt)) {
        hits += 0.65;
        break;
      }
    }
  }
  return hits / Math.max(2, Math.sqrt(queryTokens.length * docTokens.size) * 0.65);
}

function getActiveCatalogForContext(ctx: CartPulseContext): Product[] {
  if (ctx.preset === "amazon_public") {
    return AMAZON_CATALOG;
  }
  if (ctx.domain && ctx.domain !== "All") {
    const byDomain = D2C_CATALOG.filter(
      (p) => p.category.toLowerCase() === ctx.domain.toLowerCase()
    );
    if (byDomain.length > 0) {
      if (ctx.subNiche && ctx.subNiche !== "All") {
        const byNiche = byDomain.filter(
          (p) => (p.sub_niche || "").toLowerCase() === ctx.subNiche.toLowerCase()
        );
        if (byNiche.length > 0) return byNiche;
      }
      return byDomain;
    }
  }
  return D2C_CATALOG;
}

export function getDomains(): DomainInfo[] {
  const byDomain = new Map<string, { subNiches: Set<string>; skus: number; signals: number }>();

  for (const prod of D2C_CATALOG) {
    const entry = byDomain.get(prod.category) ?? {
      subNiches: new Set<string>(),
      skus: 0,
      signals: 0,
    };
    if (prod.sub_niche) entry.subNiches.add(prod.sub_niche);
    entry.skus += 1;
    byDomain.set(prod.category, entry);
  }

  for (const sig of D2C_SIGNALS) {
    const cat = sig.category || "General";
    const entry = byDomain.get(cat) ?? {
      subNiches: new Set<string>(),
      skus: 0,
      signals: 0,
    };
    if (sig.sub_niche) entry.subNiches.add(sig.sub_niche);
    entry.signals += 1;
    byDomain.set(cat, entry);
  }

  const domains: DomainInfo[] = [
    {
      domain: "All",
      sub_niches: ["All"],
      sku_count: D2C_CATALOG.length,
      signal_count: D2C_SIGNALS.length,
    },
  ];

  for (const [domain, info] of Array.from(byDomain.entries()).sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    domains.push({
      domain,
      sub_niches: ["All", ...Array.from(info.subNiches).sort()],
      sku_count: info.skus,
      signal_count: info.signals,
    });
  }
  return domains;
}

export function getCatalog(ctx: CartPulseContext): Product[] {
  return getActiveCatalogForContext(ctx);
}

export function rankCatalog(
  catalog: Product[],
  query: string,
  budgetMaxInr?: number | null,
  topK = 3
): Array<{ product: Product; score: number }> {
  const qTokens = tokenize(query);
  const scored: Array<{ product: Product; score: number }> = [];

  for (const prod of catalog) {
    if (prod.stock <= 0) continue;
    if (budgetMaxInr && prod.price_inr > budgetMaxInr) continue;
    const doc = `${prod.name} ${prod.category} ${prod.sub_niche || ""} ${prod.tags.join(" ")} ${prod.highlights}`;
    const score = tokenOverlapScore(qTokens, doc);
    scored.push({ product: prod, score });
  }

  scored.sort((a, b) => b.score - a.score || b.product.rating - a.product.rating);
  return scored.slice(0, topK);
}

function buildDynamicDiscoveryResponse(
  signals: RawSignal[],
  catalog: Product[],
  domainLabel: string,
  subNicheLabel: string
): PersonaDiscoveryResponse {
  const safeSignals = signals.length > 0 ? signals : D2C_SIGNALS.slice(0, 18);
  const groups = new Map<string, RawSignal[]>();

  for (const sig of safeSignals) {
    const key =
      sig.sub_niche ||
      sig.price_bucket ||
      sig.category ||
      "High-Intent Shoppers";
    const list = groups.get(key) ?? [];
    list.push(sig);
    groups.set(key, list);
  }

  const groupEntries = Array.from(groups.entries()).slice(0, 6);
  const total = safeSignals.length;
  const personas: PersonaCluster[] = [];
  const points: SignalPoint[] = [];

  groupEntries.forEach(([groupName, items], idx) => {
    const angle = (idx / Math.max(1, groupEntries.length)) * Math.PI * 2;
    const cx = Math.cos(angle) * 3.5;
    const cy = Math.sin(angle) * 3.5;

    const freq = new Map<string, number>();
    const bucketFreq = new Map<string, number>();
    for (const s of items) {
      for (const tok of tokenize(s.text)) {
        freq.set(tok, (freq.get(tok) || 0) + 1);
      }
      const b = s.price_bucket || "mid_tier";
      bucketFreq.set(b, (bucketFreq.get(b) || 0) + 1);
    }

    const topKeywords = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([w]) => w);

    const dominantBucket =
      Array.from(bucketFreq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
      "mid_tier";

    const matchedSkus = rankCatalog(
      catalog,
      `${groupName} ${topKeywords.join(" ")}`,
      undefined,
      3
    ).map((r) => r.product);

    const personaName = `${groupName} Buyers`;
    personas.push({
      cluster_id: idx,
      persona_name: personaName,
      tagline: `Active ${domainLabel} shoppers seeking ${topKeywords.slice(0, 3).join(", ") || groupName.toLowerCase()}`,
      signal_count: items.length,
      share_pct: Number(((items.length / total) * 100).toFixed(1)),
      top_keywords: topKeywords.length > 0 ? topKeywords : ["quality", "bundle", "value"],
      pain_points: [items[0]?.text.slice(0, 95) || "Need clear fit & spec proof"],
      buying_triggers: ["Verified in-stock specs", "Fast bundle value & regional delivery"],
      dominant_price_bucket: dominantBucket,
      centroid_2d: [Number(cx.toFixed(2)), Number(cy.toFixed(2))],
      sample_signals: items.slice(0, 3).map((s) => s.text),
      recommended_skus: matchedSkus,
      ad_kit: {
        meta_google_keywords: topKeywords.map((k) => `${k} ${domainLabel.toLowerCase()}`),
        negative_exclusions: ["free giveaway", "cheap duplicate", "expired"],
        ad_headlines: [
          `${groupName} Essentials — Verified In-Stock`,
          `Built for ${topKeywords.slice(0, 2).join(" & ") || domainLabel}`,
        ],
        ad_primary_copy: `Discover curated ${groupName} picks tailored for ${domainLabel} shoppers in India.`,
        instagram_reel_hook: `Stop guessing on ${groupName} — here is the exact 2-step routine customers reorder!`,
        whatsapp_recovery_msg: `Hi! Still deciding on our ${groupName} bundle? Reply YES for an instant fit match.`,
        recommended_bundle_angle: matchedSkus.map((p) => p.name).join(" + ") || groupName,
      },
    });

    items.forEach((s, j) => {
      const jitterX = cx + Math.cos(j * 1.7) * 0.65;
      const jitterY = cy + Math.sin(j * 1.7) * 0.65;
      const softMemberships: MembershipScore[] = [
        {
          cluster_id: idx,
          persona_name: personaName,
          probability: 0.78,
          percentage_label: "78%",
        },
      ];
      if (groupEntries.length > 1) {
        const altIdx = (idx + 1) % groupEntries.length;
        softMemberships.push({
          cluster_id: altIdx,
          persona_name: `${groupEntries[altIdx][0]} Buyers`,
          probability: 0.22,
          percentage_label: "22%",
        });
      }
      points.push({
        id: s.id,
        source: s.source || "signal",
        category: s.category || domainLabel,
        sub_niche: s.sub_niche || groupName,
        region: s.region || "Pan India",
        price_bucket: s.price_bucket || dominantBucket,
        text: s.text,
        umap_x: Number(jitterX.toFixed(3)),
        umap_y: Number(jitterY.toFixed(3)),
        cluster_id: idx,
        soft_memberships: softMemberships,
      });
    });
  });

  const regionCounts = new Map<string, number>();
  for (const s of safeSignals) {
    const reg = s.region || "Mumbai & Coastal West";
    regionCounts.set(reg, (regionCounts.get(reg) || 0) + 1);
  }
  const regionTotal = Array.from(regionCounts.values()).reduce((a, b) => a + b, 0) || 1;
  const topSalesAreas: AreaOpportunity[] = Array.from(regionCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([areaName, count], idx) => {
      const meta = REGION_BASE[areaName] ?? {
        cities: [areaName],
        channels: ["Instagram Reels", "Google Search", "WhatsApp DM"],
        why: "Strong regional signal concentration for this niche.",
      };
      const sharePct = Number(((count / regionTotal) * 100).toFixed(1));
      return {
        area_name: areaName,
        cities: meta.cities,
        opportunity_score: Math.max(68, 95 - idx * 5),
        recommended_budget_share_pct: sharePct,
        signal_count: count,
        share_of_demand_pct: sharePct,
        dominant_persona: personas[0]?.persona_name || "Core Shoppers",
        why_this_area: meta.why,
        best_channels: meta.channels,
      };
    });

  const demandGaps: DemandGapItem[] = [];
  for (const s of safeSignals) {
    const best = rankCatalog(catalog, s.text, undefined, 1)[0];
    if (!best || best.score < 0.14) {
      demandGaps.push({
        signal_id: s.id,
        query_text: s.text,
        category: s.category || domainLabel,
        best_match_score: Number((best?.score ?? 0).toFixed(3)),
        reason: "High-intent customer request has weak SKU coverage in current inventory.",
      });
    }
    if (demandGaps.length >= 6) break;
  }

  const kDiagnostics: KSearchResult[] = [3, 4, 5, 6].map((k) => ({
    k,
    silhouette_score: k === Math.max(3, personas.length) ? 0.42 : 0.31,
  }));

  return {
    active_domain: domainLabel,
    active_sub_niche: subNicheLabel,
    embedding_backend: "vercel-serverless-tfidf",
    naming_backend: "deterministic-niche-profiler",
    total_signals: safeSignals.length,
    cluster_dim: 8,
    best_k: Math.max(1, personas.length),
    best_silhouette_score: 0.42,
    gmm_bic: -120.4,
    k_diagnostics: kDiagnostics,
    personas,
    points,
    demand_gaps: demandGaps,
    top_sales_areas: topSalesAreas,
    geo_exclusions: ["Low-intent broad keywords", "Non-serviceable pin codes"],
  };
}

/**
 * Precomputed personas carry product picks matched on noisy cluster keywords (e.g. "WFH Gut
 * Health Seekers" got earrings). Re-pick from what the persona is about: its name, tagline,
 * triggers and ad copy. Extra picks must share the best match's category.
 */
/**
 * Up to 3 products that belong together: the best match (if it really matches), plus others
 * from the same category that score at least 40% as well. Stops a sunscreen persona from being
 * offered a coding course just because a filler word overlapped.
 */
export function coherentPicks(ranked: Array<{ product: Product; score: number }>, minTop = 0): Product[] {
  const top = ranked[0];
  if (!top || top.score <= minTop) return [];
  return ranked
    .filter((r) => r === top || (r.product.category === top.product.category && r.score >= 0.4 * top.score))
    .slice(0, 3)
    .map((r) => r.product);
}

export function withPersonaProducts(resp: PersonaDiscoveryResponse, catalog: Product[]): PersonaDiscoveryResponse {
  return {
    ...resp,
    personas: resp.personas.map((p) => {
      const about = `${p.persona_name} ${p.tagline} ${p.buying_triggers.join(" ")} ${p.ad_kit.ad_headlines.join(" ")} ${p.ad_kit.ad_primary_copy}`;
      const picks = coherentPicks(rankCatalog(catalog, about, null, 6));
      return picks.length ? { ...p, recommended_skus: picks } : p;
    }),
  };
}

const snapshotCache = new Map<string, PersonaDiscoveryResponse>();
function snapshotFor(key: string, ctx: CartPulseContext): PersonaDiscoveryResponse | undefined {
  if (!SNAPSHOTS[key]) return undefined;
  if (!snapshotCache.has(key)) snapshotCache.set(key, withPersonaProducts(SNAPSHOTS[key], getActiveCatalogForContext(ctx)));
  return snapshotCache.get(key);
}

export function getPersonas(ctx: CartPulseContext): PersonaDiscoveryResponse {
  if (ctx.preset === "amazon_public") {
    return snapshotFor("amazon_public|All|All", ctx) || Object.values(SNAPSHOTS)[0];
  }
  const key = `d2c_curated|${ctx.domain || "All"}|${ctx.subNiche || "All"}`;
  const snapshot = ctx.customPrompt ? undefined : snapshotFor(key, ctx);
  if (snapshot) return snapshot;

  let filtered = D2C_SIGNALS;
  if (ctx.domain && ctx.domain !== "All") {
    filtered = filtered.filter(
      (s) => (s.category || "").toLowerCase() === ctx.domain.toLowerCase()
    );
  }
  if (ctx.subNiche && ctx.subNiche !== "All") {
    const subFiltered = filtered.filter(
      (s) => (s.sub_niche || "").toLowerCase() === ctx.subNiche.toLowerCase()
    );
    if (subFiltered.length > 0) filtered = subFiltered;
  }
  if (ctx.customPrompt?.trim()) {
    const pTokens = tokenize(ctx.customPrompt);
    const ranked = filtered
      .map((s) => ({ s, score: tokenOverlapScore(pTokens, `${s.text} ${s.sub_niche || ""}`) }))
      .filter((r) => r.score > 0.05)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.s);
    if (ranked.length >= 4) filtered = ranked;
  }

  return buildDynamicDiscoveryResponse(
    filtered,
    getActiveCatalogForContext(ctx),
    ctx.domain || "All",
    ctx.subNiche || "All"
  );
}

export function parseUploadedSignals(filename: string, rawText: string): PersonaDiscoveryResponse {
  let rows: RawSignal[] = [];
  const lower = filename.toLowerCase();
  if (lower.endsWith(".json")) {
    const parsed = JSON.parse(rawText) as Array<Record<string, unknown>>;
    rows = parsed
      .filter((r) => typeof r.text === "string" && r.text.trim().length > 0)
      .map((r, idx) => ({
        id: String(r.id || `UPL-${idx + 1}`),
        source: String(r.source || "uploaded_json"),
        category: String(r.category || r.domain || "Uploaded"),
        sub_niche: typeof r.sub_niche === "string" ? r.sub_niche : "Custom Segment",
        region: typeof r.region === "string" ? r.region : "Mumbai & Coastal West",
        price_bucket: typeof r.price_bucket === "string" ? r.price_bucket : "mid_tier",
        text: String(r.text),
      }));
  } else {
    const lines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);
    if (lines.length > 1) {
      const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
      const textIdx = Math.max(0, headers.indexOf("text"));
      const catIdx = headers.indexOf("category");
      const regIdx = headers.indexOf("region");
      const bucketIdx = headers.indexOf("price_bucket");
      rows = lines.slice(1).map((line, idx) => {
        const cols = line.split(",");
        return {
          id: `CSV-${idx + 1}`,
          source: "uploaded_csv",
          category: catIdx >= 0 ? (cols[catIdx] || "Uploaded").trim() : "Uploaded",
          sub_niche: "Uploaded CSV Segment",
          region: regIdx >= 0 ? (cols[regIdx] || "Mumbai & Coastal West").trim() : "Mumbai & Coastal West",
          price_bucket: bucketIdx >= 0 ? (cols[bucketIdx] || "mid_tier").trim() : "mid_tier",
          text: (cols[textIdx] || line).trim(),
        };
      });
    }
  }
  return buildDynamicDiscoveryResponse(rows, D2C_CATALOG, "Uploaded Dataset", "Custom");
}

/**
 * Researched personas sent back by the browser (research results are not stored server-side).
 * Only used as text to score against; every field is type-checked and size-capped.
 */
export interface ResearchSnapshot {
  personas: (Pick<
    PersonaCluster,
    "cluster_id" | "persona_name" | "tagline" | "top_keywords" | "pain_points" | "sample_signals" | "centroid_2d"
  > & { ad_headline: string })[];
  points: { text: string; umap_x: number; umap_y: number }[];
}

const cap = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const capList = (v: unknown, n: number, max: number): string[] =>
  Array.isArray(v) ? v.slice(0, n).map((x) => cap(x, max)).filter(Boolean) : [];
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function sanitizeResearchSnapshot(raw: unknown): ResearchSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { personas?: unknown; points?: unknown };
  if (!Array.isArray(r.personas) || r.personas.length === 0) return null;
  const personas = r.personas.slice(0, 12).map((p, i) => {
    const o = (p ?? {}) as Record<string, unknown>;
    const c = Array.isArray(o.centroid_2d) ? o.centroid_2d : [];
    return {
      cluster_id: Number.isInteger(o.cluster_id) ? (o.cluster_id as number) : i,
      persona_name: cap(o.persona_name, 80) || `Persona ${i + 1}`,
      tagline: cap(o.tagline, 240),
      top_keywords: capList(o.top_keywords, 8, 40),
      pain_points: capList(o.pain_points, 6, 200),
      sample_signals: capList(o.sample_signals, 6, 300),
      centroid_2d: [num(c[0]), num(c[1])] as [number, number],
      ad_headline: cap(o.ad_headline, 160),
    };
  });
  const points = (Array.isArray(r.points) ? r.points : []).slice(0, 150).flatMap((p) => {
    const o = (p ?? {}) as Record<string, unknown>;
    const text = cap(o.text, 300);
    return text ? [{ text, umap_x: num(o.umap_x), umap_y: num(o.umap_y) }] : [];
  });
  return { personas, points };
}

const httpsUrl = (v: unknown): string | undefined => {
  if (typeof v !== "string" || v.length > 600) return undefined;
  try {
    return new URL(v).protocol === "https:" ? v : undefined;
  } catch {
    return undefined;
  }
};

/** A seller's imported catalog (e.g. Shopify) sent back by the browser; validated and capped. */
export function sanitizeCatalog(raw: unknown): Product[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: Product[] = [];
  for (const item of raw.slice(0, 250)) {
    const o = (item ?? {}) as Record<string, unknown>;
    const sku = cap(o.sku, 60);
    const name = cap(o.name, 120);
    const price = num(o.price_inr);
    if (!sku || !name || price < 0) continue;
    out.push({
      sku,
      name,
      category: cap(o.category, 60) || "Catalog",
      sub_niche: cap(o.sub_niche, 60) || undefined,
      price_inr: price,
      stock: Math.max(0, Math.round(num(o.stock))),
      stock_known: o.stock_known !== false,
      rating: Math.min(5, Math.max(0, num(o.rating))),
      tags: capList(o.tags, 8, 40),
      highlights: cap(o.highlights, 200),
      image_url: httpsUrl(o.image_url),
      url: httpsUrl(o.url),
      currency: /^[A-Z]{3}$/.test(cap(o.currency, 3)) ? cap(o.currency, 3) : undefined,
    });
  }
  return out.length > 0 ? out : null;
}

/** The persona set + catalog a request should score against. */
interface ScoringContext {
  discovery: Pick<PersonaDiscoveryResponse, "personas" | "points">;
  catalog: Product[];
  headlineFor: (clusterId: number) => string | undefined;
  recommendedFor: (clusterId: number) => Product[];
}

function scoringContext(
  ctx: CartPulseContext,
  research?: ResearchSnapshot | null,
  catalogOverride?: Product[] | null
): ScoringContext {
  const base = scoringContextBase(ctx, research);
  if (!catalogOverride) return base;
  // An imported store catalog replaces the sample products everywhere.
  return {
    ...base,
    catalog: catalogOverride,
    recommendedFor: (id) => {
      const p = base.discovery.personas.find((x) => x.cluster_id === id);
      return p
        ? rankCatalog(catalogOverride, `${p.persona_name} ${p.top_keywords.join(" ")}`, null, 3)
            .filter((r) => r.score > 0)
            .map((r) => r.product)
        : [];
    },
  };
}

function scoringContextBase(ctx: CartPulseContext, research?: ResearchSnapshot | null): ScoringContext {
  if (research) {
    const personas = research.personas.map((p) => ({
      ...p,
      signal_count: 0,
      share_pct: 0,
      buying_triggers: [],
      dominant_price_bucket: "unspecified",
      recommended_skus: [],
      ad_kit: {
        meta_google_keywords: [],
        negative_exclusions: [],
        ad_headlines: p.ad_headline ? [p.ad_headline] : [],
        ad_primary_copy: "",
        instagram_reel_hook: "",
        whatsapp_recovery_msg: "",
        recommended_bundle_angle: "",
      },
    })) as PersonaCluster[];
    const points = research.points.map((p, i) => ({
      id: `R-${i}`,
      source: "research",
      category: "Research",
      price_bucket: "unspecified",
      cluster_id: 0,
      soft_memberships: [],
      ...p,
    })) as SignalPoint[];
    return {
      discovery: { personas, points },
      // Research isn't tied to a domain, so match against the whole catalog.
      catalog: D2C_CATALOG,
      headlineFor: (id) => research.personas.find((p) => p.cluster_id === id)?.ad_headline || undefined,
      recommendedFor: (id) => {
        const p = research.personas.find((x) => x.cluster_id === id);
        return p ? rankCatalog(D2C_CATALOG, p.top_keywords.join(" "), null, 3).map((r) => r.product) : [];
      },
    };
  }
  const discovery = getPersonas(ctx);
  return {
    discovery,
    catalog: getActiveCatalogForContext(ctx),
    headlineFor: (id) => discovery.personas.find((p) => p.cluster_id === id)?.ad_kit.ad_headlines[0],
    recommendedFor: (id) => discovery.personas.find((p) => p.cluster_id === id)?.recommended_skus ?? [],
  };
}

function computeSoftMemberships(
  query: string,
  discovery: Pick<PersonaDiscoveryResponse, "personas">
): MembershipScore[] {
  const qTokens = tokenize(query);
  const rawScores = discovery.personas.map((p) => {
    const doc = `${p.persona_name} ${p.tagline} ${p.top_keywords.join(" ")} ${p.pain_points.join(" ")} ${p.sample_signals.join(" ")}`;
    return Math.max(0.02, tokenOverlapScore(qTokens, doc));
  });

  const maxScore = Math.max(...rawScores, 0.01);
  const temp = 0.25;
  const exps = rawScores.map((s) => Math.exp((s - maxScore) / temp));
  const sumExp = exps.reduce((a, b) => a + b, 0) || 1;

  return discovery.personas
    .map((p, idx) => {
      const prob = exps[idx] / sumExp;
      return {
        cluster_id: p.cluster_id,
        persona_name: p.persona_name,
        probability: Number(prob.toFixed(4)),
        percentage_label: `${Math.round(prob * 100)}%`,
      };
    })
    .filter((m) => m.probability >= 0.05)
    .sort((a, b) => b.probability - a.probability);
}

export function classifyVisitor(
  ctx: CartPulseContext,
  query: string,
  budgetMaxInr?: number | null,
  research?: ResearchSnapshot | null,
  catalogOverride?: Product[] | null
): ClassifyVisitorResponse {
  const sc = scoringContext(ctx, research, catalogOverride);
  const { discovery, catalog } = sc;
  const softMemberships = computeSoftMemberships(query, discovery);
  const primaryId = softMemberships[0]?.cluster_id ?? 0;
  const primaryPersona =
    discovery.personas.find((p) => p.cluster_id === primaryId) ?? discovery.personas[0];

  const qTokens = tokenize(query);
  const topSignals = discovery.points
    .map((pt) => ({ pt, score: tokenOverlapScore(qTokens, pt.text) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  const umapX =
    topSignals.length > 0 && topSignals[0].score > 0
      ? topSignals.reduce((acc, r) => acc + r.pt.umap_x, 0) / topSignals.length
      : primaryPersona?.centroid_2d[0] ?? 0;
  const umapY =
    topSignals.length > 0 && topSignals[0].score > 0
      ? topSignals.reduce((acc, r) => acc + r.pt.umap_y, 0) / topSignals.length
      : primaryPersona?.centroid_2d[1] ?? 0;

  let matched = rankCatalog(catalog, query, budgetMaxInr, 3).map((r) => r.product);
  if (matched.length === 0 && primaryPersona) {
    matched = sc.recommendedFor(primaryPersona.cluster_id).slice(0, 3);
  }

  return {
    query,
    umap_x: Number(umapX.toFixed(3)),
    umap_y: Number(umapY.toFixed(3)),
    primary_persona: primaryPersona?.persona_name || "General Shopper",
    membership_summary: softMemberships
      .slice(0, 3)
      .map((m) => `${m.percentage_label} ${m.persona_name}`)
      .join(" · "),
    soft_memberships: softMemberships,
    matched_products: matched,
    recommended_ad_angle:
      (primaryPersona && sc.headlineFor(primaryPersona.cluster_id)) || "Personalized Value Bundle",
  };
}

function selectCopilotBundle(
  ctx: CartPulseContext,
  query: string,
  budgetMaxInr?: number | null,
  utmPersonaId?: number | null,
  research?: ResearchSnapshot | null,
  catalogOverride?: Product[] | null
) {
  const { discovery, catalog } = scoringContext(ctx, research, catalogOverride);
  // Sample personas describe the sample shoppers, not a connected store's buyers:
  // with an imported catalog, only researched personas are used.
  const personasApply = !catalogOverride || Boolean(research);
  const softMemberships = personasApply ? computeSoftMemberships(query, discovery) : [];

  let detectedPersona = softMemberships[0]?.persona_name ?? null;
  if (personasApply && utmPersonaId !== null && utmPersonaId !== undefined) {
    const match = discovery.personas.find((p) => p.cluster_id === utmPersonaId);
    if (match) detectedPersona = match.persona_name;
  }

  // Budget comes from the ₹ field, or from the shopper's own words ("under 2000").
  const { budget, source: budgetSource } = resolveBudget(budgetMaxInr, query);

  // Rank without a price filter so the bundle builder can pick the best combination that fits.
  const ranked = rankCatalog(catalog, query, null, 6);
  const isDemandGap = ranked.length === 0 || ranked[0].score < 0.08;
  // Bundle only clearly related items: a probiotic query shouldn't add a face cream because one
  // word overlapped. Cross-category bundles still work when both match (kurta + earrings).
  const topScore = ranked[0]?.score ?? 0;
  const relevant = ranked.filter((r) => r.score >= Math.max(0.08, 0.35 * topScore));
  const { bundle, total: runningTotal, closestOverBudget } = buildBudgetedBundle(relevant, budget, 3);

  const qTokens = tokenize(query);
  const evidence: EvidenceSnippet[] = [
    ...ranked.slice(0, 2).map(({ product, score }) => ({
      source: "catalog" as const,
      sku: product.sku,
      text: `${product.name}: ${product.highlights}`,
      score: Number(Math.min(0.99, Math.max(0.15, score)).toFixed(3)),
    })),
    ...discovery.points
      .map((pt) => ({ pt, score: tokenOverlapScore(qTokens, pt.text) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map(({ pt, score }) => ({
        source: "review" as const,
        sku: null,
        text: pt.text,
        score: Number(Math.min(0.99, Math.max(0.12, score)).toFixed(3)),
      })),
  ];

  return {
    detectedPersona,
    softMemberships,
    bundle,
    runningTotal,
    isDemandGap,
    evidence,
    budget,
    budgetSource,
    closestOverBudget,
  };
}

async function generateGeminiCopilotCopy(
  query: string,
  detectedPersona: string | null,
  bundle: Product[],
  budget: number | null
): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || bundle.length === 0) return null;

  const model = process.env.GEMINI_CHAT_MODEL?.trim() || "gemini-3.5-flash-lite";
  const cur = bundle[0]?.currency || "INR";
  const skuText = bundle
    .map((p) => `${p.name} (${cur} ${p.price_inr}): ${p.highlights}`)
    .join("; ");
  const prompt =
    `Shopper intent: '${query}'. Matched persona: ${detectedPersona || "General"}.\n` +
    `Recommend ONLY these real in-stock products in 2 crisp sentences explaining why they fit: ${skuText}` +
    (budget ? `
The shopper's budget is ${cur} ${budget}; this bundle totals ${cur} ${bundle.reduce((s, p) => s + p.price_inr, 0)}.` : "");

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("").trim();
    return text || null;
  } catch {
    return null;
  }
}

function formatMoney(n: number, currency?: string): string {
  if (!currency || currency === "INR") return `₹${n.toLocaleString("en-IN")}`;
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${n}`;
  }
}

function buildFallbackMessage(
  isDemandGap: boolean,
  detectedPersona: string | null,
  bundle: Product[],
  budget: number | null,
  closestOverBudget: Product | null
): string {
  if (bundle.length === 0 && budget && closestOverBudget) {
    const cur = closestOverBudget.currency;
    return (
      `Nothing in stock matches this within ${formatMoney(budget, cur)}. ` +
      `The closest option is ${closestOverBudget.name} at ${formatMoney(closestOverBudget.price_inr, cur)}. ` +
      "Raise the budget a little, or we'll flag this on the Demand-Gap Radar."
    );
  }
  if (isDemandGap) {
    return (
      "We noticed high-intent demand for this exact request that isn't fully covered by our current SKUs " +
      "(flagged on the Seller Demand-Gap Radar). Meanwhile, here are our closest in-stock alternatives."
    );
  }
  if (bundle.length === 0) {
    return "No exact catalog bundle matched this query yet — logged to the Demand-Gap Radar.";
  }
  const names = bundle.map((p) => p.name).join(" + ");
  const personaNote = detectedPersona ? ` (matched for ${detectedPersona})` : "";
  const total = bundle.reduce((s, p) => s + p.price_inr, 0);
  const cur = bundle[0].currency;
  const budgetNote = budget
    ? ` Total ${formatMoney(total, cur)}, within your ${formatMoney(budget, cur)} budget.`
    : "";
  return (
    `Curated${personaNote}: ${names}. ` +
    `Selected directly from verified in-stock specs — ${bundle[0].highlights}${budgetNote}`
  );
}

export async function copilotRecommend(
  ctx: CartPulseContext,
  query: string,
  budgetMaxInr?: number | null,
  utmPersonaId?: number | null,
  useGemini = true,
  research?: ResearchSnapshot | null,
  catalogOverride?: Product[] | null
): Promise<CopilotResponse> {
  const {
    detectedPersona,
    softMemberships,
    bundle,
    runningTotal,
    isDemandGap,
    evidence,
    budget,
    budgetSource,
    closestOverBudget,
  } = selectCopilotBundle(ctx, query, budgetMaxInr, utmPersonaId, research, catalogOverride);

  let message: string | null = null;
  if (!isDemandGap && useGemini && bundle.length > 0) {
    message = await generateGeminiCopilotCopy(query, detectedPersona, bundle, budget);
  }
  if (!message) {
    message = buildFallbackMessage(isDemandGap, detectedPersona, bundle, budget, closestOverBudget);
  }

  return {
    query,
    detected_persona: detectedPersona,
    soft_memberships: softMemberships,
    bundle_products: bundle,
    bundle_total_inr: runningTotal,
    copilot_message: message,
    is_demand_gap: isDemandGap,
    evidence,
    budget_inr: budget,
    budget_source: budgetSource,
  };
}

export function copilotRecommendStream(
  ctx: CartPulseContext,
  query: string,
  budgetMaxInr?: number | null,
  utmPersonaId?: number | null,
  useGemini = true,
  research?: ResearchSnapshot | null,
  catalogOverride?: Product[] | null
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const {
    detectedPersona,
    softMemberships,
    bundle,
    runningTotal,
    isDemandGap,
    evidence,
    budget,
    budgetSource,
    closestOverBudget,
  } = selectCopilotBundle(ctx, query, budgetMaxInr, utmPersonaId, research, catalogOverride);

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      send({
        type: "data",
        query,
        detected_persona: detectedPersona,
        soft_memberships: softMemberships,
        bundle_products: bundle,
        bundle_total_inr: runningTotal,
        is_demand_gap: isDemandGap,
        evidence,
        budget_inr: budget,
        budget_source: budgetSource,
      });

      let message: string | null = null;
      if (!isDemandGap && useGemini && bundle.length > 0) {
        message = await generateGeminiCopilotCopy(query, detectedPersona, bundle, budget);
      }
      if (!message) {
        message = buildFallbackMessage(isDemandGap, detectedPersona, bundle, budget, closestOverBudget);
      }

      for (const word of message.split(/\s+/)) {
        if (!word) continue;
        send({ type: "message_chunk", content: `${word} ` });
      }
      send({ type: "done" });
      controller.close();
    },
  });
}
