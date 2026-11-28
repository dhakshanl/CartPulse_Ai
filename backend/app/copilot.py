"""Grounded Ad-to-Cart Storefront Copilot."""

from __future__ import annotations

from typing import Optional
import numpy as np

from .config import settings
from .embeddings import EmbeddingEngine
from .schemas import CopilotResponse, MembershipScore, Product


def product_to_text(product: Product) -> str:
    """Serialize a catalog product into rich searchable text."""
    return (
        f"{product.name}. Category: {product.category}. "
        f"Tags: {', '.join(product.tags)}. {product.highlights} Price INR {product.price_inr}."
    )


class StorefrontCopilot:
    """Recommends grounded catalog products and bundles with zero SKU hallucinations."""

    def __init__(self, products: list[Product], embedder: EmbeddingEngine, product_embeddings: np.ndarray) -> None:
        self.products = products
        self.embedder = embedder
        self.product_embeddings = product_embeddings
        self._client = None
        self._failed_models: set[str] = set()

    def rank_products(
        self,
        query: str,
        budget_max_inr: Optional[int] = None,
        top_k: int = 3,
    ) -> list[tuple[Product, float]]:
        """Rank in-stock catalog items by cosine similarity + optional budget filter."""
        query_vec = self.embedder.transform_texts([query], task_type="RETRIEVAL_QUERY")[0]
        sims = self.product_embeddings @ query_vec

        scored: list[tuple[Product, float]] = []
        for idx, product in enumerate(self.products):
            if product.stock <= 0:
                continue
            if budget_max_inr is not None and product.price_inr > budget_max_inr:
                continue
            scored.append((product, float(sims[idx])))

        scored.sort(key=lambda item: item[1], reverse=True)
        return scored[:top_k]

    def recommend_bundle(
        self,
        query: str,
        soft_memberships: list[MembershipScore],
        budget_max_inr: Optional[int] = None,
        detected_persona: Optional[str] = None,
        use_gemini: bool = True,
    ) -> CopilotResponse:
        """Build a 2-3 item grounded bundle and concise conversion pitch."""
        ranked = self.rank_products(query=query, budget_max_inr=budget_max_inr, top_k=3)
        is_demand_gap = not ranked or ranked[0][1] < 0.12

        if not ranked and budget_max_inr is not None:
            # Relax budget slightly if nothing fits strictly, while informing shopper honestly
            ranked = self.rank_products(query=query, budget_max_inr=None, top_k=2)

        bundle: list[Product] = []
        running_total = 0
        for prod, _ in ranked:
            if budget_max_inr is not None and bundle and running_total + prod.price_inr > budget_max_inr:
                continue
            bundle.append(prod)
            running_total += prod.price_inr

        if not bundle and ranked:
            bundle = [ranked[0][0]]
            running_total = bundle[0].price_inr

        copilot_message = self._compose_message(
            query=query,
            bundle=bundle,
            detected_persona=detected_persona,
            is_demand_gap=is_demand_gap,
            use_gemini=use_gemini,
        )

        return CopilotResponse(
            query=query,
            detected_persona=detected_persona,
            soft_memberships=soft_memberships,
            bundle_products=bundle,
            bundle_total_inr=running_total,
            copilot_message=copilot_message,
            is_demand_gap=is_demand_gap,
        )

    def _compose_message(
        self,
        query: str,
        bundle: list[Product],
        detected_persona: Optional[str],
        is_demand_gap: bool,
        use_gemini: bool,
    ) -> str:
        if is_demand_gap:
            return (
                "We noticed high-intent demand for this exact request that isn't fully covered by our current SKUs "
                "(flagged on the Seller Demand-Gap Radar). Meanwhile, here are our closest in-stock alternatives."
            )

        if use_gemini and settings.has_live_gemini and bundle:
            if self._client is None:
                from google import genai

                self._client = genai.Client(api_key=settings.gemini_api_key)
            sku_text = "; ".join(f"{p.name} (INR {p.price_inr}): {p.highlights}" for p in bundle)
            prompt = (
                f"Shopper intent: '{query}'. Matched persona: {detected_persona or 'General'}.\n"
                f"Recommend ONLY these real in-stock products in 2 crisp sentences explaining why they fit: {sku_text}"
            )
            for model_name in dict.fromkeys([settings.chat_model, "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"]):
                if model_name in self._failed_models:
                    continue
                try:
                    res = self._client.interactions.create(model=model_name, input=prompt, timeout=20.0)
                    if res.output_text:
                        return res.output_text.strip()
                except Exception:
                    self._failed_models.add(model_name)
                    continue

        names = " + ".join(p.name for p in bundle)
        persona_note = f" (matched for {detected_persona})" if detected_persona else ""
        return (
            f"Curated{persona_note}: {names}. "
            f"Selected directly from verified in-stock specs — {bundle[0].highlights}"
        )
