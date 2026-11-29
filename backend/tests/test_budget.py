from app.budget import build_budgeted_bundle, parse_budget_from_text, resolve_budget
from app.schemas import Product


def _p(sku: str, price: int, stock: int = 10) -> Product:
    return Product(
        sku=sku, name=sku, category="c", price_inr=price, stock=stock, rating=4.5, tags=[], highlights="h"
    )


def test_parse_budget_from_text() -> None:
    assert parse_budget_from_text("Haldi kurta set with cotton lining under 2000 delivered before Friday") == 2000
    assert parse_budget_from_text("earrings below ₹1,500 please") == 1500
    assert parse_budget_from_text("gift with budget 3k") == 3000
    assert parse_budget_from_text("max 2.5k") == 2500
    assert parse_budget_from_text("is it rs 999?") == 999
    assert parse_budget_from_text("spf 50 for oily skin") is None
    assert parse_budget_from_text("vegan probiotic 30 billion cfu") is None


def test_resolve_budget_prefers_field() -> None:
    assert resolve_budget(3000, "under 2000") == (3000, "field")
    assert resolve_budget(None, "under 2000") == (2000, "query")
    assert resolve_budget(None, "no limit here") == (None, None)


def test_bundle_never_exceeds_budget() -> None:
    ranked = [(_p("A", 1799), 0.5), (_p("B", 1599), 0.4), (_p("C", 1299), 0.3), (_p("Z", 100), 0.0)]
    built = build_budgeted_bundle(ranked, 2000)
    assert [p.sku for p in built.bundle] == ["A"] and built.total == 1799
    assert [p.sku for p in build_budgeted_bundle(ranked, None).bundle] == ["A", "B", "C"]


def test_nothing_fits_returns_closest_option() -> None:
    ranked = [(_p("A", 1799), 0.5), (_p("C", 1299), 0.3)]
    built = build_budgeted_bundle(ranked, 1000)
    assert built.bundle == [] and built.closest_over_budget is not None
    assert built.closest_over_budget.sku == "C"


def test_closest_option_ignores_weak_matches() -> None:
    ranked = [(_p("ANARKALI", 2699), 0.6), (_p("SUNSCREEN", 599), 0.1)]
    built = build_budgeted_bundle(ranked, 500)
    assert built.closest_over_budget is not None and built.closest_over_budget.sku == "ANARKALI"
