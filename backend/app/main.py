"""FastAPI application exposing CartPulse AI persona discovery and storefront copilot APIs."""

from __future__ import annotations

import json
from typing import AsyncGenerator

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from .config import settings
from .pipeline import CartPulsePipeline, parse_uploaded_signals
from .schemas import (
    ClassifyVisitorRequest,
    ClassifyVisitorResponse,
    CopilotRequest,
    CopilotResponse,
    DomainDiscoveryRequest,
    DomainInfo,
    EvidenceSnippet,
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


async def _copilot_stream_generator(
    query: str,
    budget_max_inr: int | None,
    utm_persona_id: int | None,
    use_gemini: bool | None,
) -> AsyncGenerator[str, None]:
    """Stream copilot response as SSE events."""
    pipeline.get_or_discover()
    assert pipeline._embedder is not None and pipeline._clusterer is not None and pipeline._copilot is not None

    q_vec = pipeline._embedder.transform_texts([query], task_type="CLUSTERING")[0]
    _, _, probs = pipeline._clusterer.predict_visitor(q_vec)

    from .pipeline import build_soft_membership_list

    soft_list = build_soft_membership_list(probs, pipeline._persona_names, min_pct=5.0)

    detected_persona = soft_list[0].persona_name if soft_list else None
    if utm_persona_id is not None and utm_persona_id in pipeline._persona_map:
        detected_persona = pipeline._persona_map[utm_persona_id].persona_name

    effective_gemini = pipeline._use_gemini if use_gemini is None else use_gemini

    # First send the structured data (bundle products, etc.)
    from .budget import build_budgeted_bundle, nothing_fits_message, resolve_budget

    budget, budget_source = resolve_budget(budget_max_inr, query)
    ranked = pipeline._copilot.rank_products(query=query, budget_max_inr=None, top_k=6)
    is_demand_gap = not ranked or ranked[0][1] < 0.12
    built = build_budgeted_bundle(ranked, budget, max_items=3)
    bundle, running_total = built.bundle, built.total

    # Send initial data event
    initial_data = {
        "type": "data",
        "query": query,
        "detected_persona": detected_persona,
        "soft_memberships": [
            {"cluster_id": m.cluster_id, "persona_name": m.persona_name, "probability": m.probability, "percentage_label": m.percentage_label}
            for m in soft_list
        ],
        "bundle_products": [
            {"sku": p.sku, "name": p.name, "category": p.category, "sub_niche": p.sub_niche, "price_inr": p.price_inr, "stock": p.stock, "rating": p.rating, "tags": p.tags, "highlights": p.highlights}
            for p in bundle
        ],
        "bundle_total_inr": running_total,
        "is_demand_gap": is_demand_gap,
        "budget_inr": budget,
        "budget_source": budget_source,
    }
    yield f"data: {json.dumps(initial_data)}\n\n"

    # Stream the message
    if not bundle and budget and built.closest_over_budget:
        message = nothing_fits_message(budget, built.closest_over_budget)
    elif is_demand_gap:
        message = (
            "We noticed high-intent demand for this exact request that isn't fully covered by our current SKUs "
            "(flagged on the Seller Demand-Gap Radar). Meanwhile, here are our closest in-stock alternatives."
        )
    else:
        if effective_gemini and settings.has_live_gemini and bundle:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            sku_text = "; ".join(f"{p.name} (INR {p.price_inr}): {p.highlights}" for p in bundle)
            prompt = (
                f"Shopper intent: '{query}'. Matched persona: {detected_persona or 'General'}.\n"
                f"Recommend ONLY these real in-stock products in 2 crisp sentences explaining why they fit: {sku_text}"
            )
            try:
                response = client.models.generate_content_stream(
                    model=settings.chat_model,
                    contents=prompt,
                )
                for chunk in response:
                    if chunk.text:
                        yield f"data: {json.dumps({'type': 'message_chunk', 'content': chunk.text})}\n\n"
                yield f"data: {json.dumps({'type': 'done'})}\n\n"
                return
            except Exception:
                pass  # Fall through to fallback message

        # Fallback message
        if bundle:
            names = " + ".join(p.name for p in bundle)
            persona_note = f" (matched for {detected_persona})" if detected_persona else ""
            message = (
                f"Curated{persona_note}: {names}. "
                f"Selected directly from verified in-stock specs — {bundle[0].highlights}"
            )
        else:
            message = "No exact catalog bundle matched this query yet — logged to the Demand-Gap Radar."

    # Stream fallback/demand-gap message word by word
    for word in message.split():
        yield f"data: {json.dumps({'type': 'message_chunk', 'content': word + ' '})}\n\n"

    # Send done event
    yield f"data: {json.dumps({'type': 'done'})}\n\n"


@app.post("/api/copilot/recommend/stream")
async def copilot_recommend_stream(req: CopilotRequest):
    return StreamingResponse(
        _copilot_stream_generator(
            query=req.query,
            budget_max_inr=req.budget_max_inr,
            utm_persona_id=req.utm_persona_id,
            use_gemini=req.use_gemini,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
