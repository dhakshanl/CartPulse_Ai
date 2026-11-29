"""Budget handling for the storefront copilot (mirrors frontend/src/lib/budget.ts)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal, Optional, Sequence, Tuple

from .schemas import Product

BudgetSource = Literal["field", "query"]

_AMOUNT = r"(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|thousand)?"
_PATTERNS = [
    re.compile(
        r"(?:under|below|less than|within|upto|up to|max(?:imum)?|budget(?: of| is)?|not more than)\s*" + _AMOUNT,
        re.IGNORECASE,
    ),
    re.compile(r"(?:₹|rs\.?|inr)\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|thousand)?", re.IGNORECASE),
]


def parse_budget_from_text(text: str) -> Optional[int]:
    """Read a spending limit from the shopper's words: "under 2000", "below ₹1,500", "budget 3k"."""
    for pattern in _PATTERNS:
        match = pattern.search(text)
        if not match:
            continue
        value = float(match.group(1).replace(",", ""))
        if match.group(2):
            value *= 1000
        if 50 <= value <= 1_000_000:
            return int(round(value))
    return None


def resolve_budget(explicit: Optional[int], query: str) -> Tuple[Optional[int], Optional[BudgetSource]]:
    if explicit and explicit > 0:
        return explicit, "field"
    parsed = parse_budget_from_text(query)
    return (parsed, "query") if parsed else (None, None)


@dataclass
class BudgetedBundle:
    bundle: list[Product]
    total: int
    closest_over_budget: Optional[Product]


def build_budgeted_bundle(
    ranked: Sequence[Tuple[Product, float]],
    budget: Optional[int],
    max_items: int = 3,
) -> BudgetedBundle:
    """Greedy bundle in relevance order that never exceeds the budget, even for the first item."""
    relevant = [(p, s) for p, s in ranked if s > 0 and p.stock > 0]
    bundle: list[Product] = []
    total = 0
    for product, _ in relevant:
        if len(bundle) >= max_items:
            break
        if budget is not None and total + product.price_inr > budget:
            continue
        bundle.append(product)
        total += product.price_inr
    closest = None
    if not bundle and budget is not None and relevant:
        # Cheapest of the strongly relevant items (>= half the top score), not anything loosely related.
        top_score = max(s for _, s in relevant)
        strong = [p for p, s in relevant if s >= top_score * 0.5]
        closest = min(strong, key=lambda p: p.price_inr)
    return BudgetedBundle(bundle=bundle, total=total, closest_over_budget=closest)


def nothing_fits_message(budget: int, closest: Product) -> str:
    return (
        f"Nothing in stock matches this within ₹{budget:,}. "
        f"The closest option is {closest.name} at ₹{closest.price_inr:,}. "
        "Raise the budget a little, or we'll flag this on the Demand-Gap Radar."
    )
