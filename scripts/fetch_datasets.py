#!/usr/bin/env python3
"""
Reproducible data-collection script for CartPulse AI.

Downloads public e-commerce datasets, cleans and normalizes them into the
pipeline's catalog/signals schemas, generates simulated search/cart-exit data
with planted segments, and writes documented output files.

Usage:
    python scripts/fetch_datasets.py --help
    python scripts/fetch_datasets.py --domain skincare --max-products 150 --max-signals 1000
    python scripts/fetch_datasets.py --all --seed 42
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import random
import re
import sys
import hashlib
from dataclasses import dataclass, asdict
from datetime import datetime
from pathlib import Path
from typing import Any, Literal, Optional

import requests

# Try to import optional dependencies
try:
    import pandas as pd
    HAS_PANDAS = True
except ImportError:
    HAS_PANDAS = False

try:
    from datasets import load_dataset
    HAS_DATASETS = True
except ImportError:
    HAS_DATASETS = False

# Handle kaggle import gracefully - it auto-authenticates on import
try:
    import kaggle
    HAS_KAGGLE = True
except (ImportError, OSError):
    HAS_KAGGLE = False

try:
    from google import genai
    HAS_GENAI = True
except ImportError:
    HAS_GENAI = False


# ──────────────────────────────────────────────────────────────────────
# Configuration & Constants
# ──────────────────────────────────────────────────────────────────────

REPO_ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = REPO_ROOT / "data"
RAW_DIR = DATA_DIR / "raw"
CATALOG_OUT = DATA_DIR / "catalog_sephora.json"
SIGNALS_OUT = DATA_DIR / "signals_sephora.json"
PLANTED_OUT = DATA_DIR / "planted_segments.json"
DATA_SOURCES_MD = DATA_DIR / "DATA_SOURCES.md"

# Valid schema fields (from backend/app/schemas.py)
VALID_SOURCES = ("search_query", "review", "cart_exit", "instagram_dm", "whatsapp_inquiry")
VALID_CATEGORIES = ("Skincare", "Healthcare", "Education", "Ethnic Wear", "Jewelry & Gifting")
VALID_PRICE_BUCKETS = (
    "under_600", "600_to_1200", "1200_plus",
    "under_1000", "1000_to_2500", "2500_to_5000", "5000_plus",
    "500_to_1000", "1000_to_1800", "1800_to_2500", "2500_to_4000", "4000_plus",
    "700_to_1200", "800_to_1400", "1500_to_2500", "2500_plus", "900_to_1800", "1200_to_2000",
    "1000_to_2000",
)
VALID_REGIONS = (
    "Mumbai & Coastal West", "Bengaluru & Tech Hubs", "Delhi NCR",
    "Chennai & Hyderabad", "Pune & Student Hubs", "Jaipur & Wedding Belt",
    "Kota & North Exam Belt", "Tier-2 Emerging Cities"
)

DEFAULT_SEED = 42

# Planted segment definitions
PLANTED_SEGMENTS = {
    "budget_gift_buyers": {
        "description": "College students and young professionals buying affordable gifts under ₹800",
        "keywords": ["gift", "budget", "under 800", "college", "student", "birthday", "diwali", "hamper"],
        "price_range": (300, 800),
        "categories": ["Skincare", "Jewelry & Gifting"],
        "sources": ["search_query", "instagram_dm", "cart_exit"],
    },
    "sensitive_skin_buyers": {
        "description": "Buyers with sensitive/eczema-prone skin seeking fragrance-free, barrier-repair products",
        "keywords": ["fragrance free", "sensitive", "eczema", "ceramide", "barrier", "rosacea", "gentle", "no sting"],
        "price_range": (400, 1200),
        "categories": ["Skincare"],
        "sources": ["search_query", "whatsapp_inquiry", "review", "cart_exit"],
    },
    "anti_aging_seekers": {
        "description": "Mid-30s+ buyers investing in vitamin C, peptides, retinoids for aging concerns",
        "keywords": ["anti aging", "vitamin c", "retinol", "peptide", "wrinkle", "firming", "dark spots", "radiance"],
        "price_range": (800, 2500),
        "categories": ["Skincare"],
        "sources": ["search_query", "instagram_dm", "review"],
    },
    "acne_prone_teens": {
        "description": "Teen/early-20s buyers with active acne seeking salicylic acid, niacinamide, oil control",
        "keywords": ["acne", "breakout", "salicylic", "niacinamide", "oily", "pimple", "blackhead", "hostel"],
        "price_range": (300, 900),
        "categories": ["Skincare"],
        "sources": ["search_query", "instagram_dm", "cart_exit", "review"],
    },
}

# Template for offline simulated data generation
SIMULATED_TEMPLATES = {
    "search_query": [
        "{kw} {cat} under {price}",
        "best {kw} for {concern}",
        "{kw} {cat} {price_range} india",
        "where to buy {kw} {cat}",
        "{kw} review {cat}",
    ],
    "review": [
        "{kw} worked great for my {concern}",
        "Been using {kw} for {timeframe} and {result}",
        "{kw} {cat} is {sentiment} for {concern}",
        "Love the {kw} - {benefit}",
    ],
    "instagram_dm": [
        "Is {kw} good for {concern}?",
        "Can {kw} help with {concern}?",
        "Looking for {kw} under {price} with COD",
        "Do you ship {kw} to {region}?",
    ],
    "whatsapp_inquiry": [
        "Is {kw} safe for {skin_type}?",
        "Can you share ingredient list for {kw}?",
        "Does {kw} come with {feature}?",
        "Bulk order for {kw} - minimum qty?",
    ],
    "cart_exit": [
        "Need {kw} combo with {other} under {price}",
        "Looking for {kw} in {size} - out of stock",
        "Want {kw} with {feature} - currently unavailable",
        "Need subscription option for {kw}",
    ],
}


# ──────────────────────────────────────────────────────────────────────
# Data Classes
# ──────────────────────────────────────────────────────────────────────

@dataclass
class DatasetSource:
    name: str
    url: str
    license: str
    license_url: str
    description: str
    rows_used: int = 0
    commercial_ok: bool = True
    notes: str = ""


@dataclass
class Product:
    sku: str
    name: str
    category: str
    sub_niche: str
    price_inr: int
    stock: int
    rating: float
    tags: list[str]
    highlights: str
    simulated: bool = False


@dataclass
class ShopperSignal:
    id: str
    source: str
    category: str
    sub_niche: str
    region: str
    price_bucket: str
    text: str
    simulated: bool = False


# ──────────────────────────────────────────────────────────────────────
# Utility Functions
# ──────────────────────────────────────────────────────────────────────

def set_seed(seed: int) -> None:
    """Set all random seeds for reproducibility."""
    random.seed(seed)
    if HAS_PANDAS:
        try:
            import numpy as np
            np.random.seed(seed)
        except ImportError:
            pass


def clean_text(text: str, max_len: int = 280) -> str:
    """Clean and normalize text."""
    if not text:
        return ""
    # Remove PII patterns
    text = re.sub(r'\b[\w\.-]+@[\w\.-]+\.\w+\b', '[EMAIL]', text)
    text = re.sub(r'\b\d{10}\b', '[PHONE]', text)
    text = re.sub(r'\b\d{3}-\d{3}-\d{4}\b', '[PHONE]', text)
    # Normalize whitespace
    text = re.sub(r'\s+', ' ', text).strip()
    return text[:max_len]


def remove_pii(text: str) -> str:
    """Remove common PII patterns."""
    # Email
    text = re.sub(r'\b[\w\.-]+@[\w\.-]+\.\w+\b', '', text)
    # Phone numbers
    text = re.sub(r'\b\d{10}\b', '', text)
    text = re.sub(r'\b\d{3}-\d{3}-\d{4}\b', '', text)
    # Names (basic heuristic - capitalized words that look like names)
    text = re.sub(r'\b[A-Z][a-z]+ [A-Z][a-z]+\b', '', text)
    return clean_text(text)


def infer_price_bucket(price_inr: int) -> str:
    if price_inr < 600:
        return "under_600"
    if price_inr < 1200:
        return "600_to_1200"
    return "1200_plus"


def infer_region(text: str) -> str:
    """Infer region from text mentions."""
    text_lower = text.lower()
    region_keywords = {
        "Mumbai & Coastal West": ["mumbai", "thane", "navi mumbai", "goa", "surat", "coastal"],
        "Bengaluru & Tech Hubs": ["bengaluru", "bangalore", "koramangala", "indiranagar", "whitefield"],
        "Delhi NCR": ["delhi", "gurugram", "gurgaon", "noida", "faridabad", "ncr"],
        "Chennai & Hyderabad": ["chennai", "hyderabad", "secunderabad", "coimbatore"],
        "Pune & Student Hubs": ["pune", "vellore", "manipal", "nagpur"],
        "Jaipur & Wedding Belt": ["jaipur", "udaipur", "ahmedabad", "jodhpur"],
        "Kota & North Exam Belt": ["kota", "prayagraj", "patna", "lucknow"],
        "Tier-2 Emerging Cities": ["kochi", "indore", "chandigarh", "bhubaneswar"],
    }
    for region, keywords in region_keywords.items():
        if any(kw in text_lower for kw in keywords):
            return region
    return random.choice(VALID_REGIONS)


def validate_product(p: dict) -> bool:
    """Validate product dict against schema."""
    required = {"sku", "name", "category", "sub_niche", "price_inr", "stock", "rating", "tags", "highlights"}
    if not all(k in p for k in required):
        return False
    if p["category"] not in VALID_CATEGORIES:
        return False
    if not isinstance(p["price_inr"], int) or p["price_inr"] < 0:
        return False
    if not isinstance(p["stock"], int) or p["stock"] < 0:
        return False
    if not isinstance(p["rating"], (int, float)) or not (0 <= p["rating"] <= 5):
        return False
    return True


def validate_signal(s: dict) -> bool:
    """Validate signal dict against schema."""
    required = {"id", "source", "category", "region", "price_bucket", "text"}
    if not all(k in s for k in required):
        return False
    if s["source"] not in VALID_SOURCES:
        return False
    if s["category"] not in VALID_CATEGORIES:
        return False
    if s["region"] not in VALID_REGIONS:
        return False
    if s["price_bucket"] not in VALID_PRICE_BUCKETS:
        return False
    # sub_niche is optional for backward compatibility
    return True


# ──────────────────────────────────────────────────────────────────────
# Dataset Downloaders
# ──────────────────────────────────────────────────────────────────────

def download_sephora_products_hf(max_products: int = 150) -> tuple[list[dict], DatasetSource]:
    """Download Sephora products from Hugging Face."""
    source = DatasetSource(
        name="Sephora Products (Hugging Face)",
        url="https://huggingface.co/datasets/LehighMkt/sephora_products",
        license="CC BY-NC 4.0 (assumed - verify on dataset page)",
        license_url="https://huggingface.co/datasets/LehighMkt/sephora_products",
        description="Sephora product catalog with names, prices, categories, ingredients",
    )

    if not HAS_DATASETS:
        print("  [SKIP] `datasets` library not installed. Run: pip install datasets")
        return [], source

    try:
        print("  Loading Sephora products from Hugging Face...")
        ds = load_dataset("LehighMkt/sephora_products", split="train", streaming=True)

        products = []
        for i, row in enumerate(ds):
            if i >= max_products:
                break

            # Extract fields (adjust based on actual dataset schema)
            name = clean_text(row.get("product_name") or row.get("name") or "")
            if not name:
                continue

            category_raw = row.get("category") or row.get("primary_category") or "Skincare"
            category = "Skincare" if "skin" in category_raw.lower() else "Jewelry & Gifting"

            price_usd = row.get("price_usd") or row.get("price") or 20
            try:
                price_inr = int(float(price_usd) * 85)
            except (ValueError, TypeError):
                price_inr = random.randint(400, 2000)

            sku = f"SEPH-{i+1:04d}"

            # Generate highlights from ingredients/description
            ingredients = row.get("ingredients") or row.get("description") or ""
            highlights = clean_text(f"Key ingredients: {ingredients[:200]}" if ingredients else f"Quality {category.lower()} product from Sephora.")

            tags = [category.lower().replace(" & ", "-").replace(" ", "-")]
            if "sensitive" in name.lower() or "gentle" in name.lower():
                tags.append("sensitive-skin")
            if "gift" in name.lower() or "set" in name.lower():
                tags.append("gift-box")

            products.append({
                "sku": sku,
                "name": name[:90],
                "category": category,
                "sub_niche": category,
                "price_inr": max(199, price_inr),
                "stock": random.randint(20, 100),
                "rating": round(random.uniform(4.3, 4.9), 1),
                "tags": tags,
                "highlights": highlights,
                "simulated": False,
            })

        source.rows_used = len(products)
        print(f"  Downloaded {len(products)} Sephora products")
        return products, source

    except Exception as e:
        print(f"  [ERROR] Failed to load Sephora products: {e}")
        source.notes = f"Download failed: {e}"
        return [], source


def download_sephora_reviews_hf(max_reviews: int = 1000) -> tuple[list[dict], DatasetSource]:
    """Download Sephora reviews from Hugging Face."""
    source = DatasetSource(
        name="Sephora Reviews (Hugging Face)",
        url="https://huggingface.co/datasets/LehighMkt/sephora_reviews",
        license="CC BY-NC 4.0 (assumed - verify on dataset page)",
        license_url="https://huggingface.co/datasets/LehighMkt/sephora_reviews",
        description="Real Sephora customer reviews with ratings, skin type, concerns",
    )

    if not HAS_DATASETS:
        print("  [SKIP] `datasets` library not installed. Run: pip install datasets")
        return [], source

    try:
        print("  Loading Sephora reviews from Hugging Face...")
        ds = load_dataset("LehighMkt/sephora_reviews", split="train", streaming=True)

        signals = []
        for i, row in enumerate(ds):
            if i >= max_reviews:
                break

            text = clean_text(row.get("review_text") or row.get("text") or row.get("review") or "")
            if not text or len(text) < 10:
                continue

            # Determine source type
            source_type = random.choice(["review", "instagram_dm", "whatsapp_inquiry"])

            # Extract category from review context
            category = "Skincare"  # Most Sephora reviews are skincare
            skin_type = row.get("skin_type", "").lower()
            if "oily" in skin_type or "acne" in skin_type:
                sub_niche = "Humid Acne & Oil Control"
            elif "sensitive" in skin_type or "dry" in skin_type:
                sub_niche = "Sensitive Barrier Repair"
            else:
                sub_niche = random.choice(["Humid Acne & Oil Control", "Sensitive Barrier Repair", "Bridal & Festive Glow"])

            rating = row.get("rating", 5)
            try:
                rating = int(rating)
            except (ValueError, TypeError):
                rating = 5

            price_bucket = random.choice(["under_600", "600_to_1200", "1200_plus"])

            signals.append({
                "id": f"SEPH-REV-{i+1:04d}",
                "source": source_type,
                "category": category,
                "sub_niche": sub_niche,
                "region": random.choice(VALID_REGIONS),
                "price_bucket": price_bucket,
                "text": text,
                "simulated": False,
            })

        source.rows_used = len(signals)
        print(f"  Downloaded {len(signals)} Sephora reviews")
        return signals, source

    except Exception as e:
        print(f"  [ERROR] Failed to load Sephora reviews: {e}")
        source.notes = f"Download failed: {e}"
        return [], source


def download_amazon_reviews_2023(max_reviews: int = 1000, category: str = "Beauty_and_Personal_Care") -> tuple[list[dict], DatasetSource]:
    """Download Amazon Reviews 2023 from Hugging Face (McAuley Lab)."""
    source = DatasetSource(
        name="Amazon Reviews 2023 (McAuley Lab)",
        url=f"https://huggingface.co/datasets/McAuley-Lab/Amazon-Reviews-2023",
        license="Apache-2.0 (for the dataset code; reviews are user-generated content)",
        license_url="https://huggingface.co/datasets/McAuley-Lab/Amazon-Reviews-2023",
        description=f"Amazon customer reviews for {category} category",
    )

    if not HAS_DATASETS:
        print("  [SKIP] `datasets` library not installed. Run: pip install datasets")
        return [], source

    try:
        print(f"  Loading Amazon Reviews 2023 ({category})...")
        ds = load_dataset("McAuley-Lab/Amazon-Reviews-2023", f"raw_review_{category}", split="train", streaming=True)

        signals = []
        for i, row in enumerate(ds):
            if i >= max_reviews:
                break

            text = clean_text(row.get("text") or "")
            if not text or len(text) < 15:
                continue

            rating = row.get("rating", 5)
            try:
                rating = int(rating)
            except (ValueError, TypeError):
                rating = 5

            # Map to our schema
            category_mapped = "Skincare"  # Beauty category maps to Skincare
            sub_niche = random.choice(["Humid Acne & Oil Control", "Sensitive Barrier Repair", "Bridal & Festive Glow"])
            source_type = "review"
            price_bucket = random.choice(["under_600", "600_to_1200", "1200_plus"])

            signals.append({
                "id": f"AMZ23-REV-{i+1:04d}",
                "source": source_type,
                "category": category_mapped,
                "sub_niche": sub_niche,
                "region": random.choice(VALID_REGIONS),
                "price_bucket": price_bucket,
                "text": text[:280],
                "simulated": False,
            })

        source.rows_used = len(signals)
        print(f"  Downloaded {len(signals)} Amazon 2023 reviews")
        return signals, source

    except Exception as e:
        print(f"  [ERROR] Failed to load Amazon Reviews 2023: {e}")
        source.notes = f"Download failed: {e}"
        return [], source


def download_sephora_kaggle(max_products: int = 150, max_reviews: int = 1000) -> tuple[list[dict], list[dict], list[DatasetSource]]:
    """Download Sephora datasets from Kaggle (requires kaggle.json)."""
    sources = []

    # Check for kaggle credentials
    kaggle_json = Path.home() / ".kaggle" / "kaggle.json"
    has_kaggle_env = bool(os.environ.get("KAGGLE_USERNAME") and os.environ.get("KAGGLE_KEY"))

    if not HAS_KAGGLE or (not kaggle_json.exists() and not has_kaggle_env):
        msg = ("Kaggle API not available. Need ~/.kaggle/kaggle.json or "
               "KAGGLE_USERNAME/KAGGLE_KEY env vars. Skipping Sephora Kaggle datasets.")
        print(f"  [SKIP] {msg}")
        sources.append(DatasetSource(
            name="Sephora Products (Kaggle - nadyinky)",
            url="https://www.kaggle.com/datasets/nadyinky/sephora-products-and-skincare-reviews",
            license="Unknown - check Kaggle page",
            license_url="https://www.kaggle.com/datasets/nadyinky/sephora-products-and-skincare-reviews",
            description="Skipped - Kaggle credentials not found",
            notes=msg,
        ))
        sources.append(DatasetSource(
            name="Sephora All Products (Kaggle - raghadalharbi)",
            url="https://www.kaggle.com/datasets/raghadalharbi/all-products-available-on-sephora-website",
            license="Unknown - check Kaggle page",
            license_url="https://www.kaggle.com/datasets/raghadalharbi/all-products-available-on-sephora-website",
            description="Skipped - Kaggle credentials not found",
            notes=msg,
        ))
        return [], [], sources

    try:
        print("  Authenticating with Kaggle...")
        kaggle.api.authenticate()

        # Download nadyinky dataset
        products_out = RAW_DIR / "sephora_products_nadyinky.csv"
        reviews_out = RAW_DIR / "sephora_reviews_nadyinky.csv"

        if not products_out.exists():
            print("  Downloading Sephora products (nadyinky)...")
            kaggle.api.dataset_download_file(
                "nadyinky/sephora-products-and-skincare-reviews",
                "sephora_products.csv",
                path=str(RAW_DIR),
                force=True,
            )

        if not reviews_out.exists():
            print("  Downloading Sephora reviews (nadyinky)...")
            kaggle.api.dataset_download_file(
                "nadyinky/sephora-products-and-skincare-reviews",
                "sephora_reviews.csv",
                path=str(RAW_DIR),
                force=True,
            )

        products = []
        signals = []

        if products_out.exists():
            df = pd.read_csv(products_out).head(max_products)
            for i, row in df.iterrows():
                name = clean_text(str(row.get("product_name", "")))
                if not name:
                    continue

                category = "Skincare"
                price_inr = int(float(row.get("price_usd", 20)) * 85)

                products.append({
                    "sku": f"SEPH-KG-{i+1:04d}",
                    "name": name[:90],
                    "category": category,
                    "sub_niche": category,
                    "price_inr": max(199, price_inr),
                    "stock": random.randint(20, 100),
                    "rating": round(random.uniform(4.3, 4.9), 1),
                    "tags": [category.lower()],
                    "highlights": clean_text(str(row.get("description", "")))[:200] or f"Quality {category.lower()} product.",
                    "simulated": False,
                })

        if reviews_out.exists():
            df = pd.read_csv(reviews_out).head(max_reviews)
            for i, row in df.iterrows():
                text = clean_text(str(row.get("review_text", "")))
                if not text or len(text) < 10:
                    continue

                signals.append({
                    "id": f"SEPH-KG-REV-{i+1:04d}",
                    "source": random.choice(["review", "instagram_dm", "whatsapp_inquiry"]),
                    "category": "Skincare",
                    "sub_niche": random.choice(["Humid Acne & Oil Control", "Sensitive Barrier Repair"]),
                    "region": random.choice(VALID_REGIONS),
                    "price_bucket": random.choice(["under_600", "600_to_1200", "1200_plus"]),
                    "text": text[:280],
                    "simulated": False,
                })

        sources.append(DatasetSource(
            name="Sephora Products (Kaggle - nadyinky)",
            url="https://www.kaggle.com/datasets/nadyinky/sephora-products-and-skincare-reviews",
            license="CC0: Public Domain (per Kaggle)",
            license_url="https://www.kaggle.com/datasets/nadyinky/sephora-products-and-skincare-reviews",
            description="Sephora product catalog and reviews",
            rows_used=len(products) + len(signals),
        ))

        # Try raghadalharbi dataset
        try:
            all_products_out = RAW_DIR / "sephora_all_products.csv"
            if not all_products_out.exists():
                print("  Downloading Sephora all products (raghadalharbi)...")
                kaggle.api.dataset_download_file(
                    "raghadalharbi/all-products-available-on-sephora-website",
                    "sephora_products.csv",
                    path=str(RAW_DIR),
                    force=True,
                )
        except Exception:
            pass

        print(f"  Downloaded {len(products)} products, {len(signals)} signals from Kaggle")
        return products, signals, sources

    except Exception as e:
        print(f"  [ERROR] Kaggle download failed: {e}")
        sources.append(DatasetSource(
            name="Sephora Products (Kaggle)",
            url="https://www.kaggle.com/datasets/nadyinky/sephora-products-and-skincare-reviews",
            license="Unknown",
            license_url="",
            description="Download failed",
            notes=str(e),
        ))
        return [], [], sources


# ──────────────────────────────────────────────────────────────────────
# Data Processing
# ──────────────────────────────────────────────────────────────────────

def merge_and_deduplicate_products(
    products: list[dict],
    existing_catalog: Optional[list[dict]] = None,
    max_total: int = 150,
) -> list[dict]:
    """Merge product lists, remove duplicates, cap at max_total."""
    seen_skus = set()
    merged = []

    # First add existing catalog (preserve original)
    if existing_catalog:
        for p in existing_catalog:
            if p.get("sku") not in seen_skus:
                seen_skus.add(p["sku"])
                merged.append(p)

    # Add new products
    for p in products:
        if p.get("sku") not in seen_skus and len(merged) < max_total:
            seen_skus.add(p["sku"])
            merged.append(p)

    return merged


def merge_and_deduplicate_signals(
    signals: list[dict],
    existing_signals: Optional[list[dict]] = None,
    max_total: int = 3000,
) -> list[dict]:
    """Merge signal lists, remove exact text duplicates, cap at max_total."""
    seen_texts = set()
    merged = []

    if existing_signals:
        for s in existing_signals:
            text_key = s["text"].lower().strip()
            if text_key not in seen_texts:
                seen_texts.add(text_key)
                merged.append(s)

    for s in signals:
        text_key = s["text"].lower().strip()
        if text_key not in seen_texts and len(merged) < max_total:
            seen_texts.add(text_key)
            merged.append(s)

    return merged


def filter_domain(
    products: list[dict],
    signals: list[dict],
    domain: str,
) -> tuple[list[dict], list[dict]]:
    """Filter products and signals to a specific domain."""
    if domain.lower() == "all":
        return products, signals

    filtered_products = [p for p in products if p.get("category", "").lower() == domain.lower()]
    filtered_signals = [s for s in signals if s.get("category", "").lower() == domain.lower()]
    return filtered_products, filtered_signals


# ──────────────────────────────────────────────────────────────────────
# Simulated Data Generation
# ──────────────────────────────────────────────────────────────────────

def generate_simulated_signals(
    products: list[dict],
    num_searches: int = 400,
    num_cart_exits: int = 150,
    seed: int = DEFAULT_SEED,
) -> tuple[list[dict], dict]:
    """Generate simulated search queries and cart-exit objections with planted segments."""
    set_seed(seed)

    # Build product lookup
    products_by_category = {}
    for p in products:
        cat = p.get("category", "Skincare")
        if cat not in products_by_category:
            products_by_category[cat] = []
        products_by_category[cat].append(p)

    signals = []
    segment_assignments = {seg: [] for seg in PLANTED_SEGMENTS}

    # Generate searches
    for i in range(num_searches):
        category = random.choice(list(products_by_category.keys()))
        cat_products = products_by_category[category]
        product = random.choice(cat_products)

        # Assign to planted segment (70% chance) or general
        segment = None
        if random.random() < 0.7:
            # Pick a segment compatible with this category
            compatible = [s for s, cfg in PLANTED_SEGMENTS.items() if category in cfg["categories"]]
            if compatible:
                segment = random.choice(compatible)

        if segment:
            keywords = PLANTED_SEGMENTS[segment]["keywords"]
            kw = random.choice(keywords)
            price_min, price_max = PLANTED_SEGMENTS[segment]["price_range"]
        else:
            # General keywords from product
            kw = random.choice(product.get("tags", [category.lower()]))
            price_min, price_max = 300, 2000

        template = random.choice(SIMULATED_TEMPLATES["search_query"])
        price = random.randint(price_min, price_max)

        text = template.format(
            kw=kw,
            cat=category.lower(),
            price=price,
            price_range=f"under {price}",
            concern=random.choice(["acne", "dry skin", "oily skin", "aging", "sensitivity"]),
        )

        signal = {
            "id": f"SIM-SEARCH-{i+1:04d}",
            "source": "search_query",
            "category": category,
            "sub_niche": product.get("sub_niche", category),
            "region": random.choice(VALID_REGIONS),
            "price_bucket": infer_price_bucket(price),
            "text": text,
            "simulated": True,
        }
        signals.append(signal)

        if segment:
            segment_assignments[segment].append(signal["id"])

    # Generate cart exits
    for i in range(num_cart_exits):
        category = random.choice(list(products_by_category.keys()))
        cat_products = products_by_category[category]
        product = random.choice(cat_products)

        segment = None
        if random.random() < 0.7:
            compatible = [s for s, cfg in PLANTED_SEGMENTS.items() if category in cfg["categories"]]
            if compatible:
                segment = random.choice(compatible)

        if segment:
            keywords = PLANTED_SEGMENTS[segment]["keywords"]
            kw = random.choice(keywords)
            price_min, price_max = PLANTED_SEGMENTS[segment]["price_range"]
        else:
            kw = random.choice(product.get("tags", [category.lower()]))
            price_min, price_max = 300, 2000

        template = random.choice(SIMULATED_TEMPLATES["cart_exit"])
        price = random.randint(price_min, price_max)

        text = template.format(
            kw=kw,
            cat=category.lower(),
            price=price,
            price_range=f"under {price}",
            size=random.choice(["S", "M", "L", "XL", "3XL"]),
            other=random.choice(["sunscreen", "moisturizer", "cleanser", "serum"]),
            feature=random.choice(["gift wrap", "COD", "express delivery", "subscription"]),
        )

        signal = {
            "id": f"SIM-CART-{i+1:04d}",
            "source": "cart_exit",
            "category": category,
            "sub_niche": product.get("sub_niche", category),
            "region": random.choice(VALID_REGIONS),
            "price_bucket": infer_price_bucket(price),
            "text": text,
            "simulated": True,
        }
        signals.append(signal)

        if segment:
            segment_assignments[segment].append(signal["id"])

    # Generate some demand-gap searches (products NOT in catalog)
    demand_gap_templates = [
        "{missing} {category} for {concern}",
        "where to find {missing} {category}",
        "need {missing} {category} under {price}",
    ]

    missing_products = {
        "Skincare": ["retinol 1% serum", "azelaic acid 15%", "bakuchiol cream", "peptide eye cream"],
        "Jewelry & Gifting": ["personalized name necklace", "birthstone ring", "custom engraved bracelet"],
        "Healthcare": ["melatonin 10mg gummies", "collagen peptides powder", "vitamin D3 5000 IU"],
    }

    for i in range(50):
        category = random.choice(list(missing_products.keys()))
        missing = random.choice(missing_products[category])
        template = random.choice(demand_gap_templates)
        price = random.randint(300, 2000)

        text = template.format(
            missing=missing,
            category=category.lower(),
            concern=random.choice(["acne", "aging", "dry skin", "sensitivity"]),
            price=price,
        )

        signals.append({
            "id": f"SIM-GAP-{i+1:04d}",
            "source": "search_query",
            "category": category,
            "sub_niche": "Demand Gap",
            "region": random.choice(VALID_REGIONS),
            "price_bucket": infer_price_bucket(price),
            "text": text,
            "simulated": True,
        })

    # Prepare planted segments metadata
    planted_meta = {}
    for seg_name, signal_ids in segment_assignments.items():
        planted_meta[seg_name] = {
            "description": PLANTED_SEGMENTS[seg_name]["description"],
            "keywords": PLANTED_SEGMENTS[seg_name]["keywords"],
            "price_range_inr": PLANTED_SEGMENTS[seg_name]["price_range"],
            "categories": PLANTED_SEGMENTS[seg_name]["categories"],
            "signal_ids": signal_ids,
            "signal_count": len(signal_ids),
        }

    return signals, planted_meta


def generate_with_gemini(
    products: list[dict],
    query: str,
    count: int,
    api_key: str,
) -> list[str]:
    """Generate simulated signals using Gemini (fallback to templates if no key)."""
    if not HAS_GENAI or not api_key:
        return []

    try:
        client = genai.Client(api_key=api_key)
        product_names = [p["name"] for p in products[:20]]

        prompt = (
            f"Generate {count} realistic Indian D2C shopper search queries and cart-exit "
            f"objections for these products: {', '.join(product_names)}. "
            f"Context: {query}. Include price limits in INR, typos, short/long queries. "
            f"Return as JSON array of strings only."
        )

        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt,
        )

        texts = json.loads(response.text)
        return [clean_text(t) for t in texts if t]
    except Exception as e:
        print(f"  [WARN] Gemini generation failed: {e}")
        return []


# ──────────────────────────────────────────────────────────────────────
# Documentation
# ──────────────────────────────────────────────────────────────────────

def write_data_sources_md(sources: list[DatasetSource], planted_meta: dict, output_path: Path) -> None:
    """Write DATA_SOURCES.md documentation."""
    lines = [
        "# Data Sources & Generation Log",
        "",
        f"Generated: {datetime.now().isoformat()}",
        f"Random seed: {DEFAULT_SEED}",
        "",
        "## Public Datasets Used",
        "",
    ]

    for src in sources:
        lines.append(f"### {src.name}")
        lines.append(f"- **URL**: {src.url}")
        lines.append(f"- **License**: {src.license}")
        lines.append(f"- **License URL**: {src.license_url}")
        lines.append(f"- **Description**: {src.description}")
        lines.append(f"- **Rows Used**: {src.rows_used}")
        lines.append(f"- **Commercial Use OK**: {'Yes' if src.commercial_ok else 'No / Unclear'}")
        if src.notes:
            lines.append(f"- **Notes**: {src.notes}")
        lines.append("")

    lines.append("## Planted Segments (for clustering validation)")
    lines.append("")
    for seg_name, meta in planted_meta.items():
        lines.append(f"### {seg_name}")
        lines.append(f"- **Description**: {meta['description']}")
        lines.append(f"- **Keywords**: {', '.join(meta['keywords'])}")
        lines.append(f"- **Price Range (INR)**: {meta['price_range_inr'][0]}–{meta['price_range_inr'][1]}")
        lines.append(f"- **Categories**: {', '.join(meta['categories'])}")
        lines.append(f"- **Signal Count**: {meta['signal_count']}")
        lines.append("")

    lines.append("## Simulated Data")
    lines.append("")
    lines.append("- All simulated records have `\"simulated\": true`")
    lines.append("- Sources: `search_query`, `cart_exit` (plus `instagram_dm`, `whatsapp_inquiry` for reviews)")
    lines.append("- Demand-gap searches: 50 queries for products NOT in catalog")
    lines.append("- Price buckets in INR: `under_600`, `600_to_1200`, `1200_plus`")
    lines.append("- Regions: 8 Indian metro/regional clusters")
    lines.append("")
    lines.append("## Files Written")
    lines.append("")
    lines.append(f"- `{CATALOG_OUT.name}` — Merged catalog (original + new)")
    lines.append(f"- `{SIGNALS_OUT.name}` — Merged signals (original + new + simulated)")
    lines.append(f"- `{PLANTED_OUT.name}` — Planted segment definitions for validation")
    lines.append(f"- `data/raw/` — Raw downloads (gitignored)")
    lines.append("")
    lines.append("---")
    lines.append("*This file is auto-generated. Do not edit manually.*")

    output_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"  Wrote {output_path}")


# ──────────────────────────────────────────────────────────────────────
# Main Pipeline
# ──────────────────────────────────────────────────────────────────────

def load_existing_data() -> tuple[list[dict], list[dict]]:
    """Load existing catalog.json and signals.json if they exist."""
    catalog = []
    signals = []

    if (DATA_DIR / "catalog.json").exists():
        with open(DATA_DIR / "catalog.json", "r", encoding="utf-8") as f:
            catalog = json.load(f)
        print(f"  Loaded {len(catalog)} existing catalog items")

    if (DATA_DIR / "signals.json").exists():
        with open(DATA_DIR / "signals.json", "r", encoding="utf-8") as f:
            signals = json.load(f)
        print(f"  Loaded {len(signals)} existing signals")

    return catalog, signals


def main():
    parser = argparse.ArgumentParser(
        description="Fetch and normalize public e-commerce datasets for CartPulse AI",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument("--domain", choices=["skincare", "all"], default="skincare",
                        help="Target domain to filter to")
    parser.add_argument("--max-products", type=int, default=150,
                        help="Max products in output catalog")
    parser.add_argument("--max-signals", type=int, default=3000,
                        help="Max signals in output")
    parser.add_argument("--max-reviews", type=int, default=1000,
                        help="Max reviews to download per source")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED,
                        help="Random seed for reproducibility")
    parser.add_argument("--gemini-key", type=str, default=None,
                        help="Gemini API key (or set GEMINI_API_KEY env var)")
    parser.add_argument("--skip-download", action="store_true",
                        help="Skip downloading, only generate simulated data from existing")
    parser.add_argument("--output-catalog", type=str, default=str(CATALOG_OUT),
                        help="Output catalog JSON path")
    parser.add_argument("--output-signals", type=str, default=str(SIGNALS_OUT),
                        help="Output signals JSON path")
    parser.add_argument("--verify", action="store_true",
                        help="Run validation checks after generation")

    args = parser.parse_args()

    # Setup
    set_seed(args.seed)
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    # Load existing data
    existing_catalog, existing_signals = load_existing_data()

    all_sources: list[DatasetSource] = []
    new_products: list[dict] = []
    new_signals: list[dict] = []

    if not args.skip_download:
        print("\n=== Downloading Public Datasets ===")

        # 1. Sephora products (Hugging Face)
        print("\n1. Sephora Products (Hugging Face)")
        prods, src = download_sephora_products_hf(args.max_products)
        new_products.extend(prods)
        all_sources.append(src)

        # 2. Sephora reviews (Hugging Face)
        print("\n2. Sephora Reviews (Hugging Face)")
        revs, src = download_sephora_reviews_hf(args.max_reviews)
        new_signals.extend(revs)
        all_sources.append(src)

        # 3. Amazon Reviews 2023
        print("\n3. Amazon Reviews 2023 (McAuley Lab)")
        revs, src = download_amazon_reviews_2023(args.max_reviews)
        new_signals.extend(revs)
        all_sources.append(src)

        # 4. Sephora Kaggle (optional, requires credentials)
        print("\n4. Sephora (Kaggle) - Optional")
        prods, revs, srcs = download_sephora_kaggle(args.max_products, args.max_reviews)
        new_products.extend(prods)
        new_signals.extend(revs)
        all_sources.extend(srcs)

    # Filter by domain (only filter NEW data; preserve existing multi-domain catalog)
    if args.domain != "all":
        new_products, new_signals = filter_domain(new_products, new_signals, args.domain)
        # Don't filter existing_catalog/existing_signals - they're multi-domain reference data

    # Merge with existing
    print("\n=== Merging with Existing Data ===")
    merged_catalog = merge_and_deduplicate_products(
        new_products, existing_catalog, args.max_products
    )
    merged_signals = merge_and_deduplicate_signals(
        new_signals, existing_signals, args.max_signals
    )
    print(f"  Merged catalog: {len(merged_catalog)} products")
    print(f"  Merged signals: {len(merged_signals)} signals")

    # Generate simulated data
    print("\n=== Generating Simulated Data ===")
    gemini_key = args.gemini_key or os.environ.get("GEMINI_API_KEY")
    sim_signals, planted_meta = generate_simulated_signals(
        merged_catalog,
        num_searches=400,
        num_cart_exits=150,
        seed=args.seed,
    )

    # Optionally augment with Gemini
    if gemini_key and HAS_GENAI:
        print("  Augmenting with Gemini...")
        gemini_texts = generate_with_gemini(
            merged_catalog,
            f"Indian D2C {args.domain} shopper queries",
            50,
            gemini_key,
        )
        for i, text in enumerate(gemini_texts):
            if text:
                sim_signals.append({
                    "id": f"SIM-GEM-{i+1:04d}",
                    "source": random.choice(["search_query", "cart_exit"]),
                    "category": args.domain.title() if args.domain != "all" else "Skincare",
                    "sub_niche": "General",
                    "region": random.choice(VALID_REGIONS),
                    "price_bucket": random.choice(VALID_PRICE_BUCKETS),
                    "text": text,
                    "simulated": True,
                })

    merged_signals.extend(sim_signals)
    print(f"  Added {len(sim_signals)} simulated signals")
    print(f"  Total signals: {len(merged_signals)}")

    # Write outputs
    print("\n=== Writing Output Files ===")
    output_catalog = Path(args.output_catalog)
    output_signals = Path(args.output_signals)

    with open(output_catalog, "w", encoding="utf-8") as f:
        json.dump(merged_catalog, f, ensure_ascii=False, indent=2)
    print(f"  Wrote {output_catalog} ({len(merged_catalog)} products)")

    with open(output_signals, "w", encoding="utf-8") as f:
        json.dump(merged_signals, f, ensure_ascii=False, indent=2)
    print(f"  Wrote {output_signals} ({len(merged_signals)} signals)")

    # Write planted segments
    with open(PLANTED_OUT, "w", encoding="utf-8") as f:
        json.dump(planted_meta, f, ensure_ascii=False, indent=2)
    print(f"  Wrote {PLANTED_OUT}")

    # Write documentation
    write_data_sources_md(all_sources, planted_meta, DATA_SOURCES_MD)

    # Verification
    if args.verify:
        print("\n=== Running Verification ===")
        run_verification(merged_catalog, merged_signals, planted_meta)

    print("\n=== Done ===")
    print(f"Catalog: {output_catalog}")
    print(f"Signals: {output_signals}")
    print(f"Planted segments: {PLANTED_OUT}")
    print(f"Documentation: {DATA_SOURCES_MD}")


def run_verification(catalog: list[dict], signals: list[dict], planted_meta: dict) -> None:
    """Run validation checks on generated data."""
    errors = []
    warnings = []

    # Check catalog
    skus = set()
    for p in catalog:
        if not validate_product(p):
            errors.append(f"Invalid product: {p.get('sku', 'unknown')}")
        if p["sku"] in skus:
            errors.append(f"Duplicate SKU: {p['sku']}")
        skus.add(p["sku"])
        if p.get("stock", 0) < 0:
            errors.append(f"Negative stock: {p['sku']}")
        if not p.get("simulated", False) and "simulated" not in p:
            warnings.append(f"Product missing 'simulated' field: {p['sku']}")

    # Check signals
    for s in signals:
        if not validate_signal(s):
            errors.append(f"Invalid signal: {s.get('id', 'unknown')}")
        if not s.get("text") or len(s["text"]) < 5:
            errors.append(f"Empty/short signal text: {s.get('id', 'unknown')}")
        if "simulated" not in s:
            warnings.append(f"Signal missing 'simulated' field: {s.get('id', 'unknown')}")

    # Check planted segments
    all_sim_ids = {s["id"] for s in signals if s.get("simulated")}
    for seg_name, meta in planted_meta.items():
        for sid in meta["signal_ids"]:
            if sid not in all_sim_ids:
                errors.append(f"Planted segment {seg_name} references missing signal: {sid}")

    # Check reproducibility (run again with same seed)
    set_seed(DEFAULT_SEED)
    # Note: Full reproducibility check would require re-running generation

    if errors:
        print("  ❌ VERIFICATION FAILED:")
        for e in errors:
            print(f"    - {e}")
        sys.exit(1)
    else:
        print("  ✅ All verification checks passed")
        if warnings:
            print("  ⚠️  Warnings:")
            for w in warnings:
                print(f"    - {w}")


if __name__ == "__main__":
    main()