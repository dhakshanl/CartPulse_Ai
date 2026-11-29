"""Transparent Sales Area & Geo-Market Opportunity scoring for Indian D2C sellers."""

from __future__ import annotations

from collections import Counter, defaultdict
from .schemas import AreaOpportunity, PersonaCluster, ShopperSignal

REGION_META: dict[str, dict[str, object]] = {
    "Mumbai & Coastal West": {
        "cities": ["Mumbai", "Thane", "Navi Mumbai", "Goa", "Surat"],
        "channels": ["Instagram Reels", "WhatsApp DM", "Meta Geo-Radius"],
        "domain_fit": {
            "Skincare": (92, "High coastal humidity drives year-round demand for oil-control gels & matte SPF."),
            "Jewelry & Gifting": (95, "Humid monsoon/coastal climate makes waterproof anti-tarnish gold a daily must-have."),
            "Ethnic Wear": (82, "Humid daily train commutes reward breathable pastel linen & cotton kurtis."),
            "Healthcare": (78, "Busy metro commuters look for sugar-free immunity & stress recovery."),
            "Education": (80, "High parent spending on screen-free kids STEM kits & career upskilling."),
        },
    },
    "Bengaluru & Tech Hubs": {
        "cities": ["Bengaluru", "Koramangala", "Indiranagar", "Whitefield"],
        "channels": ["Instagram Carousels", "Google Search", "WhatsApp Broadcast"],
        "domain_fit": {
            "Healthcare": (96, "High WFH & tech-burnout concentration drives sleep, magnesium & gut-health demand."),
            "Education": (97, "Dense software workforce fuels weekend GenAI, system design & analytics cohorts."),
            "Jewelry & Gifting": (90, "Strong apartment-décor, artisan candle & corporate employee gifting budgets."),
            "Ethnic Wear": (84, "Working professionals actively buy pocket-equipped cotton ethnic co-ords."),
            "Skincare": (82, "Ingredient-aware shoppers scrutinize fragrance-free barrier & ceramide formulas."),
        },
    },
    "Delhi NCR": {
        "cities": ["New Delhi", "Gurugram", "Noida", "Faridabad"],
        "channels": ["Instagram Reels", "Meta Wedding Lookalike", "WhatsApp VIP"],
        "domain_fit": {
            "Ethnic Wear": (95, "Peak sangeet, bridal trousseau & festive gathering spend across NCR."),
            "Skincare": (91, "Winter dryness & pollution spike demand for ceramide barrier repair & bridal kits."),
            "Jewelry & Gifting": (92, "High bulk order volume for wedding return gifts & Diwali hampers."),
            "Education": (88, "Major UPSC/PSC aspirant hub (Rajinder Nagar/Mukherjee Nagar) buying bilingual vaults."),
            "Healthcare": (80, "Strong demand for family immunity & senior joint-care supplements."),
        },
    },
    "Jaipur & Wedding Belt": {
        "cities": ["Jaipur", "Udaipur", "Ahmedabad", "Jodhpur"],
        "channels": ["Instagram Shop & DMs", "WhatsApp Catalog", "Meta Event Targeting"],
        "domain_fit": {
            "Ethnic Wear": (98, "Heartland of destination Haldi, Mehendi & traditional Chanderi/Bandhani demand."),
            "Jewelry & Gifting": (94, "High-intent wedding guest jewelry (Kundan/Chandbalis) & bulk return hampers."),
            "Skincare": (88, "Strong seasonal bridal & bridesmaid radiance gift-box orders."),
            "Healthcare": (70, "Moderate wellness demand concentrated in urban family households."),
            "Education": (74, "Growing state-exam & regional student revision demand."),
        },
    },
    "Chennai & Hyderabad": {
        "cities": ["Chennai", "Hyderabad", "Secunderabad", "Coimbatore"],
        "channels": ["Google Search", "Instagram Reels", "WhatsApp Quick Reply"],
        "domain_fit": {
            "Skincare": (93, "Hot, humid climate drives strong repeat demand for non-sticky matte SPF & acne gels."),
            "Education": (89, "Large engineering & IT corridor buying Python, SQL & GenAI placement tracks."),
            "Ethnic Wear": (86, "Breathable daily cotton kurtis & office bundles outperform heavy synthetics."),
            "Healthcare": (84, "High adoption of morning focus & gut-health daily routines."),
            "Jewelry & Gifting": (81, "Coastal/tropical humidity boosts sweatproof everyday jewelry interest."),
        },
    },
    "Pune & Student Hubs": {
        "cities": ["Pune", "Vellore", "Manipal", "Nagpur"],
        "channels": ["Instagram Reels", "College Creator Collabs", "WhatsApp COD Flow"],
        "domain_fit": {
            "Skincare": (91, "Dense hostel/college population seeking acne routines under INR 600 with COD."),
            "Education": (87, "Fresher & campus crowds actively upskilling in Python/SQL & exam prep."),
            "Jewelry & Gifting": (83, "Young apartment renters buying boho décor & under-1k housewarming gifts."),
            "Healthcare": (79, "Students & young professionals buying stress-relief & joint balms for parents."),
            "Ethnic Wear": (80, "Budget-conscious college festive & everyday kurti shoppers."),
        },
    },
    "Kota & North Exam Belt": {
        "cities": ["Kota", "Prayagraj", "Patna", "Lucknow"],
        "channels": ["YouTube Shorts", "WhatsApp Study Groups", "Google Search"],
        "domain_fit": {
            "Education": (98, "Highest concentration of JEE, NEET & UPSC aspirants seeking offline flashcards & mocks."),
            "Skincare": (76, "Hostel students seek affordable under-500 acne basics."),
            "Ethnic Wear": (75, "Local festive & Chikankari preference; lower premium trousseau share."),
            "Healthcare": (72, "Exam-season immunity & sleep support for students."),
            "Jewelry & Gifting": (65, "Lower ticket size for luxury home décor compared to metros."),
        },
    },
    "Tier-2 Emerging Cities": {
        "cities": ["Kochi", "Indore", "Chandigarh", "Bhubaneswar"],
        "channels": ["WhatsApp Broadcast", "Instagram Reels", "COD Trust Ads"],
        "domain_fit": {
            "Healthcare": (93, "Adult children in metros frequently order senior joint & immunity care for parents here."),
            "Education": (88, "High parent demand for kids spoken-English clubs & affordable bilingual UPSC prep."),
            "Ethnic Wear": (83, "Growing D2C festive & family celebration apparel adoption."),
            "Skincare": (79, "Rising trust in dermatologist-style barrier & gentle cleansers."),
            "Jewelry & Gifting": (80, "Steady demand for festive gifting with safe courier packaging reassurance."),
        },
    },
}


def compute_area_opportunities(
    signals: list[ShopperSignal],
    hard_labels: list[int],
    persona_names: dict[int, str],
    domain: str,
    custom_prompt: str = "",
) -> tuple[list[AreaOpportunity], list[str]]:
    """Score Indian regions/cities by signal density, domain fit, and high-intent channel urgency."""
    region_signals: dict[str, list[tuple[ShopperSignal, int]]] = defaultdict(list)
    for sig, label in zip(signals, hard_labels):
        region_signals[sig.region].append((sig, int(label)))

    total_sigs = max(1, len(signals))
    effective_domain = domain if domain in ("Skincare", "Healthcare", "Education", "Ethnic Wear", "Jewelry & Gifting") else _infer_domain(domain, custom_prompt)

    scored_rows: list[tuple[float, AreaOpportunity]] = []
    for region_name, meta in REGION_META.items():
        items = region_signals.get(region_name, [])
        sig_count = len(items)
        # Normalize density relative to signals present
        max_region_count = max((len(v) for v in region_signals.values()), default=1)
        density_score = (sig_count / max(1, max_region_count)) * 45.0 if sig_count > 0 else 4.0

        fit_map = meta["domain_fit"]  # type: ignore[assignment]
        fit_val, fit_reason = fit_map.get(effective_domain, (75, f"Balanced D2C buyer interest for {domain}."))
        fit_score = (fit_val / 100.0) * 35.0

        high_intent_count = sum(
            1 for s, _ in items if s.source in ("instagram_dm", "whatsapp_inquiry", "cart_exit")
        )
        urgency_score = (high_intent_count / max(1, sig_count)) * 20.0 if sig_count > 0 else 6.0

        total_score = round(min(99.0, density_score + fit_score + urgency_score), 1)
        if items:
            top_cid = Counter(lbl for _, lbl in items).most_common(1)[0][0]
            dom_persona = persona_names.get(top_cid, "Core Domain Buyer")
        else:
            dom_persona = next(iter(persona_names.values()), "Core Domain Buyer")

        cities: list[str] = list(meta["cities"])  # type: ignore[arg-type]
        channels: list[str] = list(meta["channels"])  # type: ignore[arg-type]

        opp = AreaOpportunity(
            area_name=region_name,
            cities=cities,
            opportunity_score=total_score,
            recommended_budget_share_pct=0.0,
            signal_count=sig_count,
            share_of_demand_pct=round((sig_count / total_sigs) * 100.0, 1),
            dominant_persona=dom_persona,
            why_this_area=fit_reason,
            best_channels=channels,
        )
        scored_rows.append((total_score, opp))

    scored_rows.sort(key=lambda pair: pair[0], reverse=True)
    top_areas = [opp for _, opp in scored_rows[:5]]
    low_fit_areas = [
        f"{opp.area_name} (score {opp.opportunity_score} — pause broad ads until top hubs scale)"
        for _, opp in scored_rows[-2:]
    ]

    # Allocate 100% ad budget across top 5 areas proportional to excess score
    weights = [max(5.0, a.opportunity_score - 35.0) for a in top_areas]
    w_sum = sum(weights) or 1.0
    allocated = 0.0
    for idx, area in enumerate(top_areas):
        if idx == len(top_areas) - 1:
            area.recommended_budget_share_pct = round(max(0.0, 100.0 - allocated), 1)
        else:
            pct = round((weights[idx] / w_sum) * 100.0, 1)
            area.recommended_budget_share_pct = pct
            allocated += pct

    return top_areas, low_fit_areas


def _infer_domain(domain: str, custom_prompt: str) -> str:
    txt = f"{domain} {custom_prompt}".lower()
    if any(w in txt for w in ("skin", "acne", "serum", "cream", "beauty", "hair", "sunscreen")):
        return "Skincare"
    if any(w in txt for w in ("health", "gut", "sleep", "joint", "pain", "supplement", "tea", "wellness", "diabetes")):
        return "Healthcare"
    if any(w in txt for w in ("edu", "exam", "course", "coding", "upsc", "jee", "student", "kids", "tutor", "learn")):
        return "Education"
    if any(w in txt for w in ("kurta", "saree", "ethnic", "fashion", "apparel", "dress", "wedding", "cotton")):
        return "Ethnic Wear"
    if any(w in txt for w in ("jewel", "earring", "gold", "candle", "decor", "gift", "hamper")):
        return "Jewelry & Gifting"
    return "Skincare"
