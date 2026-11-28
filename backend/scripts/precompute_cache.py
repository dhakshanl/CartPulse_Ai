"""Precompute default CartPulse AI persona discovery cache for instant Render/local cold starts."""

from pathlib import Path
import sys

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.pipeline import CartPulsePipeline


def main() -> None:
    pipeline = CartPulsePipeline()
    res = pipeline.discover_personas(use_gemini=True)
    out_path = pipeline.data_dir / "precomputed_personas.json"
    out_path.write_text(res.model_dump_json(indent=2), encoding="utf-8")
    print(
        f"Saved precomputed cache ({res.embedding_backend} / {res.naming_backend}, "
        f"best_k={res.best_k}) -> {out_path}"
    )


if __name__ == "__main__":
    main()
