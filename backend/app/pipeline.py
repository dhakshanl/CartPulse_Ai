"""End-to-end CartPulse AI pipeline: Embeddings -> UMAP -> K-Means (Silhouette) -> GMM -> Gemini Naming."""

from __future__ import annotations

from collections import Counter
import csv
import io
import json
from pathlib import Path
from typing import Optional
import numpy as np

from .clustering import PersonaClusterer
from .config import settings
from .copilot import StorefrontCopilot, product_to_text
from .embeddings import EmbeddingEngine
from .geo import compute_area_opportunities
from .namer import ClusterNamer, extract_top_keywords, synthesize_custom_domain
from .retrieval import ChromaRetriever
from .schemas import (
    ClassifyVisitorResponse,
    CopilotResponse,
    DemandGapItem,
    DomainInfo,
    KSearchResult,
    MembershipScore,
    PersonaCluster,
    PersonaDiscoveryResponse,
    Product,
    ShopperSignal,
    SignalPoint,
)


def load_json_catalog(data_dir: Path) -> list[Product]:
    path = data_dir / "catalog.json"
    raw = json.loads(path.read_text(encoding="utf-8"))
    return [Product.model_validate(item) for item in raw]


def load_json_signals(data_dir: Path) -> list[ShopperSignal]:
    path = data_dir / "signals.json"
    raw = json.loads(path.read_text(encoding="utf-8"))
    return [ShopperSignal.model_validate(item) for item in raw]


def parse_uploaded_signals(content: bytes, filename: str) -> list[ShopperSignal]:
    """Parse uploaded CSV or JSON shopper signals."""
    decoded = content.decode("utf-8")
    if filename.lower().endswith(".json"):
        raw = json.loads(decoded)
        return [ShopperSignal.model_validate(item) for item in raw]

    reader = csv.DictReader(io.StringIO(decoded))
    signals: list[ShopperSignal] = []
    for idx, row in enumerate(reader, start=1):
        text = (row.get("text") or row.get("query") or row.get("review") or "").strip()
        if not text:
            continue
        source = row.get("source", "search_query").strip().lower()
        if source not in ("search_query", "review", "cart_exit", "instagram_dm", "whatsapp_inquiry"):
            source = "search_query"
        signals.append(
            ShopperSignal(
                id=row.get("id") or f"UP-{idx:03d}",
                source=source,
                category=row.get("category") or "General",
                sub_niche=row.get("sub_niche") or "General",
                region=row.get("region") or "Mumbai & Coastal West",
                price_bucket=row.get("price_bucket") or "unspecified",
                text=text,
            )
        )
    return signals


def build_soft_membership_list(
    probs: np.ndarray,
    persona_names: dict[int, str],
    min_pct: float = 1.0,
) -> list[MembershipScore]:
    """Convert raw GMM probability vector into sorted MembershipScore items."""
    order = np.argsort(probs)[::-1]
    scores: list[MembershipScore] = []
    for cid in order:
        prob = float(probs[cid])
        pct = round(prob * 100.0, 1)
        if pct < min_pct and len(scores) > 0:
            continue
        name = persona_names.get(int(cid), f"Persona {cid}")
        scores.append(
            MembershipScore(
                cluster_id=int(cid),
                persona_name=name,
                probability=round(prob, 4),
                percentage_label=f"{round(prob * 100):.0f}% {name}",
            )
        )
    return scores


class CartPulsePipeline:
    """Stateful orchestrator caching fitted embeddings, UMAP, K-Means, GMM, and named personas."""

    def __init__(self, data_dir: Optional[Path] = None) -> None:
        self.data_dir = data_dir or settings.data_dir
        self.base_products: list[Product] = load_json_catalog(self.data_dir)
        self.base_signals: list[ShopperSignal] = load_json_signals(self.data_dir)
        self.products: list[Product] = list(self.base_products)
        self.signals: list[ShopperSignal] = list(self.base_signals)

        self._embedder: Optional[EmbeddingEngine] = None
        self._clusterer: Optional[PersonaClusterer] = None
        self._copilot: Optional[StorefrontCopilot] = None
        self._retriever: Optional[ChromaRetriever] = None
        self._use_gemini: bool = True
        self._persona_names: dict[int, str] = {}
        self._persona_map: dict[int, PersonaCluster] = {}
        self._last_discovery: Optional[PersonaDiscoveryResponse] = None
        self.active_preset: str = "d2c_curated"
        self.active_domain: str = "All"
        self.active_sub_niche: str = "All"
        self.active_custom_prompt: str = ""

    def get_domains(self) -> list[DomainInfo]:
        """List available seller domains, sub-niches, SKU counts, and signal counts."""
        domains: dict[str, dict[str, object]] = {}
        for prod in self.base_products:
            entry = domains.setdefault(prod.category, {"sub_niches": set(), "skus": 0, "signals": 0})
            entry["skus"] = int(entry["skus"]) + 1
            if prod.sub_niche:
                entry["sub_niches"].add(prod.sub_niche)  # type: ignore[union-attr]
        for sig in self.base_signals:
            entry = domains.setdefault(sig.category, {"sub_niches": set(), "skus": 0, "signals": 0})
            entry["signals"] = int(entry["signals"]) + 1
            if sig.sub_niche and sig.sub_niche != "General":
                entry["sub_niches"].add(sig.sub_niche)  # type: ignore[union-attr]
        return [
            DomainInfo(
                domain=name,
                sub_niches=sorted(meta["sub_niches"]),  # type: ignore[arg-type]
                sku_count=int(meta["skus"]),
                signal_count=int(meta["signals"]),
            )
            for name, meta in domains.items()
        ]

    def discover_domain(
        self,
        domain: str = "All",
        sub_niche: str = "All",
        custom_domain_prompt: str = "",
        cluster_dim: int = 8,
        k_min: int = 3,
        k_max: int = 8,
        use_gemini: bool = True,
    ) -> PersonaDiscoveryResponse:
        """Discover buyer personas & top sales areas for a specific seller domain or custom niche."""
        custom_clean = custom_domain_prompt.strip()
        if custom_clean:
            prods, sigs = synthesize_custom_domain(custom_clean, use_gemini=use_gemini)
            self.products = prods
            self.signals = sigs
            self.active_domain = custom_clean[:40]
            self.active_sub_niche = "Custom Niche"
            self.active_custom_prompt = custom_clean
            return self.discover_personas(
                cluster_dim=min(cluster_dim, 6),
                k_min=2,
                k_max=3,
                use_gemini=use_gemini,
            )

        self.active_custom_prompt = ""
        if domain == "All" or not domain:
            self.products = list(self.base_products)
            self.signals = list(self.base_signals)
            self.active_domain = "All"
            self.active_sub_niche = "All"
            return self.discover_personas(
                cluster_dim=cluster_dim,
                k_min=k_min,
                k_max=k_max,
                use_gemini=use_gemini,
            )

        dom_products = [p for p in self.base_products if p.category.lower() == domain.lower()]
        dom_signals = [s for s in self.base_signals if s.category.lower() == domain.lower()]
        if not dom_signals:
            dom_products = list(self.base_products)
            dom_signals = list(self.base_signals)

        eff_k_min, eff_k_max = k_min, min(k_max, max(3, len(dom_signals) // 4))
        self.active_domain = domain
        self.active_sub_niche = "All"

        if sub_niche and sub_niche != "All":
            sub_sigs = [s for s in dom_signals if s.sub_niche.lower() == sub_niche.lower()]
            sub_prods = [p for p in dom_products if p.sub_niche.lower() == sub_niche.lower()]
            if len(sub_sigs) >= 6:
                dom_signals = sub_sigs
                if sub_prods:
                    dom_products = sub_prods
                eff_k_min, eff_k_max = 2, 3
                self.active_sub_niche = sub_niche

        self.products = dom_products
        self.signals = dom_signals
        return self.discover_personas(
            cluster_dim=min(cluster_dim, max(2, len(dom_signals) - 2)),
            k_min=eff_k_min,
            k_max=eff_k_max,
            use_gemini=use_gemini,
        )

    def load_preset(self, preset: str, use_gemini: bool = True) -> PersonaDiscoveryResponse:
        """Switch between curated D2C demo data and real public Amazon e-commerce datasets."""
        if preset == "amazon_public":
            cat_path = self.data_dir / "public_amazon_catalog.json"
            sig_path = self.data_dir / "public_amazon_signals.csv"
            self.products = [Product.model_validate(item) for item in json.loads(cat_path.read_text(encoding="utf-8"))]
            self.signals = parse_uploaded_signals(sig_path.read_bytes(), sig_path.name)
            self.active_preset = "amazon_public"
            self.active_domain = "Amazon Public Retail"
            self.active_sub_niche = "All"
            self.active_custom_prompt = ""
        else:
            self.base_products = load_json_catalog(self.data_dir)
            self.base_signals = load_json_signals(self.data_dir)
            self.products = list(self.base_products)
            self.signals = list(self.base_signals)
            self.active_preset = "d2c_curated"
            self.active_domain = "All"
            self.active_sub_niche = "All"
            self.active_custom_prompt = ""
        return self.discover_personas(use_gemini=use_gemini)

    def discover_personas(
        self,
        signals: Optional[list[ShopperSignal]] = None,
        cluster_dim: int = 8,
        k_min: int = 3,
        k_max: int = 8,
        use_gemini: bool = True,
    ) -> PersonaDiscoveryResponse:
        """Run full pipeline: Embeddings -> UMAP -> K-Means (silhouette) -> GMM -> Gemini naming."""
        if signals is not None:
            self.signals = signals
        self._use_gemini = use_gemini

        signal_texts = [s.text for s in self.signals]
        embedder = EmbeddingEngine(use_gemini=use_gemini)
        signal_embeddings = embedder.fit_transform_documents(signal_texts)
        prev_backend = embedder.backend_name
        product_embeddings = embedder.transform_texts([product_to_text(p) for p in self.products], task_type="CLUSTERING")
        if embedder.backend_name != prev_backend:
            signal_embeddings = embedder.fit_transform_documents(signal_texts)

        clusterer = PersonaClusterer(cluster_dim=cluster_dim, k_min=k_min, k_max=k_max)
        clustering = clusterer.fit_predict(signal_embeddings)

        # Initialize ChromaDB retriever (ephemeral in-memory)
        retriever = ChromaRetriever(embedder)
        retriever.initialize(self.products, self.signals)

        copilot = StorefrontCopilot(
            products=self.products,
            embedder=embedder,
            product_embeddings=product_embeddings,
            retriever=retriever,
        )
        namer = ClusterNamer(use_gemini=use_gemini)

        # Group signals per cluster ID
        grouped_indices: dict[int, list[int]] = {cid: [] for cid in range(clustering.best_k)}
        for idx, label in enumerate(clustering.hard_labels):
            grouped_indices[int(label)].append(idx)

        persona_names: dict[int, str] = {}
        personas: list[PersonaCluster] = []
        total_signals = len(self.signals)

        cluster_inputs = []
        for cid in range(clustering.best_k):
            idxs = grouped_indices.get(cid, [])
            if not idxs:
                continue
            cluster_signals = [self.signals[i] for i in idxs]
            cluster_texts = [s.text for s in cluster_signals]
            top_keywords = extract_top_keywords(cluster_texts, signal_texts, top_n=6)

            mean_vec = signal_embeddings[idxs].mean(axis=0)
            norm = np.linalg.norm(mean_vec)
            if norm > 0:
                mean_vec = mean_vec / norm
            prod_sims = product_embeddings @ mean_vec
            top_prod_idx = np.argsort(prod_sims)[::-1][:3]
            recommended_skus = [self.products[i] for i in top_prod_idx]
            cluster_inputs.append((cid, idxs, cluster_signals, cluster_texts, top_keywords, recommended_skus))

        profile_map = namer.name_all_clusters(
            [(item[0], item[2], item[4], item[5]) for item in cluster_inputs]
        )
        profiles = [profile_map[item[0]] for item in cluster_inputs]

        for (cid, idxs, cluster_signals, cluster_texts, top_keywords, recommended_skus), profile in zip(
            cluster_inputs, profiles
        ):
            persona_names[cid] = profile.persona_name
            centroid_x = float(clustering.coords_2d[idxs, 0].mean())
            centroid_y = float(clustering.coords_2d[idxs, 1].mean())
            dominant_price = Counter(s.price_bucket for s in cluster_signals).most_common(1)[0][0]

            personas.append(
                PersonaCluster(
                    cluster_id=cid,
                    persona_name=profile.persona_name,
                    tagline=profile.tagline,
                    signal_count=len(cluster_signals),
                    share_pct=round((len(cluster_signals) / total_signals) * 100.0, 1),
                    top_keywords=top_keywords,
                    pain_points=profile.pain_points,
                    buying_triggers=profile.buying_triggers,
                    dominant_price_bucket=dominant_price,
                    centroid_2d=(round(centroid_x, 4), round(centroid_y, 4)),
                    sample_signals=cluster_texts[:4],
                    recommended_skus=recommended_skus,
                    ad_kit=profile.ad_kit,
                )
            )

        # Build 2D scatter points with GMM soft membership percentages
        points: list[SignalPoint] = []
        for idx, sig in enumerate(self.signals):
            soft_list = build_soft_membership_list(clustering.soft_probabilities[idx], persona_names)
            points.append(
                SignalPoint(
                    id=sig.id,
                    source=sig.source,
                    category=sig.category,
                    sub_niche=sig.sub_niche,
                    region=sig.region,
                    price_bucket=sig.price_bucket,
                    text=sig.text,
                    umap_x=round(float(clustering.coords_2d[idx, 0]), 4),
                    umap_y=round(float(clustering.coords_2d[idx, 1]), 4),
                    cluster_id=int(clustering.hard_labels[idx]),
                    soft_memberships=soft_list,
                )
            )

        # Detect demand gaps & rank top Indian sales areas
        demand_gaps = self._detect_demand_gaps(signal_embeddings, product_embeddings)
        top_sales_areas, geo_exclusions = compute_area_opportunities(
            signals=self.signals,
            hard_labels=[int(x) for x in clustering.hard_labels],
            persona_names=persona_names,
            domain=self.active_domain,
            custom_prompt=self.active_custom_prompt,
        )

        self._embedder = embedder
        self._clusterer = clusterer
        self._copilot = copilot
        self._retriever = retriever
        self._persona_names = persona_names
        self._persona_map = {p.cluster_id: p for p in personas}

        result = PersonaDiscoveryResponse(
            active_domain=self.active_domain,
            active_sub_niche=self.active_sub_niche,
            embedding_backend=embedder.backend_name,
            naming_backend=namer.backend_name,
            total_signals=total_signals,
            cluster_dim=cluster_dim,
            best_k=clustering.best_k,
            best_silhouette_score=clustering.best_silhouette,
            gmm_bic=clustering.gmm_bic,
            k_diagnostics=[KSearchResult(k=k, silhouette_score=s) for k, s in clustering.k_diagnostics],
            personas=sorted(personas, key=lambda p: p.signal_count, reverse=True),
            points=points,
            demand_gaps=demand_gaps,
            top_sales_areas=top_sales_areas,
            geo_exclusions=geo_exclusions,
        )
        self._last_discovery = result
        return result

    def _detect_demand_gaps(
        self,
        signal_embeddings: np.ndarray,
        product_embeddings: np.ndarray,
    ) -> list[DemandGapItem]:
        """Flag queries/cart exits mentioning unmet specs or low similarity to existing catalog."""
        sim_matrix = signal_embeddings @ product_embeddings.T
        max_sims = sim_matrix.max(axis=1)
        gaps: list[DemandGapItem] = []

        for idx, sig in enumerate(self.signals):
            if sig.source == "review":
                continue
            score = float(max_sims[idx])
            lower = sig.text.lower()
            explicit_gap = any(
                phrase in lower
                for phrase in ("out of stock", "3xl", "custom engraved", "corporate", "minimum quantity")
            )
            if score < 0.22 or explicit_gap:
                reason = (
                    "Explicit out-of-stock or missing variant demand mentioned by shopper."
                    if explicit_gap
                    else "Low semantic catalog coverage for this recurring buyer query."
                )
                gaps.append(
                    DemandGapItem(
                        signal_id=sig.id,
                        query_text=sig.text,
                        category=sig.category,
                        best_match_score=round(score, 3),
                        reason=reason,
                    )
                )
        gaps.sort(key=lambda g: g.best_match_score)
        return gaps[:6]

    def get_or_discover(self) -> PersonaDiscoveryResponse:
        if self._last_discovery is None:
            cache_path = self.data_dir / "precomputed_personas.json"
            if cache_path.exists():
                cached = PersonaDiscoveryResponse.model_validate_json(cache_path.read_text(encoding="utf-8"))
                self._last_discovery = cached
                self._persona_names = {p.cluster_id: p.persona_name for p in cached.personas}
                self._persona_map = {p.cluster_id: p for p in cached.personas}
                return cached
            return self.discover_personas()
        return self._last_discovery

    def _ensure_fitted(self) -> None:
        if self._embedder is None or self._clusterer is None or self._copilot is None:
            self.discover_personas(use_gemini=self._use_gemini)

    def classify_visitor(self, query: str, budget_max_inr: Optional[int] = None) -> ClassifyVisitorResponse:
        """Project a live visitor query through fitted UMAP + GMM for soft persona membership."""
        self.get_or_discover()
        self._ensure_fitted()
        assert self._embedder is not None and self._clusterer is not None and self._copilot is not None

        q_vec = self._embedder.transform_texts([query], task_type="CLUSTERING")[0]
        umap_x, umap_y, probs = self._clusterer.predict_visitor(q_vec)
        soft_list = build_soft_membership_list(probs, self._persona_names, min_pct=5.0)
        summary = ", ".join(m.percentage_label for m in soft_list[:2])
        top_cluster_id = soft_list[0].cluster_id
        primary_persona = soft_list[0].persona_name

        matched = [prod for prod, _ in self._copilot.rank_products(query, budget_max_inr=budget_max_inr, top_k=3)]
        top_persona_obj = self._persona_map.get(top_cluster_id)
        ad_angle = (
            top_persona_obj.ad_kit.recommended_bundle_angle
            if top_persona_obj is not None
            else "Match visitor intent with a curated starter bundle."
        )

        return ClassifyVisitorResponse(
            query=query,
            umap_x=round(umap_x, 4),
            umap_y=round(umap_y, 4),
            primary_persona=primary_persona,
            membership_summary=summary,
            soft_memberships=soft_list,
            matched_products=matched,
            recommended_ad_angle=ad_angle,
        )

    def copilot_recommend(
        self,
        query: str,
        budget_max_inr: Optional[int] = None,
        utm_persona_id: Optional[int] = None,
        use_gemini: Optional[bool] = None,
    ) -> CopilotResponse:
        """Recommend grounded bundle products with optional UTM persona context."""
        self.get_or_discover()
        self._ensure_fitted()
        assert self._embedder is not None and self._clusterer is not None and self._copilot is not None

        q_vec = self._embedder.transform_texts([query], task_type="CLUSTERING")[0]
        _, _, probs = self._clusterer.predict_visitor(q_vec)
        soft_list = build_soft_membership_list(probs, self._persona_names, min_pct=5.0)

        detected_persona = soft_list[0].persona_name if soft_list else None
        if utm_persona_id is not None and utm_persona_id in self._persona_map:
            detected_persona = self._persona_map[utm_persona_id].persona_name

        effective_gemini = self._use_gemini if use_gemini is None else use_gemini
        return self._copilot.recommend_bundle(
            query=query,
            soft_memberships=soft_list,
            budget_max_inr=budget_max_inr,
            detected_persona=detected_persona,
            use_gemini=effective_gemini,
        )
