"""FastAPI application exposing CartPulse AI persona discovery and storefront copilot APIs."""

from __future__ import annotations

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .pipeline import CartPulsePipeline, parse_uploaded_signals
from .schemas import (
    ClassifyVisitorRequest,
    ClassifyVisitorResponse,
    CopilotRequest,
    CopilotResponse,
    DomainDiscoveryRequest,
    DomainInfo,
    PersonaDiscoveryRequest,
    PersonaDiscoveryResponse,
    Product,
)

app = FastAPI(
    title="CartPulse AI API",
    version="0.1.0",
    description="Embeddings -> UMAP -> K-Means (Silhouette) -> GMM Soft Membership -> Gemini Naming & Copilot",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex or None,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

pipeline = CartPulsePipeline()


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "products_loaded": len(pipeline.products),
        "signals_loaded": len(pipeline.signals),
        "active_domain": pipeline.active_domain,
        "active_preset": pipeline.active_preset,
        "cache_warmed": pipeline._last_discovery is not None,
        "gemini_configured": settings.has_live_gemini,
    }


@app.get("/api/catalog", response_model=list[Product])
def get_catalog() -> list[Product]:
    return pipeline.products


@app.get("/api/domains", response_model=list[DomainInfo])
def get_domains() -> list[DomainInfo]:
    return pipeline.get_domains()


@app.post("/api/personas/discover-domain", response_model=PersonaDiscoveryResponse)
def discover_domain(req: DomainDiscoveryRequest) -> PersonaDiscoveryResponse:
    return pipeline.discover_domain(
        domain=req.domain,
        sub_niche=req.sub_niche,
        custom_domain_prompt=req.custom_domain_prompt,
        cluster_dim=req.cluster_dim,
        k_min=req.k_min,
        k_max=req.k_max,
        use_gemini=req.use_gemini,
    )


@app.get("/api/personas", response_model=PersonaDiscoveryResponse)
def get_personas() -> PersonaDiscoveryResponse:
    return pipeline.get_or_discover()


@app.post("/api/personas/discover", response_model=PersonaDiscoveryResponse)
def discover_personas(req: PersonaDiscoveryRequest) -> PersonaDiscoveryResponse:
    return pipeline.discover_personas(
        cluster_dim=req.cluster_dim,
        k_min=req.k_min,
        k_max=req.k_max,
        use_gemini=req.use_gemini,
    )


@app.post("/api/personas/upload", response_model=PersonaDiscoveryResponse)
async def upload_and_discover(file: UploadFile = File(...)) -> PersonaDiscoveryResponse:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing uploaded filename.")
    raw = await file.read()
    signals = parse_uploaded_signals(raw, file.filename)
    if len(signals) < 6:
        raise HTTPException(
            status_code=400,
            detail=f"Need at least 6 valid rows/records in {file.filename} for UMAP + clustering.",
        )
    return pipeline.discover_personas(signals=signals)


@app.post("/api/personas/load-preset", response_model=PersonaDiscoveryResponse)
def load_preset(preset: str = "d2c_curated", use_gemini: bool = True) -> PersonaDiscoveryResponse:
    if preset not in ("d2c_curated", "amazon_public"):
        raise HTTPException(status_code=400, detail="Preset must be 'd2c_curated' or 'amazon_public'.")
    return pipeline.load_preset(preset=preset, use_gemini=use_gemini)


@app.post("/api/personas/classify-visitor", response_model=ClassifyVisitorResponse)
def classify_visitor(req: ClassifyVisitorRequest) -> ClassifyVisitorResponse:
    return pipeline.classify_visitor(query=req.query, budget_max_inr=req.budget_max_inr)


@app.post("/api/copilot/recommend", response_model=CopilotResponse)
def copilot_recommend(req: CopilotRequest) -> CopilotResponse:
    return pipeline.copilot_recommend(
        query=req.query,
        budget_max_inr=req.budget_max_inr,
        utm_persona_id=req.utm_persona_id,
        use_gemini=req.use_gemini,
    )
