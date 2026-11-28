"""Verification tests for Embeddings -> UMAP -> K-Means (Silhouette) -> GMM -> Naming & FastAPI."""

from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.clustering import PersonaClusterer
from app.embeddings import EmbeddingEngine
from app.main import (
    app,
    classify_visitor,
    copilot_recommend,
    discover_personas,
    get_catalog,
    health,
    load_preset,
)
from app.pipeline import CartPulsePipeline, parse_uploaded_signals
from app.schemas import ClassifyVisitorRequest, CopilotRequest, PersonaDiscoveryRequest


def test_umap_kmeans_silhouette_and_gmm_soft_membership() -> None:
    pipeline = CartPulsePipeline()
    texts = [s.text for s in pipeline.signals]

    embedder = EmbeddingEngine(use_gemini=False)
    vectors = embedder.fit_transform_documents(texts)

    clusterer = PersonaClusterer(cluster_dim=8, k_min=3, k_max=8)
    result = clusterer.fit_predict(vectors)

    # UMAP reduced to 5-10D for clustering and 2D for scatter plot
    assert result.cluster_embeddings.shape == (len(texts), 8)
    assert result.coords_2d.shape == (len(texts), 2)

    # K evaluated across 3..8 and best silhouette picked
    ks = [k for k, _ in result.k_diagnostics]
    assert ks == [3, 4, 5, 6, 7, 8]
    max_k, max_sil = max(result.k_diagnostics, key=lambda pair: pair[1])
    assert result.best_k == max_k
    assert result.best_silhouette == max_sil

    # GMM soft membership probabilities sum to 1.0 per signal
    row_sums = result.soft_probabilities.sum(axis=1)
    assert all(abs(s - 1.0) < 1e-4 for s in row_sums)


def test_pipeline_discover_classify_and_copilot() -> None:
    pipeline = CartPulsePipeline()
    discovery = pipeline.discover_personas(cluster_dim=8, k_min=3, k_max=8, use_gemini=False)

    assert discovery.total_signals == len(pipeline.signals)
    assert 3 <= discovery.best_k <= 8
    assert len(discovery.personas) == discovery.best_k
    assert len(discovery.points) == len(pipeline.signals)
    assert len(discovery.demand_gaps) >= 1

    # Soft membership classification for an unseen visitor query
    visitor = pipeline.classify_visitor(
        "looking for fragrance free acne safe moisturizer under 600",
        budget_max_inr=600,
    )
    assert visitor.primary_persona
    assert "%" in visitor.membership_summary
    assert all(p.price_inr <= 600 for p in visitor.matched_products)

    # Grounded copilot bundle recommendation respects catalog & budget
    catalog_skus = {p.sku for p in pipeline.products}
    rec = pipeline.copilot_recommend(
        query="bridal glow vitamin c gift set under 2000",
        budget_max_inr=2000,
    )
    assert rec.bundle_products
    assert all(p.sku in catalog_skus for p in rec.bundle_products)
    assert rec.bundle_total_inr <= 2000


def test_fastapi_routes_and_openapi() -> None:
    schema = app.openapi()
    assert "/api/personas/discover" in schema["paths"]
    assert "/api/personas/classify-visitor" in schema["paths"]
    assert "/api/copilot/recommend" in schema["paths"]

    health_res = health()
    assert health_res["status"] == "ok"
    assert len(get_catalog()) == health_res["products_loaded"]

    body = discover_personas(PersonaDiscoveryRequest(cluster_dim=7, k_min=3, k_max=8, use_gemini=False))
    assert body.cluster_dim == 7
    assert 3 <= body.best_k <= 8

    visitor = classify_visitor(
        ClassifyVisitorRequest(query="waterproof running shoes for flat feet under 4000", budget_max_inr=4000)
    )
    assert visitor.soft_memberships
    assert all(p.price_inr <= 4000 for p in visitor.matched_products)

    rec = copilot_recommend(
        CopilotRequest(
            query="laptop backpack and 65w gan charger for travel",
            budget_max_inr=6000,
            use_gemini=False,
        )
    )
    assert rec.bundle_products
    assert rec.bundle_total_inr <= 6000

    csv_bytes = (
        b"id,source,category,price_bucket,text\n"
        b"1,search_query,Skincare,under_600,acne face wash under 500\n"
        b"2,review,Skincare,under_600,matte oil control gel for students\n"
        b"3,search_query,Skincare,600_to_1200,fragrance free ceramide barrier cream\n"
        b"4,review,Skincare,600_to_1200,gentle soothing sensitive skin moisturizer\n"
        b"5,search_query,Fitness,2500_to_4000,waterproof trail running shoes\n"
        b"6,review,Fitness,2500_to_4000,great arch support for flat feet\n"
    )
    parsed = parse_uploaded_signals(csv_bytes, "sample.csv")
    assert len(parsed) == 6

    amazon_res = load_preset("amazon_public", use_gemini=False)
    assert amazon_res.total_signals == 120
    assert 3 <= amazon_res.best_k <= 8
    assert len(get_catalog()) == 80
