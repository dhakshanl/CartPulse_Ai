"""Precompute CartPulse AI persona discovery caches for local runs and Vercel Serverless."""

from pathlib import Path
import csv
import json
import shutil
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.pipeline import CartPulsePipeline


def main() -> None:
    pipeline = CartPulsePipeline()
    default_cache = pipeline.data_dir / "precomputed_personas.json"
    if default_cache.exists():
        default_payload = json.loads(default_cache.read_text(encoding="utf-8"))
    else:
        res = pipeline.discover_personas(use_gemini=True)
        default_payload = json.loads(res.model_dump_json())
        default_cache.write_text(json.dumps(default_payload, indent=2), encoding="utf-8")

    # Export static datasets and multi-domain snapshots for standalone Vercel deployment
    fe_data_dir = BACKEND_DIR.parent / "frontend" / "src" / "data"
    fe_data_dir.mkdir(parents=True, exist_ok=True)

    for fname in ("catalog.json", "signals.json", "public_amazon_catalog.json"):
        shutil.copy2(pipeline.data_dir / fname, fe_data_dir / fname)

    with (pipeline.data_dir / "public_amazon_signals.csv").open(encoding="utf-8") as f:
        amazon_signals = list(csv.DictReader(f))
    (fe_data_dir / "public_amazon_signals.json").write_text(
        json.dumps(amazon_signals, indent=2), encoding="utf-8"
    )

    snapshots: dict[str, dict] = {"d2c_curated|All|All": default_payload}
    for d in pipeline.get_domains():
        domain_name = d.domain
        if domain_name == "All":
            continue
        res = pipeline.discover_domain(domain=domain_name, sub_niche="All", use_gemini=False)
        snapshots[f"d2c_curated|{domain_name}|All"] = json.loads(res.model_dump_json())

    amazon_res = pipeline.load_preset("amazon_public", use_gemini=False)
    snapshots["amazon_public|All|All"] = json.loads(amazon_res.model_dump_json())

    snap_path = fe_data_dir / "precomputed_snapshots.json"
    snap_path.write_text(json.dumps(snapshots), encoding="utf-8")
    print(f"Saved {len(snapshots)} precomputed snapshots -> {snap_path}")


if __name__ == "__main__":
    main()
