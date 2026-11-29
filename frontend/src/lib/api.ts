export interface Product {
  sku: string;
  name: string;
  category: string;
  sub_niche?: string;
  /** Price in the store's currency (INR unless `currency` says otherwise). */
  price_inr: number;
  stock: number;
  /** False when the source only says in/out of stock (e.g. Shopify's public feed). */
  stock_known?: boolean;
  /** 0 means no rating is available. */
  rating: number;
  tags: string[];
  highlights: string;
  image_url?: string;
  url?: string;
  currency?: string;
}

export interface KSearchResult {
  k: number;
  silhouette_score: number;
}

export interface MembershipScore {
  cluster_id: number;
  persona_name: string;
  probability: number;
  percentage_label: string;
}

export interface SignalPoint {
  id: string;
  source: string;
  category: string;
  sub_niche?: string;
  region?: string;
  price_bucket: string;
  text: string;
  umap_x: number;
  umap_y: number;
  cluster_id: number;
  soft_memberships: MembershipScore[];
}

export interface AdKit {
  meta_google_keywords: string[];
  negative_exclusions: string[];
  ad_headlines: string[];
  ad_primary_copy: string;
  instagram_reel_hook: string;
  whatsapp_recovery_msg: string;
  recommended_bundle_angle: string;
}

export interface PersonaCluster {
  cluster_id: number;
  persona_name: string;
  tagline: string;
  signal_count: number;
  share_pct: number;
  top_keywords: string[];
  pain_points: string[];
  buying_triggers: string[];
  dominant_price_bucket: string;
  centroid_2d: [number, number];
  sample_signals: string[];
  recommended_skus: Product[];
  ad_kit: AdKit;
}

export interface DemandGapItem {
  signal_id: string;
  query_text: string;
  category: string;
  best_match_score: number;
  reason: string;
}

export interface AreaOpportunity {
  area_name: string;
  cities: string[];
  opportunity_score: number;
  recommended_budget_share_pct: number;
  signal_count: number;
  share_of_demand_pct: number;
  dominant_persona: string;
  why_this_area: string;
  best_channels: string[];
}

export interface DomainInfo {
  domain: string;
  sub_niches: string[];
  sku_count: number;
  signal_count: number;
}

export interface PersonaDiscoveryResponse {
  active_domain: string;
  active_sub_niche: string;
  embedding_backend: string;
  naming_backend: string;
  total_signals: number;
  cluster_dim: number;
  best_k: number;
  best_silhouette_score: number;
  gmm_bic: number;
  k_diagnostics: KSearchResult[];
  personas: PersonaCluster[];
  points: SignalPoint[];
  demand_gaps: DemandGapItem[];
  top_sales_areas: AreaOpportunity[];
  geo_exclusions: string[];
  research_meta?: ResearchMeta;
}

export interface ResearchSourceLink {
  source: "reddit" | "youtube" | "sample";
  title: string;
  url: string;
  count: number;
}

export interface ResearchMeta {
  query: string;
  mode: "live" | "demo";
  counts: { reddit: number; youtube: number; sample: number };
  links: ResearchSourceLink[];
  notes: string[];
  fetched_at: string;
}

export type LiveSourceId = "youtube" | "reddit";

/** One live source as the server reports it. */
export interface ResearchSourceStatus {
  id: LiveSourceId;
  label: string;
  /** The server has its own key for this source. */
  serverKey: boolean;
  /** Runs when the seller has not chosen. */
  defaultOn: boolean;
  note: string;
}

export interface ResearchStatus {
  live: boolean;
  /** Sources on by default. */
  sources: string[];
  available: ResearchSourceStatus[];
}

/** The seller's runtime choice: which sources to read, and their own keys (kept in this browser). */
export interface ResearchSourceSettings {
  enabled: Partial<Record<LiveSourceId, boolean>>;
  keys: { youtubeKey?: string; redditClientId?: string; redditClientSecret?: string };
}

export interface ClassifyVisitorResponse {
  query: string;
  umap_x: number;
  umap_y: number;
  primary_persona: string;
  membership_summary: string;
  soft_memberships: MembershipScore[];
  matched_products: Product[];
  recommended_ad_angle: string;
}

export interface EvidenceSnippet {
  source: "catalog" | "review";
  sku: string | null;
  text: string;
  score: number;
}

export interface CopilotResponse {
  query: string;
  detected_persona: string | null;
  soft_memberships: MembershipScore[];
  bundle_products: Product[];
  bundle_total_inr: number;
  copilot_message: string;
  is_demand_gap: boolean;
  /** Spending limit applied, from the ₹ field or read from the shopper's message. */
  budget_inr?: number | null;
  budget_source?: "field" | "query" | null;
  evidence: EvidenceSnippet[];
}

export interface CopilotStreamEvent {
  type: "data" | "message_chunk" | "done";
  query?: string;
  detected_persona?: string | null;
  soft_memberships?: MembershipScore[];
  bundle_products?: Product[];
  bundle_total_inr?: number;
  is_demand_gap?: boolean;
  budget_inr?: number | null;
  budget_source?: "field" | "query" | null;
  evidence?: EvidenceSnippet[];
  content?: string;
}

/** Compact copy of researched personas, sent back so the server can score against them. */
export interface ResearchSnapshot {
  personas: {
    cluster_id: number;
    persona_name: string;
    tagline: string;
    top_keywords: string[];
    pain_points: string[];
    sample_signals: string[];
    centroid_2d: [number, number];
    ad_headline: string;
  }[];
  points: { text: string; umap_x: number; umap_y: number }[];
}

export interface ShopifyImport {
  store: string;
  source: "products.json" | "storefront-api" | "mock.shop";
  currency: string | null;
  products: Product[];
  truncated: boolean;
  fetched_at: string;
}

/** A persona's ad, sent to a judge's Telegram (see lib/telegram.ts). */
export interface TelegramAdPayload {
  personaId: number;
  personaName: string;
  headline: string;
  copy: string;
  productName?: string;
  price?: string;
  imageUrl?: string;
  productUrl?: string;
  query: string;
}

export function toResearchSnapshot(data: PersonaDiscoveryResponse | null): ResearchSnapshot | null {
  if (!data?.research_meta) return null;
  return {
    personas: data.personas.map((p) => ({
      cluster_id: p.cluster_id,
      persona_name: p.persona_name,
      tagline: p.tagline,
      top_keywords: p.top_keywords,
      pain_points: p.pain_points,
      sample_signals: p.sample_signals.map((s) => s.slice(0, 300)),
      centroid_2d: p.centroid_2d,
      ad_headline: p.ad_kit.ad_headlines[0] ?? "",
    })),
    points: data.points.slice(0, 150).map((p) => ({ text: p.text.slice(0, 300), umap_x: p.umap_x, umap_y: p.umap_y })),
  };
}

function getApiBase(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      return "http://127.0.0.1:8000";
    }
  }
  return "";
}

async function requestJson<T>(path: string, init?: RequestInit, sameOrigin = false): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 75000);
  try {
    // Research-aware calls must reach the built-in Next.js routes, not the optional FastAPI backend.
    const res = await fetch(`${sameOrigin ? "" : getApiBase()}${path}`, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`API ${res.status}: ${text}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  getCatalog: () => requestJson<Product[]>("/api/catalog"),
  getDomains: () => requestJson<DomainInfo[]>("/api/domains"),
  getPersonas: () => requestJson<PersonaDiscoveryResponse>("/api/personas"),
  discoverDomain: (
    domain: string,
    subNiche = "All",
    customDomainPrompt = "",
    useGemini = true
  ) =>
    requestJson<PersonaDiscoveryResponse>("/api/personas/discover-domain", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        domain,
        sub_niche: subNiche,
        custom_domain_prompt: customDomainPrompt,
        cluster_dim: 8,
        k_min: 3,
        k_max: 8,
        use_gemini: useGemini,
      }),
    }),
  discoverPersonas: (clusterDim = 8, kMin = 3, kMax = 8, useGemini = true) =>
    requestJson<PersonaDiscoveryResponse>("/api/personas/discover", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cluster_dim: clusterDim,
        k_min: kMin,
        k_max: kMax,
        use_gemini: useGemini,
      }),
    }),
  loadPreset: (preset: "d2c_curated" | "amazon_public", useGemini = true) =>
    requestJson<PersonaDiscoveryResponse>(
      `/api/personas/load-preset?preset=${preset}&use_gemini=${useGemini}`,
      { method: "POST" }
    ),
  uploadSignals: async (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return requestJson<PersonaDiscoveryResponse>("/api/personas/upload", {
      method: "POST",
      body: formData,
    });
  },
  // Research lives only in the Next.js API routes (not the FastAPI backend), so always call same-origin.
  researchStatus: async (): Promise<ResearchStatus> => {
    const res = await fetch("/api/research/status", { cache: "no-store" });
    if (!res.ok) return { live: false, sources: [], available: [] };
    const body = (await res.json()) as Partial<ResearchStatus>;
    return { live: Boolean(body.live), sources: body.sources ?? [], available: body.available ?? [] };
  },
  // Telegram lives only in the Next.js API routes.
  telegramStatus: async (): Promise<{ enabled: boolean; username: string | null }> => {
    const res = await fetch("/api/telegram/status", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return { enabled: false, username: null };
    return (await res.json()) as { enabled: boolean; username: string | null };
  },
  /** Returns true once the ad was sent (the judge tapped Start), false while still waiting. */
  telegramDeliver: async (nonce: string, ad: TelegramAdPayload): Promise<boolean> => {
    const body = await requestJson<{ sent: boolean }>(
      "/api/telegram/deliver",
      { method: "POST", body: JSON.stringify({ nonce, ad }) },
      true
    );
    return body.sent;
  },
  importShopify: async (opts: {
    store?: string;
    token?: string;
    demo?: boolean;
    ownerConfirmed?: boolean;
  }): Promise<ShopifyImport> => {
    const res = await fetch("/api/shopify/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        store: opts.store,
        token: opts.token || undefined,
        demo: opts.demo === true,
        owner_confirmed: opts.ownerConfirmed === true,
      }),
      signal: AbortSignal.timeout(45000),
    });
    const json = (await res.json().catch(() => ({}))) as { detail?: string };
    if (!res.ok) throw new Error(json.detail || `Import failed (${res.status})`);
    return json as ShopifyImport;
  },
  researchProduct: async (
    query: string,
    catalog?: Product[] | null,
    sources?: { enabled: LiveSourceId[]; keys: ResearchSourceSettings["keys"] } | null
  ): Promise<PersonaDiscoveryResponse> => {
    const res = await fetch("/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        ...(catalog ? { catalog } : {}),
        ...(sources
          ? {
              sources: sources.enabled,
              keys: {
                youtube_key: sources.keys.youtubeKey || undefined,
                reddit_client_id: sources.keys.redditClientId || undefined,
                reddit_client_secret: sources.keys.redditClientSecret || undefined,
              },
            }
          : {}),
      }),
      signal: AbortSignal.timeout(75000),
    });
    const json = (await res.json().catch(() => ({}))) as { detail?: string };
    if (!res.ok) throw new Error(json.detail || `Research failed (${res.status})`);
    return json as PersonaDiscoveryResponse;
  },
  classifyVisitor: (
    query: string,
    budgetMaxInr?: number,
    research?: ResearchSnapshot | null,
    catalog?: Product[] | null
  ) =>
    requestJson<ClassifyVisitorResponse>(
      "/api/personas/classify-visitor",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          budget_max_inr: budgetMaxInr || null,
          ...(research ? { research } : {}),
          ...(catalog ? { catalog } : {}),
        }),
      },
      Boolean(research || catalog)
    ),
  copilotRecommend: (
    query: string,
    budgetMaxInr?: number,
    utmPersonaId?: number,
    research?: ResearchSnapshot | null,
    catalog?: Product[] | null
  ) =>
    requestJson<CopilotResponse>(
      "/api/copilot/recommend",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          budget_max_inr: budgetMaxInr || null,
          utm_persona_id: utmPersonaId ?? null,
          ...(research ? { research } : {}),
          ...(catalog ? { catalog } : {}),
        }),
      },
      Boolean(research || catalog)
    ),
  copilotRecommendStream: async function* (
    query: string,
    budgetMaxInr?: number,
    utmPersonaId?: number,
    research?: ResearchSnapshot | null,
    catalog?: Product[] | null
  ): AsyncGenerator<CopilotStreamEvent> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 75000);
    try {
      const res = await fetch(`${research || catalog ? "" : getApiBase()}/api/copilot/recommend/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          budget_max_inr: budgetMaxInr || null,
          utm_persona_id: utmPersonaId ?? null,
          ...(research ? { research } : {}),
          ...(catalog ? { catalog } : {}),
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`API ${res.status}: ${text}`);
      }
      const reader = res.body?.getReader();
      if (!reader) return;
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const event = JSON.parse(line.slice(6)) as CopilotStreamEvent;
              yield event;
            } catch {
              // Ignore parse errors
            }
          }
        }
      }
    } finally {
      clearTimeout(timer);
    }
  },
};
