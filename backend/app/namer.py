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


class BatchGeneratedProfile(GeneratedPersonaProfile):
    cluster_id: int = Field(description="Exact integer cluster_id being named.")


class BatchPersonaResponse(BaseModel):
    profiles: list[BatchGeneratedProfile]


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

    def name_all_clusters(
        self,
        cluster_inputs: list[tuple[int, list[ShopperSignal], list[str], list[Product]]],
    ) -> dict[int, GeneratedPersonaProfile]:
        """Name all discovered clusters in a single Gemini structured call for speed & distinct names."""
        if self.use_gemini and self._client is not None and cluster_inputs:
            sections: list[str] = []
            for cid, cluster_signals, top_keywords, candidate_products in cluster_inputs:
                dom_cat = Counter(s.category for s in cluster_signals).most_common(1)[0][0]
                dom_budget = Counter(s.price_bucket for s in cluster_signals).most_common(1)[0][0]
                quotes = " | ".join(s.text for s in cluster_signals[:5])
                skus = ", ".join(f"{p.sku}:{p.name}(INR {p.price_inr})" for p in candidate_products[:3])
                sections.append(
                    f"[Cluster {cid}] Category={dom_cat}, Budget={dom_budget}, "
                    f"Keywords={', '.join(top_keywords)}, SKUs=[{skus}], Signals=[{quotes}]"
                )

            prompt = (
                "You are an Indian D2C growth strategist (for KartAI.app sellers). "
                "Given the discovered buyer clusters below, produce ONE distinct, memorable persona profile "
                "for EACH cluster_id, including Meta/Google targeting keywords, negative exclusions, "
                "an Instagram Reel hook, and a warm WhatsApp cart-recovery DM.\n\n"
                + "\n".join(sections)
            )
            for model_name in self._fallback_models:
                if model_name in self._failed_models:
                    continue
                try:
                    interaction = self._client.interactions.create(
                        model=model_name,
                        input=prompt,
                        response_format={
                            "type": "text",
                            "mime_type": "application/json",
                            "schema": BatchPersonaResponse.model_json_schema(),
                        },
                        timeout=30.0,
                    )
                    parsed = BatchPersonaResponse.model_validate_json(interaction.output_text)
                    by_id = {item.cluster_id: item for item in parsed.profiles}
                    if all(cid in by_id for cid, _, _, _ in cluster_inputs):
                        self.backend_name = model_name
                        return by_id
                except Exception:
                    self._failed_models.add(model_name)
                    continue

        # Offline or fallback path
        results: dict[int, GeneratedPersonaProfile] = {}
        for cid, cluster_signals, top_keywords, candidate_products in cluster_inputs:
            results[cid] = self.name_cluster(
                cluster_id=cid,
                cluster_signals=cluster_signals,
                top_keywords=top_keywords,
                candidate_products=candidate_products,
            )
        return results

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
            f"You are an Indian D2C growth strategist (for KartAI.app sellers) naming shopper cluster #{cluster_id}.\n"
            f"Dominant Category: {dominant_category}\n"
            f"Dominant Price Bucket: {dominant_budget}\n"
            f"Top TF-IDF Terms: {', '.join(top_keywords)}\n"
            f"Sample Customer Signals (Instagram DMs, WhatsApp inquiries, searches, reviews, cart exits):\n{quotes_block}\n\n"
            f"Matching Store SKUs:\n{sku_lines}\n\n"
            "Name this buyer persona clearly and create a precise Meta/Google targeting kit, negative exclusions, "
            "an Instagram Reel hook, and a warm WhatsApp cart-recovery DM grounded strictly in the customer signals and SKUs above."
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
                ("acne", "salicylic", "oily", "student", "white cast", "niacinamide", "breakouts", "cicacalm"),
                "Acne-Safe Budget Students",
                "College and younger shoppers seeking non-comedogenic oil control under INR 600 with zero white cast.",
                [
                    "Fear of heavy creams clogging pores in humid Indian weather",
                    "Tight hostel/student budget (prefers routines under INR 600/item)",
                ],
                ["Oil-free matte finish", "Zero white cast SPF", "Clear starter combo value"],
                ["luxury anti-aging", "heavy facial oil", "rich winter balm", "premium hamper"],
            ),
            (
                ("haldi", "kurta", "anarkali", "bandhani", "jaipuri", "cotton", "ethnic", "kurti", "sangeet"),
                "Festive & Office Ethnic Shoppers",
                "Buyers seeking breathable cotton-lined festive kurta sets and pocket-friendly ethnic co-ords.",
                [
                    "Synthetic festive outfits feeling itchy or stuffy in outdoor functions",
                    "Uncertainty about sizing, bust fit, and daylight fabric look",
                ],
                ["Soft mulmul cotton lining", "Deep phone pockets", "Easy size exchange proof"],
                ["western bodycon", "heavy bridal lehenga 20k+", "synthetic polyester cheap", "men formal suit"],
            ),
            (
                ("anti-tarnish", "tarnish", "hoops", "chandbali", "jhumka", "jewelry", "gold", "waterproof", "oxidised"),
                "Everyday Anti-Tarnish & Festive Jewelry Buyers",
                "Shoppers looking for shower-safe 18K PVD gold basics and featherlight festive earrings.",
                [
                    "Cheap fashion jewelry turning black in humid coastal weather",
                    "Heavy wedding earrings hurting earlobes after 2 hours",
                ],
                ["316L steel PVD waterproof shine", "Nickel-free hypoallergenic", "Featherlight comfort"],
                ["24k pure bullion", "plastic costume kids", "men steel chain", "heavy temple bridal 5k+"],
            ),
            (
                ("candle", "hamper", "gift", "terracotta", "macrame", "diwali", "housewarming", "corporate", "soy"),
                "Handmade Décor & Occasion Gifters",
                "Thoughtful buyers ordering artisan candles, terracotta décor, and wedding/Diwali hampers with gift notes.",
                [
                    "Worry about fragile terracotta or jars breaking in courier transit",
                    "Need invoice hidden and handwritten gift card with 48h dispatch",
                ],
                ["Plastic-free artisan gift box", "Hidden price + custom note", "Double-cushioned 48h shipping"],
                ["cheap plastic return gift", "unwrapped bulk wholesale", "synthetic chemical air freshener"],
            ),
            (
                ("gut", "probiotic", "immunity", "joint", "knee", "sleep", "magnesium", "ashwagandha", "senior"),
                "Proactive Wellness & Senior Care Buyers",
                "Health-conscious urban workers & adult children buying gut, sleep, or elder joint-relief essentials.",
                [
                    "Skepticism about purity, sugar content, and morning drowsiness",
                    "Need clear lab-tested COA trust for elderly parents",
                ],
                ["Zero-sugar clean actives", "Non-habit-forming sleep/joint relief", "Lab-tested purity report"],
                ["miracle weight loss pill", "high-caffeine preworkout", "cheap synthetic multivitamin"],
            ),
            (
                ("upsc", "jee", "neet", "kota", "bootcamp", "genai", "python", "sql", "robotics", "phonics", "exam"),
                "Ambitious Exam Aspirants & Tech Upskillers",
                "Goal-driven learners & parents investing in structured PYQ revision kits, AI cohorts, and STEM toys.",
                [
                    "Outdated syllabus notes or toy projects that fail real interviews",
                    "Bandwidth constraints in Tier-2 hubs needing offline-ready materials",
                ],
                ["2026 syllabus-aligned revision", "Real deployed AI portfolio projects", "Mentor feedback"],
                ["pirated free pdfs", "generic motivational courses", "degree-only theory lectures"],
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
                instagram_reel_hook=(
                    f"POV: You finally found {lead_sku} — zero guesswork, built with {triggers[0].lower()}!"
                ),
                whatsapp_recovery_msg=(
                    f"Hey! Saw you checking out {lead_sku}. Quick note: it comes with {triggers[0].lower()} "
                    f"and {triggers[1].lower()} — reply here if you want us to pack it as a bundle!"
                ),
                recommended_bundle_angle=(
                    f"Pair {lead_sku} with its complementary {dominant_category.lower()} essentials for a ready-to-checkout routine."
                ),
            ),
        )


class CustomDomainBundle(BaseModel):
    products: list[Product]
    signals: list[ShopperSignal]


def synthesize_custom_domain(
    custom_prompt: str,
    use_gemini: bool = True,
) -> tuple[list[Product], list[ShopperSignal]]:
    """Generate realistic SKUs and region-tagged Indian D2C signals for any custom seller domain."""
    regions = [
        "Mumbai & Coastal West",
        "Bengaluru & Tech Hubs",
        "Delhi NCR",
        "Chennai & Hyderabad",
        "Pune & Student Hubs",
        "Tier-2 Emerging Cities",
    ]
    if use_gemini and settings.has_live_gemini:
        try:
            from google import genai

            client = genai.Client(api_key=settings.gemini_api_key)
            prompt = (
                f"A seller on KartAI wants to sell in this specific domain/niche: '{custom_prompt}'.\n"
                "Generate 4 realistic D2C products (price_inr 399..2999, stock 20..100, rating 4.6..4.9) "
                "and 12 realistic shopper signals (mix of instagram_dm, whatsapp_inquiry, search_query, review, cart_exit) "
                f"distributed across these Indian regions: {', '.join(regions)}. "
                "Make signals specific to buyer constraints, objections, and regional weather/lifestyle."
            )
            res = client.interactions.create(
                model=settings.chat_model,
                input=prompt,
                response_format={
                    "type": "text",
                    "mime_type": "application/json",
                    "schema": CustomDomainBundle.model_json_schema(),
                },
                timeout=25.0,
            )
            bundle = CustomDomainBundle.model_validate_json(res.output_text)
            if len(bundle.signals) >= 6 and bundle.products:
                return bundle.products, bundle.signals
        except Exception:
            pass

    # Deterministic offline fallback for custom domains
    topic = custom_prompt.strip()[:55] or "Custom D2C Product"
    products = [
        Product(
            sku="CST-01",
            name=f"{topic} Starter Pack",
            category=topic,
            sub_niche="Starter",
            price_inr=699,
            stock=60,
            rating=4.7,
            tags=["starter", "affordable", "daily-use"],
            highlights=f"Entry-level {topic} bundle designed for first-time buyers.",
        ),
        Product(
            sku="CST-02",
            name=f"{topic} Pro Care Kit",
            category=topic,
            sub_niche="Performance",
            price_inr=1499,
            stock=40,
            rating=4.8,
            tags=["pro", "bestseller", "value-bundle"],
            highlights=f"Complete {topic} routine with verified quality assurance.",
        ),
        Product(
            sku="CST-03",
            name=f"{topic} Festive Gift Box",
            category=topic,
            sub_niche="Gifting",
            price_inr=1899,
            stock=25,
            rating=4.9,
            tags=["gift-box", "express-dispatch", "premium"],
            highlights=f"Gift-ready {topic} box with custom note and zero price tag.",
        ),
    ]
    templates = [
        ("instagram_dm", regions[0], "under_800", f"Looking for affordable {topic} starter pack under 800 with COD"),
        ("review", regions[0], "under_800", f"The {topic} Starter Pack works great in humid weather, super budget friendly"),
        ("whatsapp_inquiry", regions[1], "1000_to_2000", f"Is the {topic} Pro Care Kit lab-tested and safe for daily use?"),
        ("search_query", regions[1], "1000_to_2000", f"best rated {topic} pro kit for working professionals india"),
        ("review", regions[2], "1000_to_2000", f"Ordered {topic} Festive Gift Box in Delhi NCR, loved the express unboxing"),
        ("cart_exit", regions[2], "1000_to_2000", f"Need custom gift note and bulk discount on {topic} gift box"),
        ("search_query", regions[3], "under_800", f"lightweight non-sticky {topic} for hot humid commute"),
        ("instagram_dm", regions[4], "under_800", f"Do college students get combo discount on {topic} starter kit?"),
        ("review", regions[4], "under_800", f"Fast Pune delivery and genuine quality for {topic} starter bundle"),
        ("whatsapp_inquiry", regions[5], "1000_to_2000", f"Can you deliver {topic} Pro Kit to Tier-2 cities with cash on delivery?"),
        ("review", regions[5], "1000_to_2000", f"Parents loved the {topic} Pro Kit, easy instructions and zero side issues"),
        ("cart_exit", regions[3], "1000_to_2000", f"Looking for refill subscription option for {topic} — currently unavailable"),
    ]
    signals = [
        ShopperSignal(
            id=f"CST-SIG-{i + 1:02d}",
            source=src,  # type: ignore[arg-type]
            category=topic,
            sub_niche="Custom",
            region=reg,
            price_bucket=pb,
            text=txt,
        )
        for i, (src, reg, pb, txt) in enumerate(templates)
    ]
    return products, signals
