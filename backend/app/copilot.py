"""Grounded Ad-to-Cart Storefront Copilot."""

from __future__ import annotations

from typing import Optional, Literal
import numpy as np

from .budget import build_budgeted_bundle, nothing_fits_message, resolve_budget
from .config import settings
from .embeddings import EmbeddingEngine
from .retrieval import ChromaRetriever
from .schemas import CopilotResponse, EvidenceSnippet, MembershipScore, Product


def product_to_text(product: Product) -> str:
    """Serialize a catalog product into rich searchable text."""
    return (
        f"{product.name}. Category: {product.category}. "
        f"Tags: {', '.join(product.tags)}. {product.highlights} Price INR {product.price_inr}."
    )


class StorefrontCopilot:
    """Recommends grounded catalog products and bundles with evidence from catalog/reviews."""

    def __init__(
        self,
        products: list[Product],
        embedder: EmbeddingEngine,
        product_embeddings: np.ndarray,
        retriever: Optional[ChromaRetriever] = None,
    ) -> None:
        self.products = products
        self.embedder = embedder
        self.product_embeddings = product_embeddings
        self.retriever = retriever
        self._client = None
        self._failed_models: set[str] = set()
        self._use_chroma = retriever is not None and retriever.is_enabled()

    def rank_products(
        self,
        query: str,
        budget_max_inr: Optional[int] = None,
        top_k: int = 3,
    ) -> list[tuple[Product, float]]:
        """
        Rank in-stock catalog items by cosine similarity + optional budget filter.
        Uses ChromaDB if available, falls back to NumPy cosine similarity.
        """
        if self._use_chroma and self.retriever:
            try:
                chroma_results = self.retriever.search_products(
                    query=query,
                    budget_max_inr=budget_max_inr,
                    top_k=top_k,
                )
                if chroma_results:
                    # Convert Chroma results to (Product, score) tuples
                    sku_to_product = {p.sku: p for p in self.products}
                    ranked = []
                    for r in chroma_results:
                        sku = r["metadata"].get("sku")
                        if sku and sku in sku_to_product:
                            # Chroma returns cosine distance (0=identical, 2=opposite)
                            # Convert to similarity: 1 - distance/2
                            distance = r.get("distance", 1.0)
                            similarity = max(0.0, 1.0 - distance / 2.0)
                            ranked.append((sku_to_product[sku], similarity))
                    if ranked:
                        return ranked[:top_k]
            except Exception:
                # Fall through to NumPy fallback
                pass

        # NumPy fallback (original implementation)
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

    def _gather_evidence(
        self,
        query: str,
        bundle: list[Product],
        detected_persona: Optional[str],
    ) -> list[EvidenceSnippet]:
        """Gather supporting evidence from catalog descriptions and review snippets."""
        evidence: list[EvidenceSnippet] = []

        if not self._use_chroma or not self.retriever:
            # Fallback: add catalog highlights as evidence
            for p in bundle:
                evidence.append(EvidenceSnippet(
                    source="catalog",
                    sku=p.sku,
                    text=p.highlights,
                    score=0.0,
                ))
            return evidence

        try:
            # 1. Catalog evidence for each bundle product
            for p in bundle:
                cat_results = self.retriever.search_products(
                    query=f"{p.name} {p.highlights}",
                    top_k=1,
                )
                if cat_results:
                    r = cat_results[0]
                    evidence.append(EvidenceSnippet(
                        source="catalog",
                        sku=r["metadata"].get("sku"),
                        text=r["document"],
                        score=r.get("distance", 1.0),
                    ))

            # 2. Review evidence matching the query + persona
            persona_context = f" {detected_persona}" if detected_persona else ""
            review_results = self.retriever.search_reviews(
                query=f"{query}{persona_context}",
                top_k=3,
            )
            for r in review_results:
                evidence.append(EvidenceSnippet(
                    source="review",
                    sku=None,
                    text=r["document"],
                    score=r.get("distance", 1.0),
                ))

        except Exception:
            # Fallback to catalog highlights
            for p in bundle:
                evidence.append(EvidenceSnippet(
                    source="catalog",
                    sku=p.sku,
                    text=p.highlights,
                    score=0.0,
                ))

        return evidence

    def recommend_bundle(
        self,
        query: str,
        soft_memberships: list[MembershipScore],
        budget_max_inr: Optional[int] = None,
        detected_persona: Optional[str] = None,
        use_gemini: bool = True,
    ) -> CopilotResponse:
        """Build a 2-3 item grounded bundle and concise conversion pitch with evidence."""
        budget, budget_source = resolve_budget(budget_max_inr, query)
        # Rank without a price filter so the bundle builder can pick the best combination that fits.
        ranked = self.rank_products(query=query, budget_max_inr=None, top_k=6)
        is_demand_gap = not ranked or ranked[0][1] < 0.12
        built = build_budgeted_bundle(ranked, budget, max_items=3)
        bundle, running_total = built.bundle, built.total

        # Gather evidence for the response
        evidence = self._gather_evidence(query, bundle, detected_persona)

        if not bundle and budget and built.closest_over_budget:
            copilot_message = nothing_fits_message(budget, built.closest_over_budget)
        else:
            copilot_message = self._compose_message(
                query=query,
                bundle=bundle,
                detected_persona=detected_persona,
                is_demand_gap=is_demand_gap,
                use_gemini=use_gemini,
                evidence=evidence,
            )

        return CopilotResponse(
            query=query,
            detected_persona=detected_persona,
            soft_memberships=soft_memberships,
            bundle_products=bundle,
            bundle_total_inr=running_total,
            copilot_message=copilot_message,
            is_demand_gap=is_demand_gap,
            evidence=evidence,
            budget_inr=budget,
            budget_source=budget_source,
        )

    def _compose_message(
        self,
        query: str,
        bundle: list[Product],
        detected_persona: Optional[str],
        is_demand_gap: bool,
        use_gemini: bool,
        evidence: list[EvidenceSnippet],
    ) -> str:
        if is_demand_gap:
            return (
                "We noticed high-intent demand for this exact request that isn't fully covered by our current SKUs "
                "(flagged on the Seller Demand-Gap Radar). Meanwhile, here are our closest in-stock alternatives."
            )
        if not bundle:
            return "No exact catalog bundle matched this query yet — logged to the Demand-Gap Radar."

        if use_gemini and settings.has_live_gemini and bundle:
            if self._client is None:
                from google import genai

                self._client = genai.Client(api_key=settings.gemini_api_key)

            # Build evidence context for Gemini (catalog facts + review snippets)
            catalog_facts = "\n".join(
                f"- {e.sku}: {e.text}" for e in evidence if e.source == "catalog" and e.sku
            )
            review_snippets = "\n".join(
                f"- \"{e.text}\"" for e in evidence if e.source == "review"
            )

            sku_text = "; ".join(f"{p.name} (INR {p.price_inr}): {p.highlights}" for p in bundle)
            prompt = (
                f"Shopper intent: '{query}'. Matched persona: {detected_persona or 'General'}.\n"
                f"Available products (grounded in catalog data):\n{catalog_facts}\n"
                f"Relevant shopper feedback:\n{review_snippets}\n\n"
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

        # Fallback message
        names = " + ".join(p.name for p in bundle)
        persona_note = f" (matched for {detected_persona})" if detected_persona else ""
        return (
            f"Curated{persona_note}: {names}. "
            f"Selected directly from verified in-stock specs — {bundle[0].highlights}"
        )