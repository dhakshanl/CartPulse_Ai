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

## Tech Stack — Currently Implemented

### Frontend &amp; Design System (`frontend/`)
| Layer | Technology | Usage in CartPulse AI |
|---|---|---|
| **Framework** | **Next.js `15.5.29`** (App Router) | Static UI shell + dynamic server-rendered `/api/[...slug]` routes |
| **Runtime &amp; Language** | **React `19`** + **TypeScript `5.8`** | Strictly typed client workspace, SSE stream reader, `localStorage` catalog/campaign state |
| **Styling &amp; Fonts** | **Tailwind CSS `v4`** (`@tailwindcss/postcss`), **`next/font/google`**, **`lucide-react` `0.475`** | `Pulse OS` dark tokens (`Inter`, `Space Grotesk`, `JetBrains Mono`) and vector iconography |
| **Core UX Modules** | Custom React Components | `CommandPalette`, `DemoTour` (`Start demo`), `DataUsePanel` (`How we use data`), `PipelineLoader`, `PersonaExplorer` (2D intent map + table), `SalesAreasPanel` (budget split), `MarketingHub` (Feed/IG Reel/WhatsApp previews), `ShopifyConnect`, `ResearchBar`, `ResearchSources`, `StorefrontCopilot` (SSE + Web Speech voice + ticket receipt) |
| **Unit Testing** | **`tsx` (`tsx --test`)** | Unit tests for multi-currency budget extraction (`budget.test.ts`) &amp; Shopify import security (`shopify.test.ts`) |

### Vercel Serverless API, Live Research &amp; Shopify Engine (`frontend/src/app/api/` &amp; `frontend/src/lib/`)
| Layer | Technology | Usage in CartPulse AI |
|---|---|---|
| **Hosting &amp; Router** | **Vercel** (`frontend/vercel.json`, Node.js runtime, `maxDuration: 30s`) + **`/api/[...slug]`** | Single-project Vercel deployment serving all APIs when `NEXT_PUBLIC_API_URL` is unset |
| **Serverless ML Engine** | **`serverPipeline.ts`**, **`precomputed_snapshots.json`**, **`budget.ts`** | Multi-domain UMAP+KMeans+GMM snapshots, cookie context (`cartpulse_ctx`), TF-IDF cosine visitor matching, multi-currency bundle budgeting &amp; SSE streaming |
| **Live Shopper Research** | **YouTube Data API v3** (`regionCode=IN`), **Reddit Data API (OAuth, opt-in)**, **TypeScript PCA + K-Means + Spherical GMM**, **`gemini-embedding-001` / TF-IDF**, **`gemini-3.5-flash-lite`** | Privacy-scrubbed real-shopper clustering (`clean.ts`, `embed.ts`, `cluster.ts`, `name.ts`, `rateLimit.ts`), capped at 6 runs / 10 min, with demo fallback |
| **Shopify Integration** | **Shopify `/products.json`**, **Storefront API** (`X-Shopify-Storefront-Access-Token`), **`mock.shop`** | Imports up to 250 real SKUs in store currency with SSRF public-HTTPS host &amp; redirect validation (`shopify.ts`) |

### Python ML &amp; Optional Local Backend (`backend/`)
| Layer | Technology | Usage in CartPulse AI |
|---|---|---|
| **Web API** | **FastAPI `>=0.115`**, **Uvicorn**, **Pydantic `>=2.10`**, **`python-multipart`** | Local Python REST + SSE server mirroring serverless routes |
| **ML &amp; Embeddings** | **`umap-learn`**, **`scikit-learn`** (`KMeans`, `GaussianMixture`, `TF-IDF`, `TruncatedSVD`), **`numpy>=2.0`**, **`pandas`**, **`scipy`** | 8D UMAP clustering + 2D UMAP projection, Silhouette search (`K = 3..8`), GMM soft membership &amp; multi-currency budgeting (`budget.py`) |
| **Generative AI &amp; Retrieval** | **`google-genai` `>=2.15`**, **`chromadb>=1.0`** *(optional in-memory)* | `gemini-embedding-001` + `gemini-3.5-flash-lite` structured naming &amp; grounded `products`/`reviews` retrieval with cosine fallback |
| **Testing &amp; Tooling** | **`pytest` `>=8.3`**, **`httpx`**, **`precompute_cache.py`** | Pipeline, budget, retrieval &amp; OpenAPI endpoint tests (`backend/tests/`) + snapshot exporter |

---

## Tech Stack — Planned / To Be Implemented (Roadmap)

The following capabilities are **not yet implemented** in the hackathon MVP and form the post-hackathon production roadmap:

| Area | Planned Tech Stack | Target Capability |
|---|---|---|
| **Authenticated Storefront Webhooks** | **Shopify OAuth App &amp; Webhooks**, **WooCommerce REST API**, **ONDC Seller Hooks** | Automatic inventory sync, live search-log ingestion, cart abandonment events &amp; real order attribution |
| **Direct Ad &amp; Messaging Push** | **Meta Marketing API**, **Google Ads API**, **WhatsApp Business Cloud API** (Gupshup / Interakt) | Push approved Persona Ad Kits, negative keywords, geo-radius targets &amp; WhatsApp recovery flows in 1 click |
| **Persistent Storage &amp; Distributed Cache** | **PostgreSQL** + **`pgvector` / Qdrant / Hosted Chroma**, **Redis** | Multi-tenant seller workspaces, durable campaign/ROAS attribution logs &amp; shared distributed rate limiting |
| **Incremental Online Clustering** | **HDBSCAN / River (online clustering)**, **Background Workers (Inngest / Trigger.dev / Celery)** | Continuous persona updates as new customer reviews arrive without full recomputation |
| **Live Voice &amp; Visual Commerce** | **Gemini Live API (WebRTC/WebSocket)**, **Multimodal Visual Search** | Low-latency bilingual voice shopping copilot (English/Hindi/regional) &amp; photo-to-bundle SKU matching |
| **Auth, Billing &amp; Observability** | **Clerk / Auth.js**, **Razorpay / Stripe Billing**, **OpenTelemetry / Langfuse**, **GitHub Actions CI** | Role-based team access, usage metering, LLM grounding/latency tracing &amp; automated CI test/deploy gates |

---

## Datasets (`data/` &amp; `frontend/src/data/`)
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
| `GET` | `/api/research/status` | Check whether live YouTube/Reddit research keys are configured |
| `POST` | `/api/research` | Build personas from live YouTube/Reddit shopper comments (or demo signals) |
| `POST` | `/api/shopify/import` | Import up to 250 published SKUs from Shopify `/products.json`, Storefront API, or `mock.shop` |

---

## Pages
| Path | What it is |
|---|---|
| `/` | **Beginner's guide**: a scroll-driven tour for new sellers. A camera flies across a 2D map of scenes (zig-zag, zooming out between them), with glass cards and zooming snapshots of the real app. Respects "reduce motion" (shows a calm stacked version). Code: [frontend/src/components/intro/](frontend/src/components/intro/) |
| `/app` | The 4-stage app: Personas → Places → Pitch → Purchase. `/app?demo=1` starts the guided demo. |

Old ad links of the form `/?tab=storefront&ad_persona=…` are forwarded to `/app`.

---

## Run Locally

### 1. Backend (FastAPI, optional)
The Vercel app does not need it: the Next.js API routes run the same features. Use it for local Python work. Tested on Python 3.13; Python 3.11+ should work.
```powershell
cd backend
python -m venv .venv; .venv\Scripts\activate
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
python -m pytest --rootdir=backend backend/tests -v
npm --prefix frontend test
npm --prefix frontend run build
```

---

## Deployment Notes (Vercel)
- **Single-Click Vercel Deployment**: Import this repository on Vercel, set **Root Directory** to `frontend`, and click **Deploy**. Built-in Next.js App Router API routes ([frontend/src/app/api/[...slug]/route.ts](frontend/src/app/api/%5B...slug%5D/route.ts)) serve precomputed UMAP + KMeans + GMM snapshots, soft membership scoring, top sales areas, and SSE copilot streaming directly on Vercel with zero external backend server setup.
- **Optional Gemini Live Copy on Vercel**: Add `GEMINI_API_KEY` (and optional `GEMINI_CHAT_MODEL=gemini-3.5-flash-lite`) in Vercel Project Environment Variables. Leave `NEXT_PUBLIC_API_URL` unset so all browser requests use same-origin `/api/*` serverless endpoints.

---

## Live Product Research (YouTube, optional Reddit)
Type a product in **Research real shoppers** and CartPulse builds personas from real public posts:

```text
Product name
   ├──► YouTube Data API v3: comments on top review videos (regionCode=IN)   [default]
   ├──► Reddit Data API (app-only OAuth): Indian shopping subreddits         [opt-in: switch in UI, or REDDIT_ENABLED=true]
   ▼
Privacy scrub: usernames, @handles, links, emails, phone numbers removed; spam/short/non-Latin posts dropped
   ▼
Embeddings: gemini-embedding-001 (TF-IDF fallback without GEMINI_API_KEY)
   ▼
PCA → 16D cluster space → K-Means (K=3..8, best silhouette, min group 5%) → spherical GMM (EM) soft membership
   ▼
Gemini names each persona + ad kit from its own posts (template fallback)
```

Code: [frontend/src/lib/research/](frontend/src/lib/research/) · endpoint `POST /api/research` (`GET /api/research/status` reports live/demo).

**Setup on Vercel** (Project → Settings → Environment Variables), all server-side only, never `NEXT_PUBLIC_`:
| Variable | Where to get it |
|---|---|
| `YOUTUBE_API_KEY` | Google Cloud Console → enable *YouTube Data API v3* → Credentials → API key |
| `REDDIT_ENABLED=true` + `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET` (optional) | https://www.reddit.com/prefs/apps → create app (type *script*) |
| `GEMINI_API_KEY` (recommended) | Google AI Studio: better embeddings and persona names |

YouTube alone is enough for live mode. Reddit is **off by default** because its free Data API tier is for non-commercial use and app approval can be slow; `REDDIT_ENABLED=true` turns it on by default, only if your use is allowed under Reddit's terms. Without any of them the feature runs in **demo mode** on the bundled simulated signals and says so in the UI.

**Switching sources at runtime:** the research bar has a switch per source (YouTube, Reddit), so a run can use either, both or neither without redeploying. A source runs when it is switched on and has keys: the server's env vars, or keys the seller pastes under **Keys**. Seller keys stay in that browser's `localStorage`, are sent only with `POST /api/research` (`sources`, `keys` fields), and are never stored on the server. `GET /api/research/status` lists each source with `serverKey` and `defaultOn`.

**Limits and data use**
- YouTube quota: a search costs 100 units and each comment page 1 unit; the default 10,000 units/day allows ~90 research runs per day.
- Research is rate-limited to 6 runs per visitor per 10 minutes (best effort on serverless). Set quota/budget alerts on all keys.
- Only post text plus the public thread/video link is used; no author data is stored. Results are not persisted.
- Follow Reddit's Data API terms and YouTube's API Services terms; commercial use may need separate agreements.

---

## Send an Ad to Your Phone (Telegram or WhatsApp)
**WhatsApp (no setup):** the **WhatsApp** tab shows a QR for a `wa.me` link with the ad and shop link already typed. Scanning it opens WhatsApp; pick *Message yourself* (or any chat) and press send. Nothing is sent automatically and no WhatsApp Business account is needed. Code: [frontend/src/lib/adLink.ts](frontend/src/lib/adLink.ts).

**Telegram (real delivery):** on the **Pitch** page, **Send to my phone** shows a QR code. Scan it, tap **Start** in Telegram, and the CartPulse bot sends that persona's ad (headline, copy, product photo and price) within seconds. Its **Shop with the AI copilot** button opens the store on the phone with that persona's ad-click context, so the copilot is already answering.

**Setup:** in Telegram, message **@BotFather** → `/newbot` → copy the token → add `TELEGRAM_BOT_TOKEN` in Vercel → redeploy. Without the token, only the WhatsApp tab is shown.

**How it works without a database:** the QR opens `t.me/<bot>?start=<random code>`. While the dialog is open, the page polls `POST /api/telegram/deliver`; the server reads the bot's recent updates (`getUpdates`), finds the chat that sent `/start <code>`, and sends the ad once. Code: [frontend/src/lib/telegram.ts](frontend/src/lib/telegram.ts).

**Privacy:** bots can only message people who tapped Start themselves; chats and numbers are not stored. Don't set a webhook on this bot, since `getUpdates` only works without one.

---

## Connect a Shopify Store
**Your store → Connect Shopify** in the sidebar imports a seller's published products (name, price, stock, tags, photo, product link). The imported catalog replaces the sample products in the storefront, copilot bundles, visitor matching, research persona picks and demand gaps. Nothing is written to the store.

| Source | When it's used | Setup |
|---|---|---|
| Public storefront feed `https://<store>/products.json` | Default | None |
| Storefront API (`X-Shopify-Storefront-Access-Token`) | Store blocks automated access | Shopify admin → Sales channels → *Headless* → public Storefront token (read-only, not stored) |
| **mock.shop** (Shopify's official demo store) | "Try Shopify's demo store" | None: always works for demos |

- Code: [frontend/src/lib/shopify.ts](frontend/src/lib/shopify.ts) · endpoint `POST /api/shopify/import`.
- The seller must confirm they own or manage the store before a real import; up to 250 products.
- The server only fetches public `https` hosts: every request and redirect is checked so it can't reach private or internal networks.
- The imported catalog is kept in the seller's browser (`localStorage`) and sent with copilot and research requests; it's validated and size-capped on the server and never stored there.
- Prices are shown in the store's currency. The public feed doesn't include currency, so those prices are shown as ₹; the Storefront API and mock.shop report the real currency.
- Sample personas describe the sample shoppers, so with a store connected the copilot only uses personas from **Research real shoppers** run on that store's products.
