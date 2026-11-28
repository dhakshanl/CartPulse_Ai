"""Embedding generation using Gemini embeddings with a deterministic offline semantic fallback."""

from __future__ import annotations

from typing import Optional
import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize

from .config import settings


def _l2_normalize(vectors: np.ndarray) -> np.ndarray:
    """L2-normalize embedding rows safely."""
    if vectors.ndim == 1:
        vectors = vectors.reshape(1, -1)
    return normalize(vectors, norm="l2", axis=1)


class EmbeddingEngine:
    """Generates normalized dense embeddings for shopper signals, catalog items, and live queries."""

    def __init__(self, use_gemini: bool = True, output_dim: int = 768) -> None:
        self.use_gemini = bool(use_gemini and settings.has_live_gemini)
        self.output_dim = output_dim
        self.backend_name: str = "gemini-embedding-001" if self.use_gemini else "local-tfidf-svd"

        self._client = None
        if self.use_gemini:
            from google import genai

            self._client = genai.Client(api_key=settings.gemini_api_key)

        self._vectorizer: Optional[TfidfVectorizer] = None
        self._svd: Optional[TruncatedSVD] = None

    def _embed_with_gemini(self, texts: list[str], task_type: str = "CLUSTERING") -> np.ndarray:
        """Batch-embed texts via google-genai gemini-embedding-001."""
        from google.genai import types

        assert self._client is not None
        all_vectors: list[list[float]] = []
        batch_size = 50
        for i in range(0, len(texts), batch_size):
            batch = texts[i : i + batch_size]
            response = self._client.models.embed_content(
                model=settings.embed_model,
                contents=batch,
                config=types.EmbedContentConfig(
                    task_type=task_type,
                    output_dimensionality=self.output_dim,
                ),
            )
            for emb in response.embeddings:
                all_vectors.append(list(emb.values))
        return _l2_normalize(np.asarray(all_vectors, dtype=np.float32))

    def fit_transform_documents(self, texts: list[str]) -> np.ndarray:
        """Fit local fallback (if used) and return normalized dense embeddings for documents."""
        if not texts:
            raise ValueError("Cannot embed an empty list of texts.")

        if self.use_gemini:
            try:
                return self._embed_with_gemini(texts, task_type="CLUSTERING")
            except Exception:
                # Fall back seamlessly if API quota or network fails during demo
                self.use_gemini = False
                self.backend_name = "local-tfidf-svd"

        self._vectorizer = TfidfVectorizer(
            ngram_range=(1, 2),
            sublinear_tf=True,
            stop_words="english",
            min_df=1,
        )
        tfidf_matrix = self._vectorizer.fit_transform(texts)
        n_samples, n_features = tfidf_matrix.shape
        max_components = max(2, min(48, n_samples - 1, n_features - 1))
        if n_features <= max_components:
            dense = tfidf_matrix.toarray().astype(np.float32)
            self._svd = None
        else:
            self._svd = TruncatedSVD(n_components=max_components, random_state=42)
            dense = self._svd.fit_transform(tfidf_matrix).astype(np.float32)
        return _l2_normalize(dense)

    def transform_texts(self, texts: list[str], task_type: str = "CLUSTERING") -> np.ndarray:
        """Embed unseen texts (e.g. catalog items or live visitor queries) into the same space."""
        if not texts:
            return np.empty((0, 0), dtype=np.float32)

        if self.use_gemini:
            return self._embed_with_gemini(texts, task_type=task_type)

        if self._vectorizer is None:
            raise RuntimeError("Local embedder must be fitted with fit_transform_documents first.")

        tfidf_matrix = self._vectorizer.transform(texts)
        if self._svd is not None:
            dense = self._svd.transform(tfidf_matrix).astype(np.float32)
        else:
            dense = tfidf_matrix.toarray().astype(np.float32)
        return _l2_normalize(dense)
