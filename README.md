# CartPulse AI

**Seller Domain &rarr; Target Customers (UMAP + K-Means + GMM) &rarr; Top Sales Areas &amp; Ad-to-Cart Copilot**  
*Code to Cart: AI x E-Commerce Hackathon (`KartAI x CodeXcelerate`) — Team Knights*

> **Simulation &amp; Transparency Notice:** Shopper search logs, Instagram/WhatsApp DM inquiries, simulated ad clicks, regional opportunity baselines, and Demo Checkout orders in this prototype are simulated for hackathon demonstration. The `Amazon Data (120 Reviews)` preset uses 120 real public customer reviews (`luminati-io/eCommerce-dataset-samples` &amp; Hugging Face `juliensimon/amazon-shoe-reviews`) as a generalization check.

---

## Team Knights
- **Surya Prakash B** — AI &amp; Backend Architect (`gemini-embedding-001`, UMAP, K-Means Silhouette, GMM, Gemini Naming, FastAPI)
- **Dhakshan** — Full-Stack, Frontend UX &amp; Analytics Engineer (Next.js 15, 2D UMAP Persona Explorer, Top Sales Areas, Storefront Copilot)

---

## System Architecture

```text
Seller Selects Domain / Sub-Niche (Healthcare, Education, Skincare, Ethnic Wear, Jewelry, or Custom)
        │
        ▼
[1] Text Embeddings (gemini-embedding-001, 768D + process cache / local TF-IDF+SVD fallback)
        │
        ├──► [2a] UMAP (8D clustering space, cosine metric)
        │           │
        │           ├──► K-Means (K = 3..8, auto-selects best silhouette_score)
        │           └──► Gaussian Mixture Model (soft visitor membership, e.g. "70% A, 30% B")
        │
        ├──► [2b] UMAP (2D scatter projection for Persona Explorer)
        │
        ▼
[3] Single-Batch Gemini Naming (gemini-3.5-flash-lite structured JSON)
        │   └─► Persona Name, Pain Points, Meta/Google Keywords, Negative Exclusions,
        │       Instagram Reel Hook, WhatsApp Cart/DM Recovery Message
        │
        ├──► [4] Top Sales Areas Engine (backend/app/geo.py)
        │           └─► Ranks Indian regions (0-100 score), 100% ad budget split, geo exclusions
        │
        └──► [5] Grounded Ad-to-Cart Storefront Copilot
                    ├──► In-memory ChromaDB (products + reviews collections)
                    │       └─► Query embedding → cosine search → top-k in-stock SKUs (budget-filtered)
                    │            + supporting review snippets for "Why this match"
                    └──► Gemini composes message using ONLY retrieved catalog facts & review snippets
                        (prices/SKUs/stock always from catalog, never hallucinated)
```

---

## Datasets (`data/`)
- [catalog.json](data/catalog.json) — **30 curated Indian D2C SKUs** across **Skincare**, **Healthcare**, **Education**, **Ethnic Wear**, and **Jewelry &amp; Gifting** (3 sub-niches per domain).
- [signals.json](data/signals.json) — **90 region-tagged shopper signals** (`instagram_dm`, `whatsapp_inquiry`, `search_query`, `review`, `cart_exit`).
- [precomputed_personas.json](data/precomputed_personas.json) — Precomputed startup cache for instant `&lt;50ms` initial load on free hosting.
- [public_amazon_catalog.json](data/public_amazon_catalog.json) &amp; [public_amazon_signals.csv](data/public_amazon_signals.csv) — **80 real retail SKUs &amp; 120 real customer reviews** for generalization testing.

---

## API Endpoints (`backend/app/main.py`)
| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/health` | Health check + active domain, preset &amp; cache status |
| `GET` | `/api/catalog` | Active domain/preset catalog SKUs |
| `GET` | `/api/domains` | List available domains, sub-niches &amp; signal counts |
| `GET` | `/api/personas` | Serve cached or freshly discovered personas &amp; areas |
| `POST` | `/api/personas/discover-domain` | Run pipeline for a selected domain, sub-niche, or custom niche |
| `POST` | `/api/personas/load-preset` | Switch between `d2c_curated` and `amazon_public` (`120` reviews) |
| `POST` | `/api/personas/upload` | Upload custom `.csv` or `.json` shopper signals |
| `POST` | `/api/personas/classify-visitor` | Project live visitor query into 2D UMAP + GMM soft probabilities |
| `POST` | `/api/copilot/recommend` | Recommend grounded in-stock bundle + optional UTM persona context |
| `POST` | `/api/copilot/recommend/stream` | SSE streaming version (token-by-token) with evidence in initial event |

---

## Run Locally

### 1. Backend (FastAPI)
```powershell
cd backend
copy .env.example .env   # add GEMINI_API_KEY
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend (Next.js 15)
```powershell
cd frontend
copy .env.example .env.local   # NEXT_PUBLIC_API_URL=http://127.0.0.1:8000
npm install
npm run dev
```
Open `http://localhost:3000`.

### 3. Tests &amp; Production Build
```powershell
python -m pytest --rootdir=backend backend/tests/test_pipeline.py -v
npm --prefix frontend run build
```

---

## Deployment Notes (Vercel)
- **Single-Click Vercel Deployment**: Import this repository on Vercel, set **Root Directory** to `frontend`, and click **Deploy**. Built-in Next.js App Router API routes ([frontend/src/app/api/[...slug]/route.ts](frontend/src/app/api/%5B...slug%5D/route.ts)) serve precomputed UMAP + KMeans + GMM snapshots, soft membership scoring, top sales areas, and SSE copilot streaming directly on Vercel with zero external backend server setup.
- **Optional Gemini Live Copy on Vercel**: Add `GEMINI_API_KEY` (and optional `GEMINI_CHAT_MODEL=gemini-3.5-flash-lite`) in Vercel Project Environment Variables. Leave `NEXT_PUBLIC_API_URL` unset so all browser requests use same-origin `/api/*` serverless endpoints.
