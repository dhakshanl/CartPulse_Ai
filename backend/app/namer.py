"""Gemini-powered cluster naming and marketing Ad-Kit generator."""

from __future__ import annotations

from collections import Counter
import re
from typing import Optional
from pydantic import BaseModel, Field
from sklearn.feature_extraction.text import TfidfVectorizer

from .config import settings
from .schemas import AdKit, Product, ShopperSignal


class GeneratedPersonaProfile(BaseModel):
    persona_name: str = Field(description="Memorable 2-4 word buyer persona name, e.g. 'Acne-Safe Budget Students'.")
    tagline: str = Field(description="Concise 1-sentence summary of who this buyer is and what drives them.")
    pain_points: list[str] = Field(description="2-3 specific shopper pain points or checkout objections.")
    buying_triggers: list[str] = Field(description="2-3 specific proof points or features that convince them to buy.")
    ad_kit: AdKit


def extract_top_keywords(cluster_texts: list[str], all_texts: list[str], top_n: int = 6) -> list[str]:
    """Extract representative TF-IDF terms for a cluster relative to all shopper signals."""
    if not cluster_texts:
        return []
    vec = TfidfVectorizer(ngram_range=(1, 2), stop_words="english", max_features=300)
    vec.fit(all_texts if len(all_texts) >= 2 else cluster_texts)
    mat = vec.transform(cluster_texts)
    mean_scores = mat.mean(axis=0).A1
    vocab = vec.get_feature_names_out()
    top_indices = mean_scores.argsort()[::-1]

    selected: list[str] = []
    for idx in top_indices:
        term = str(vocab[idx])
        if mean_scores[idx] <= 0:
            break
        if any(term in existing and term != existing for existing in selected):
            continue
        selected.append(term)
        if len(selected) >= top_n:
            break
    return selected


class ClusterNamer:
    """Names discovered UMAP+K-Means/GMM clusters using Gemini with resilient model fallback."""

    def __init__(self, use_gemini: bool = True) -> None:
        self.use_gemini = bool(use_gemini and settings.has_live_gemini)
        self.backend_name = settings.chat_model if self.use_gemini else "local-heuristic-namer"
        self._client = None
        self._failed_models: set[str] = set()
        self._fallback_models = list(
            dict.fromkeys([settings.chat_model, "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"])
        )
        if self.use_gemini:
            from google import genai

            self._client = genai.Client(api_key=settings.gemini_api_key)

    def name_cluster(
        self,
        cluster_id: int,
        cluster_signals: list[ShopperSignal],
        top_keywords: list[str],
        candidate_products: list[Product],
    ) -> GeneratedPersonaProfile:
        """Generate a human-readable persona profile and ad-targeting kit for one cluster."""
        dominant_category = Counter(s.category for s in cluster_signals).most_common(1)[0][0]
        dominant_budget = Counter(s.price_bucket for s in cluster_signals).most_common(1)[0][0]
        sample_quotes = [s.text for s in cluster_signals[:8]]

        if self.use_gemini and self._client is not None:
            for model_name in self._fallback_models:
                if model_name in self._failed_models:
                    continue
                try:
                    profile = self._name_with_gemini(
                        model_name=model_name,
                        cluster_id=cluster_id,
                        dominant_category=dominant_category,
                        dominant_budget=dominant_budget,
                        top_keywords=top_keywords,
                        sample_quotes=sample_quotes,
                        candidate_products=candidate_products,
                    )
                    self.backend_name = model_name
                    return profile
                except Exception:
                    self._failed_models.add(model_name)
                    continue
            self.backend_name = "local-heuristic-namer (fallback)"

        return self._name_offline(
            cluster_id=cluster_id,
            dominant_category=dominant_category,
            dominant_budget=dominant_budget,
            top_keywords=top_keywords,
            sample_quotes=sample_quotes,
            candidate_products=candidate_products,
        )

    def _name_with_gemini(
        self,
        model_name: str,
        cluster_id: int,
        dominant_category: str,
        dominant_budget: str,
        top_keywords: list[str],
        sample_quotes: list[str],
        candidate_products: list[Product],
    ) -> GeneratedPersonaProfile:
        assert self._client is not None
        sku_lines = "\n".join(
            f"- {p.sku}: {p.name} (INR {p.price_inr}, tags={', '.join(p.tags[:4])})"
            for p in candidate_products[:4]
        )
        quotes_block = "\n".join(f"- {q}" for q in sample_quotes)
        prompt = (
            f"You are an e-commerce growth strategist naming shopper cluster #{cluster_id}.\n"
            f"Dominant Category: {dominant_category}\n"
            f"Dominant Price Bucket: {dominant_budget}\n"
            f"Top TF-IDF Terms: {', '.join(top_keywords)}\n"
            f"Sample Customer Signals (searches, reviews, cart exits):\n{quotes_block}\n\n"
            f"Matching Store SKUs:\n{sku_lines}\n\n"
            "Name this buyer persona clearly and create a precise Meta/Google targeting & ad copy kit "
            "grounded strictly in the customer language and SKUs above."
        )
        interaction = self._client.interactions.create(
            model=model_name,
            input=prompt,
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": GeneratedPersonaProfile.model_json_schema(),
            },
            timeout=20.0,
        )
        return GeneratedPersonaProfile.model_validate_json(interaction.output_text)

    def _name_offline(
        self,
        cluster_id: int,
        dominant_category: str,
        dominant_budget: str,
        top_keywords: list[str],
        sample_quotes: list[str],
        candidate_products: list[Product],
    ) -> GeneratedPersonaProfile:
        joined = " ".join(sample_quotes + top_keywords).lower()
        budget_label = dominant_budget.replace("_", " ").title()

        archetypes = [
            (
                ("acne", "salicylic", "oily", "student", "white cast", "niacinamide", "breakouts"),
                "Acne-Safe Budget Students",
                "Price-conscious younger shoppers seeking non-comedogenic oil control without white cast.",
                [
                    "Fear of heavy creams clogging pores in humid weather",
                    "Tight hostel/student budget (prefers routines under INR 600/item)",
                ],
                ["Oil-free matte finish", "Zero white cast SPF", "Clear starter combo value"],
                ["luxury anti-aging", "heavy facial oil", "rich winter balm", "premium hamper"],
            ),
            (
                ("sensitive", "fragrance", "ceramide", "rosacea", "redness", "eczema", "stinging", "oat"),
                "Sensitive-Skin Ingredient Purists",
                "Caution-first shoppers who scrutinize formulas for zero fragrance and barrier repair.",
                [
                    "Stinging or redness caused by hidden perfume or harsh actives",
                    "Distrust of vague marketing claims without ingredient transparency",
                ],
                ["100% fragrance-free & pH 5.5", "Colloidal oat + ceramides", "Dermatologist-gentle proof"],
                ["strong exfoliating peel", "heavy perfume", "flash bargain discount", "matte alcohol gel"],
            ),
            (
                ("gift", "bridal", "wedding", "festive", "vitamin c", "gua sha", "saffron", "hamper"),
                "Bridal & Festive Gift Buyers",
                "Occasion-driven buyers prioritizing radiance results, unboxing polish, and express delivery.",
                [
                    "Need premium gift-ready packaging without visible price tags",
                    "Strict ceremony deadlines requiring reliable 2-day shipping",
                ],
                ["Ribbon-wrapped luxury gift box", "Visible pre-event glow", "Custom gift note"],
                ["cheap budget refill", "unboxed travel sample", "plain single cleanser", "clearance sale"],
            ),
            (
                ("flat feet", "running", "marathon", "monsoon", "trail", "shoe", "massage", "runner"),
                "Performance & Monsoon Runners",
                "Active runners seeking arch support for flat feet, wet-road grip, and fast muscle recovery.",
                [
                    "Knee/shin pain from flat-feet shoes lacking real arch cushioning",
                    "Slipping and soaked socks on wet monsoon pavement",
                ],
                ["Dual-density arch support", "Water-repellent monsoon lugs", "Bounce-free phone pocket"],
                ["fashion sneaker", "casual flat sandal", "indoor slipper", "heavy leather boot"],
            ),
            (
                ("laptop", "backpack", "gan", "charger", "flight", "nomad", "remote", "macbook"),
                "Remote-Work & Travel Nomads",
                "Mobile professionals upgrading cabin bags, multi-port GaN power, and tidy tech carry.",
                [
                    "Carrying multiple bulky laptop/phone chargers on work trips",
                    "Rain leaks and cramped under-seat cabin bags for 16-inch laptops",
                ],
                ["65W single-brick GaN charging", "Weatherproof 16-inch protection", "Bundle savings"],
                ["school kids backpack", "low-watt slow charger", "bulky hard-shell trunk", "gaming desktop"],
            ),
        ]

        best_match = max(
            archetypes,
            key=lambda a: sum(joined.count(tok) for tok in a[0]),
        )
        best_hits = sum(joined.count(tok) for tok in best_match[0])

        if best_hits >= 2:
            _, persona_name, tagline, pain_points, triggers, negatives = best_match
        else:
            clean_kw = [re.sub(r"[^a-zA-Z0-9 ]", "", kw).title() for kw in top_keywords[:2]]
            suffix = " & ".join(k for k in clean_kw if k) or dominant_category
            persona_name = f"{dominant_category}: {suffix}"
            tagline = f"Intent cluster centered on {dominant_category.lower()} ({budget_label})."
            pain_points = [f"Hard to filter {dominant_category.lower()} products by exact fit", "Uncertainty before checkout"]
            triggers = ["Verified customer review proof", "Curated multi-item bundle"]
            negatives = ["unrelated clearance", "generic coupon hunters"]

        lead_sku = candidate_products[0].name if candidate_products else dominant_category
        top_kw_clean = [kw for kw in top_keywords[:4]]
        keywords = list(dict.fromkeys(top_kw_clean + [f"{dominant_category.lower()} {t}" for t in triggers[:2]]))[:7]

        return GeneratedPersonaProfile(
            persona_name=persona_name,
            tagline=tagline,
            pain_points=pain_points,
            buying_triggers=triggers,
            ad_kit=AdKit(
                meta_google_keywords=keywords,
                negative_exclusions=negatives,
                ad_headlines=[
                    f"Built for {persona_name}: Meet {lead_sku}",
                    f"Stop Guessing — {triggers[0]}",
                    f"Top-Rated {dominant_category} Bundle ({budget_label})",
                ],
                ad_primary_copy=(
                    f"Tired of {pain_points[0].lower()}? {lead_sku} is tailored for buyers looking for "
                    f"{', '.join(top_keywords[:3])}. Tap through to see your matched bundle in one click."
                ),
                recommended_bundle_angle=(
                    f"Pair {lead_sku} with its complementary {dominant_category.lower()} essentials for a ready-to-checkout routine."
                ),
            ),
        )
