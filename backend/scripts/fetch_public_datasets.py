"""Fetch and normalize real public e-commerce datasets into CartPulse AI formats.

Sources:
1. luminati-io/eCommerce-dataset-samples (amazon-products.csv)
2. Hugging Face: juliensimon/amazon-shoe-reviews
"""

from __future__ import annotations

import csv
import json
from pathlib import Path
import re
import pandas as pd
import requests

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
AMAZON_CSV_URL = "https://raw.githubusercontent.com/luminati-io/eCommerce-dataset-samples/main/amazon-products.csv"
HF_SHOE_REVIEWS_URL = (
    "https://datasets-server.huggingface.co/rows"
    "?dataset=juliensimon%2Famazon-shoe-reviews&config=default&split=train&offset=0&length=100"
)


def _clean_text(value: object, max_len: int = 280) -> str:
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return ""
    text = re.sub(r"\s+", " ", str(value)).strip()
    return text[:max_len]


def _parse_price_inr(val: object, currency: object) -> int:
    if val is None or (isinstance(val, float) and pd.isna(val)):
        return 1499
    nums = re.findall(r"\d+(?:\.\d+)?", str(val).replace(",", ""))
    if not nums:
        return 1499
    amount = float(nums[0])
    curr = str(currency or "USD").upper()
    if "INR" in curr or "₹" in str(val):
        return max(199, int(round(amount)))
    # Convert USD-denominated sample prices to approximate INR for consistent UI
    return max(299, int(round(amount * 85)))


def _price_bucket(price_inr: int) -> str:
    if price_inr < 1000:
        return "under_1000"
    if price_inr < 2500:
        return "1000_to_2500"
    if price_inr < 5000:
        return "2500_to_5000"
    return "5000_plus"


def _extract_category(raw_cat: object) -> str:
    text = _clean_text(raw_cat, 120)
    if not text:
        return "General Retail"
    if text.startswith("[") and text.endswith("]"):
        try:
            items = json.loads(text)
            if isinstance(items, list) and items:
                return str(items[0])[:40]
        except Exception:
            pass
    return text.split(",")[0].strip('[]" ')[:40] or "General Retail"


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    df = pd.read_csv(AMAZON_CSV_URL)

    catalog: list[dict[str, object]] = []
    signals: list[dict[str, str]] = []

    for idx, row in df.iterrows():
        title = _clean_text(row.get("title"), 90)
        if not title:
            continue
        price_inr = _parse_price_inr(row.get("final_price") or row.get("initial_price"), row.get("currency"))
        category = _extract_category(row.get("root_bs_category") or row.get("categories"))
        brand = _clean_text(row.get("brand"), 30)
        desc = _clean_text(row.get("description") or row.get("features") or title, 180)
        rating_raw = row.get("rating")
        try:
            rating = round(float(re.findall(r"\d+(?:\.\d+)?", str(rating_raw))[0]), 1)
            rating = min(5.0, max(1.0, rating))
        except Exception:
            rating = 4.5

        tags = [t.lower().replace(" ", "-") for t in (category, brand) if t]
        sku = _clean_text(row.get("asin"), 20) or f"AMZ-{idx + 1:03d}"

        catalog.append(
            {
                "sku": sku,
                "name": title,
                "category": category,
                "price_inr": price_inr,
                "stock": 40 if bool(row.get("is_available", True)) else 0,
                "rating": rating,
                "tags": tags[:4] or ["ecommerce"],
                "highlights": desc or title,
            }
        )

        top_review = _clean_text(row.get("top_review"), 260)
        if len(top_review) >= 25:
            signals.append(
                {
                    "id": f"AMZ-REV-{len(signals) + 1:03d}",
                    "source": "review",
                    "category": category,
                    "price_bucket": _price_bucket(price_inr),
                    "text": top_review,
                }
            )

    # Supplement with real shoe/footwear reviews from Hugging Face
    hf_resp = requests.get(HF_SHOE_REVIEWS_URL, timeout=20)
    if hf_resp.ok:
        rows = hf_resp.json().get("rows", [])
        for item in rows[:70]:
            review_text = _clean_text(item.get("row", {}).get("text"), 260)
            if len(review_text) < 25:
                continue
            signals.append(
                {
                    "id": f"HF-SHOE-{len(signals) + 1:03d}",
                    "source": "review",
                    "category": "Footwear & Running",
                    "price_bucket": "2500_to_5000",
                    "text": review_text,
                }
            )

    cat_path = DATA_DIR / "public_amazon_catalog.json"
    cat_path.write_text(json.dumps(catalog[:80], indent=2), encoding="utf-8")

    sig_path = DATA_DIR / "public_amazon_signals.csv"
    with sig_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=["id", "source", "category", "price_bucket", "text"])
        writer.writeheader()
        writer.writerows(signals[:120])

    print(f"Saved {min(len(catalog), 80)} real catalog products -> {cat_path}")
    print(f"Saved {min(len(signals), 120)} real customer signals -> {sig_path}")


if __name__ == "__main__":
    main()
