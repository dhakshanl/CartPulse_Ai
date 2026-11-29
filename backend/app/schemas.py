"""Pydantic request/response schemas for CartPulse AI."""

from typing import Literal, Optional
from pydantic import BaseModel, Field


class Product(BaseModel):
    sku: str
    name: str
    category: str
    sub_niche: str = ""
    price_inr: int
    stock: int
    rating: float
    tags: list[str]
    highlights: str


class ShopperSignal(BaseModel):
    id: str
    source: Literal[
        "search_query",
        "review",
        "cart_exit",
        "instagram_dm",
        "whatsapp_inquiry",
    ] = "search_query"
    category: str = "General"
    sub_niche: str = "General"
    region: str = "Mumbai & Coastal West"
    price_bucket: str = "unspecified"
    text: str


class KSearchResult(BaseModel):
    k: int
    silhouette_score: float


class MembershipScore(BaseModel):
    cluster_id: int
    persona_name: str
    probability: float
    percentage_label: str


class SignalPoint(BaseModel):
    id: str
    source: str
    category: str
    sub_niche: str = "General"
    region: str = "Mumbai & Coastal West"
    price_bucket: str
    text: str
    umap_x: float
    umap_y: float
    cluster_id: int
    soft_memberships: list[MembershipScore]


class AdKit(BaseModel):
    meta_google_keywords: list[str] = Field(description="6-8 high-intent Meta/Google targeting keywords.")
    negative_exclusions: list[str] = Field(description="4-6 negative audience/keyword exclusions to prevent wasted ad spend.")
    ad_headlines: list[str] = Field(description="3 punchy ad headlines grounded in buyer language.")
    ad_primary_copy: str = Field(description="2-3 sentence primary ad text speaking directly to this persona's pain points.")
    instagram_reel_hook: str = Field(description="1 punchy Instagram Reel / Carousel hook tailored for Indian D2C sellers.")
    whatsapp_recovery_msg: str = Field(description="1 warm, non-spammy WhatsApp cart-recovery or DM follow-up answering this persona's main objection.")
    recommended_bundle_angle: str = Field(description="1 sentence bundle offer that lifts AOV without blanket discounts.")


class PersonaCluster(BaseModel):
    cluster_id: int
    persona_name: str
    tagline: str
    signal_count: int
    share_pct: float
    top_keywords: list[str]
    pain_points: list[str]
    buying_triggers: list[str]
    dominant_price_bucket: str
    centroid_2d: tuple[float, float]
    sample_signals: list[str]
    recommended_skus: list[Product]
    ad_kit: AdKit


class DemandGapItem(BaseModel):
    signal_id: str
    query_text: str
    category: str
    best_match_score: float
    reason: str


class AreaOpportunity(BaseModel):
    area_name: str
    cities: list[str]
    opportunity_score: float
    recommended_budget_share_pct: float
    signal_count: int
    share_of_demand_pct: float
    dominant_persona: str
    why_this_area: str
    best_channels: list[str]


class DomainInfo(BaseModel):
    domain: str
    sub_niches: list[str]
    sku_count: int
    signal_count: int


class DomainDiscoveryRequest(BaseModel):
    domain: str = Field(default="All", description="Product domain e.g. Healthcare, Education, Skincare, Ethnic Wear, Jewelry & Gifting, or All.")
    sub_niche: str = Field(default="All", description="Optional specific sub-niche within the domain.")
    custom_domain_prompt: str = Field(default="", description="Optional custom product/niche description.")
    cluster_dim: int = Field(default=8, ge=2, le=15)
    k_min: int = Field(default=3, ge=2, le=8)
    k_max: int = Field(default=8, ge=2, le=12)
    use_gemini: bool = True


class PersonaDiscoveryRequest(BaseModel):
    cluster_dim: int = Field(default=8, ge=2, le=15, description="UMAP target dimensions (5-10 recommended).")
    k_min: int = Field(default=3, ge=2, le=8)
    k_max: int = Field(default=8, ge=2, le=12)
    use_gemini: bool = True


class PersonaDiscoveryResponse(BaseModel):
    active_domain: str = "All"
    active_sub_niche: str = "All"
    embedding_backend: str
    naming_backend: str
    total_signals: int
    cluster_dim: int
    best_k: int
    best_silhouette_score: float
    gmm_bic: float
    k_diagnostics: list[KSearchResult]
    personas: list[PersonaCluster]
    points: list[SignalPoint]
    demand_gaps: list[DemandGapItem]
    top_sales_areas: list[AreaOpportunity] = []
    geo_exclusions: list[str] = []


class ClassifyVisitorRequest(BaseModel):
    query: str = Field(min_length=2, description="Live visitor search query, browse intent, or hesitation note.")
    budget_max_inr: Optional[int] = Field(default=None, gt=0)


class ClassifyVisitorResponse(BaseModel):
    query: str
    umap_x: float
    umap_y: float
    primary_persona: str
    membership_summary: str
    soft_memberships: list[MembershipScore]
    matched_products: list[Product]
    recommended_ad_angle: str


class CopilotRequest(BaseModel):
    query: str = Field(min_length=2)
    budget_max_inr: Optional[int] = Field(default=None, gt=0)
    utm_persona_id: Optional[int] = None
    use_gemini: Optional[bool] = None


class EvidenceSnippet(BaseModel):
    """Supporting evidence from catalog or reviews for a product recommendation."""
    source: Literal["catalog", "review"] = "catalog"
    sku: Optional[str] = None
    text: str
    score: float = 0.0  # similarity score (lower = better for Chroma distance)


class CopilotResponse(BaseModel):
    query: str
    detected_persona: Optional[str] = None
    soft_memberships: list[MembershipScore]
    bundle_products: list[Product]
    bundle_total_inr: int
    copilot_message: str
    is_demand_gap: bool = False
    evidence: list[EvidenceSnippet] = []
    # Spending limit applied: from the ₹ field, or read from the shopper's message ("under 2000").
    budget_inr: Optional[int] = None
    budget_source: Optional[Literal["field", "query"]] = None
