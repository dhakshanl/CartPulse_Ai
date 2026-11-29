"""Lightweight in-memory ChromaDB retrieval layer for grounded product + review search."""

from __future__ import annotations

import logging
from typing import Any, Optional
try:
    import chromadb
    from chromadb.config import Settings
except ImportError:
    chromadb = None  # type: ignore[assignment]
    Settings = None  # type: ignore[assignment]

from .config import settings
from .embeddings import EmbeddingEngine
from .schemas import Product, ShopperSignal

logger = logging.getLogger(__name__)


class ChromaRetriever:
    """
    In-memory ChromaDB client with two collections:
    - products: one document per SKU (name, highlights, category), metadata = sku, price, stock, category
    - reviews: shopper signal snippets, metadata = persona/cluster_id, source, linked sku if available
    """

    def __init__(self, embedder: EmbeddingEngine) -> None:
        self.embedder = embedder
        self._client: Optional[Any] = None
        self._products_col = None
        self._reviews_col = None
        self._enabled = False

    def initialize(self, products: list[Product], signals: list[ShopperSignal]) -> bool:
        """Build in-memory ChromaDB collections from catalog and signals."""
        if chromadb is None or Settings is None:
            self._enabled = False
            return False
        try:
            # Use ephemeral in-memory client (no persistence)
            self._client = chromadb.Client(Settings(
                anonymized_telemetry=False,
                allow_reset=True,
                is_persistent=False,
            ))

            # Create/get collections
            self._products_col = self._client.get_or_create_collection(
                name="products",
                metadata={"hnsw:space": "cosine"},
            )
            self._reviews_col = self._client.get_or_create_collection(
                name="reviews",
                metadata={"hnsw:space": "cosine"},
            )

            # Build product documents + embeddings
            product_texts = []
            product_metadatas = []
            product_ids = []
            for p in products:
                text = f"{p.name}. {p.highlights}. Category: {p.category}."
                product_texts.append(text)
                product_metadatas.append({
                    "sku": p.sku,
                    "price_inr": p.price_inr,
                    "stock": p.stock,
                    "category": p.category,
                    "sub_niche": p.sub_niche,
                    "rating": p.rating,
                    "tags": ",".join(p.tags),
                })
                product_ids.append(p.sku)

            if product_texts:
                product_embeddings = self.embedder.transform_texts(product_texts, task_type="RETRIEVAL_DOCUMENT")
                self._products_col.add(
                    ids=product_ids,
                    documents=product_texts,
                    embeddings=product_embeddings.tolist(),
                    metadatas=product_metadatas,
                )

            # Build review documents + embeddings
            review_texts = []
            review_metadatas = []
            review_ids = []
            for s in signals:
                text = s.text
                review_texts.append(text)
                review_metadatas.append({
                    "signal_id": s.id,
                    "source": s.source,
                    "category": s.category,
                    "sub_niche": s.sub_niche,
                    "region": s.region,
                    "price_bucket": s.price_bucket,
                })
                review_ids.append(s.id)

            if review_texts:
                review_embeddings = self.embedder.transform_texts(review_texts, task_type="RETRIEVAL_DOCUMENT")
                self._reviews_col.add(
                    ids=review_ids,
                    documents=review_texts,
                    embeddings=review_embeddings.tolist(),
                    metadatas=review_metadatas,
                )

            self._enabled = True
            logger.info(f"ChromaDB initialized: {len(product_ids)} products, {len(review_ids)} reviews")
            return True

        except Exception as e:
            logger.warning(f"ChromaDB initialization failed, falling back to NumPy search: {e}")
            self._enabled = False
            self._client = None
            self._products_col = None
            self._reviews_col = None
            return False

    def is_enabled(self) -> bool:
        return self._enabled

    def search_products(
        self,
        query: str,
        budget_max_inr: Optional[int] = None,
        top_k: int = 5,
    ) -> list[dict]:
        """
        Search products collection with in-stock + budget filter.
        Returns list of dicts with product metadata + document + distance.
        """
        if not self._enabled or self._products_col is None:
            return []

        query_embedding = self.embedder.transform_texts([query], task_type="RETRIEVAL_QUERY")[0]

        # Build where clause for filtering
        where_clause = {"stock": {"$gt": 0}}
        if budget_max_inr is not None:
            where_clause["price_inr"] = {"$lte": budget_max_inr}

        try:
            results = self._products_col.query(
                query_embeddings=[query_embedding.tolist()],
                n_results=top_k,
                where=where_clause,
                include=["documents", "metadatas", "distances"],
            )
        except Exception as e:
            logger.warning(f"ChromaDB product search failed: {e}")
            return []

        # Format results
        items = []
        if results["ids"] and results["ids"][0]:
            for i, pid in enumerate(results["ids"][0]):
                items.append({
                    "id": pid,
                    "document": results["documents"][0][i] if results["documents"] else "",
                    "metadata": results["metadatas"][0][i] if results["metadatas"] else {},
                    "distance": results["distances"][0][i] if results["distances"] else 1.0,
                })
        return items

    def search_reviews(
        self,
        query: str,
        persona_cluster_id: Optional[int] = None,
        top_k: int = 3,
    ) -> list[dict]:
        """
        Search reviews collection for supporting snippets.
        Optionally filter by persona cluster (not directly stored, so we search broadly).
        """
        if not self._enabled or self._reviews_col is None:
            return []

        query_embedding = self.embedder.transform_texts([query], task_type="RETRIEVAL_QUERY")[0]

        try:
            results = self._reviews_col.query(
                query_embeddings=[query_embedding.tolist()],
                n_results=top_k,
                include=["documents", "metadatas", "distances"],
            )
        except Exception as e:
            logger.warning(f"ChromaDB review search failed: {e}")
            return []

        items = []
        if results["ids"] and results["ids"][0]:
            for i, rid in enumerate(results["ids"][0]):
                items.append({
                    "id": rid,
                    "document": results["documents"][0][i] if results["documents"] else "",
                    "metadata": results["metadatas"][0][i] if results["metadatas"] else {},
                    "distance": results["distances"][0][i] if results["distances"] else 1.0,
                })
        return items

    def reset(self) -> None:
        """Reset collections (useful for testing or re-initialization)."""
        if self._client:
            try:
                self._client.delete_collection("products")
                self._client.delete_collection("reviews")
            except Exception:
                pass
            self._products_col = None
            self._reviews_col = None
            self._enabled = False