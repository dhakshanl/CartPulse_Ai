export interface Product {
  sku: string;
  name: string;
  category: string;
  price_inr: number;
  stock: number;
  rating: number;
  tags: string[];
  highlights: string;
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

export interface PersonaDiscoveryResponse {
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

export interface CopilotResponse {
  query: string;
  detected_persona: string | null;
  soft_memberships: MembershipScore[];
  bundle_products: Product[];
  bundle_total_inr: number;
  copilot_message: string;
  is_demand_gap: boolean;
}

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text}`);
  }
  return (await res.json()) as T;
}

export const api = {
  getCatalog: () => requestJson<Product[]>("/api/catalog"),
  getPersonas: () => requestJson<PersonaDiscoveryResponse>("/api/personas"),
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
  classifyVisitor: (query: string, budgetMaxInr?: number) =>
    requestJson<ClassifyVisitorResponse>("/api/personas/classify-visitor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        budget_max_inr: budgetMaxInr || null,
      }),
    }),
  copilotRecommend: (query: string, budgetMaxInr?: number, utmPersonaId?: number) =>
    requestJson<CopilotResponse>("/api/copilot/recommend", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query,
        budget_max_inr: budgetMaxInr || null,
        utm_persona_id: utmPersonaId ?? null,
      }),
    }),
};
