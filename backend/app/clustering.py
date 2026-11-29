"""UMAP dimensionality reduction, silhouette K-Means selection, and GMM soft clustering."""

from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path
from typing import Optional
import numpy as np
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.mixture import GaussianMixture

os.environ.setdefault("NUMBA_CACHE_DIR", str(Path(__file__).resolve().parents[1] / ".numba_cache"))
import umap


@dataclass
class ClusteringOutput:
    cluster_embeddings: np.ndarray
    coords_2d: np.ndarray
    best_k: int
    best_silhouette: float
    k_diagnostics: list[tuple[int, float]]
    hard_labels: np.ndarray
    soft_probabilities: np.ndarray
    gmm_bic: float


class PersonaClusterer:
    """Pipeline: Embeddings -> UMAP (5-10D + 2D) -> K-Means (silhouette K=3..8) -> GMM soft membership."""

    def __init__(self, cluster_dim: int = 8, k_min: int = 3, k_max: int = 8, random_state: int = 42) -> None:
        self.cluster_dim = cluster_dim
        self.k_min = k_min
        self.k_max = k_max
        self.random_state = random_state

        self._cluster_umap: Optional[umap.UMAP] = None
        self._viz_umap: Optional[umap.UMAP] = None
        self._gmm: Optional[GaussianMixture] = None
        self.best_k: int = 0

    def fit_predict(self, embeddings: np.ndarray) -> ClusteringOutput:
        """Fit UMAP reducers, pick optimal K via silhouette score, and compute GMM soft probabilities."""
        n_samples = embeddings.shape[0]
        if n_samples < 6:
            raise ValueError(f"Need at least 6 shopper signals for UMAP+clustering; got {n_samples}.")

        n_neighbors = max(2, min(12, n_samples - 1))
        target_dim = max(2, min(self.cluster_dim, 10, n_samples - 2))

        # 1. Reduce high-dimensional embeddings to 5-10D for crisp clustering
        self._cluster_umap = umap.UMAP(
            n_components=target_dim,
            n_neighbors=n_neighbors,
            min_dist=0.0,
            metric="cosine",
            n_jobs=1,
            random_state=self.random_state,
        )
        cluster_embeddings = self._cluster_umap.fit_transform(embeddings)

        # 2. Compute 2D UMAP projection for the Persona Explorer scatter plot
        self._viz_umap = umap.UMAP(
            n_components=2,
            n_neighbors=n_neighbors,
            min_dist=0.15,
            metric="cosine",
            n_jobs=1,
            random_state=self.random_state,
        )
        coords_2d = self._viz_umap.fit_transform(embeddings)

        # 3. Try K from k_min to k_max (bounded by sample count) and pick the highest silhouette score
        valid_k_min = min(self.k_min, max(2, n_samples - 2))
        valid_k_max = max(valid_k_min, min(self.k_max, n_samples - 1))
        k_diagnostics: list[tuple[int, float]] = []

        best_k = valid_k_min
        best_score = -1.0
        best_kmeans: Optional[KMeans] = None
        fallback_k = valid_k_min
        fallback_score = -1.0
        fallback_kmeans: Optional[KMeans] = None
        # Minimum cluster size: at least 5% of signals (or 2, whichever is larger)
        min_cluster_size = max(2, int(n_samples * 0.05))

        for k in range(valid_k_min, valid_k_max + 1):
            km = KMeans(n_clusters=k, n_init=10, random_state=self.random_state)
            labels = km.fit_predict(cluster_embeddings)
            if len(set(labels)) < 2:
                continue
            score = float(silhouette_score(cluster_embeddings, labels))
            k_diagnostics.append((k, round(score, 4)))
            _, counts = np.unique(labels, return_counts=True)

            if score > fallback_score:
                fallback_score = score
                fallback_k = k
                fallback_kmeans = km

            # Avoid degenerate singleton clusters when picking best K
            if int(counts.min()) >= min_cluster_size and score > best_score:
                best_score = score
                best_k = k
                best_kmeans = km

        if best_kmeans is None:
            if fallback_kmeans is not None:
                best_kmeans = fallback_kmeans
                best_k = fallback_k
                best_score = fallback_score
            else:
                best_kmeans = KMeans(n_clusters=valid_k_min, n_init=10, random_state=self.random_state).fit(cluster_embeddings)
                best_k = valid_k_min
                best_score = 0.0

        self.best_k = best_k

        # 4. Fit Gaussian Mixture Model initialized on K-Means centroids for soft membership
        self._gmm = GaussianMixture(
            n_components=best_k,
            covariance_type="full",
            means_init=best_kmeans.cluster_centers_,
            reg_covar=1e-4,
            max_iter=300,
            random_state=self.random_state,
        )
        self._gmm.fit(cluster_embeddings)
        soft_probabilities = self._gmm.predict_proba(cluster_embeddings)
        hard_labels = soft_probabilities.argmax(axis=1)
        gmm_bic = float(self._gmm.bic(cluster_embeddings))

        return ClusteringOutput(
            cluster_embeddings=cluster_embeddings,
            coords_2d=coords_2d,
            best_k=best_k,
            best_silhouette=round(best_score, 4),
            k_diagnostics=k_diagnostics,
            hard_labels=hard_labels,
            soft_probabilities=soft_probabilities,
            gmm_bic=round(gmm_bic, 2),
        )

    def predict_visitor(self, query_embedding: np.ndarray) -> tuple[float, float, np.ndarray]:
        """Project an unseen visitor query embedding into 2D UMAP and compute GMM soft probabilities."""
        if self._cluster_umap is None or self._viz_umap is None or self._gmm is None:
            raise RuntimeError("PersonaClusterer must be fitted before predicting visitor membership.")

        if query_embedding.ndim == 1:
            query_embedding = query_embedding.reshape(1, -1)

        reduced_cluster = self._cluster_umap.transform(query_embedding)
        reduced_2d = self._viz_umap.transform(query_embedding)
        probs = self._gmm.predict_proba(reduced_cluster)[0]
        return float(reduced_2d[0, 0]), float(reduced_2d[0, 1]), probs
