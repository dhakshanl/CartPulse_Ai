import { NextRequest, NextResponse } from "next/server";
import {
  CartPulseContext,
  DEFAULT_CONTEXT,
  classifyVisitor,
  copilotRecommend,
  copilotRecommendStream,
  getCatalog,
  getDomains,
  getPersonas,
  parseUploadedSignals,
  sanitizeCatalog,
  sanitizeResearchSnapshot,
} from "@/lib/serverPipeline";
import { ShopifyImportError, importShopifyCatalog } from "@/lib/shopify";
import { ResearchError, liveResearchAvailable, liveSources, runResearch } from "@/lib/research/pipeline";
import { checkRateLimit, clientKey } from "@/lib/research/rateLimit";
import { sanitizeSellerKeys, sanitizeSources, sourceStatuses } from "@/lib/research/sources";
import {
  TelegramError,
  botUsername,
  findStartChat,
  isValidNonce,
  sanitizeAd,
  sendAd,
  telegramConfigured,
} from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CTX_COOKIE = "cartpulse_ctx";

function readContext(req: NextRequest): CartPulseContext {
  const raw = req.cookies.get(CTX_COOKIE)?.value;
  if (!raw) return DEFAULT_CONTEXT;
  try {
    const parsed = JSON.parse(raw) as Partial<CartPulseContext>;
    return {
      preset: parsed.preset === "amazon_public" ? "amazon_public" : "d2c_curated",
      domain: typeof parsed.domain === "string" && parsed.domain ? parsed.domain : "All",
      subNiche:
        typeof parsed.subNiche === "string" && parsed.subNiche ? parsed.subNiche : "All",
      customPrompt: typeof parsed.customPrompt === "string" ? parsed.customPrompt : undefined,
    };
  } catch {
    return DEFAULT_CONTEXT;
  }
}

function jsonWithContext(data: unknown, ctx?: CartPulseContext, status = 200): NextResponse {
  const res = NextResponse.json(data, { status });
  if (ctx) {
    res.cookies.set(CTX_COOKIE, JSON.stringify(ctx), {
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 60 * 4,
    });
  }
  return res;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  const { slug } = await context.params;
  const path = slug.join("/");
  const ctx = readContext(req);

  if (path === "health") {
    return NextResponse.json({
      status: "ok",
      mode: "vercel-nextjs-serverless",
      active_domain: ctx.domain,
      active_preset: ctx.preset,
      cache_warmed: true,
    });
  }

  if (path === "research/status") {
    return NextResponse.json({
      live: liveResearchAvailable(),
      sources: liveSources(),
      available: sourceStatuses(),
    });
  }

  if (path === "telegram/status") {
    if (!telegramConfigured()) return NextResponse.json({ enabled: false, username: null });
    try {
      return NextResponse.json({ enabled: true, username: await botUsername() });
    } catch {
      return NextResponse.json({ enabled: false, username: null, detail: "Telegram bot token was rejected." });
    }
  }

  if (path === "catalog") {
    return NextResponse.json(getCatalog(ctx));
  }

  if (path === "domains") {
    return NextResponse.json(getDomains());
  }

  if (path === "personas") {
    return NextResponse.json(getPersonas(ctx));
  }

  return NextResponse.json({ detail: `Not found: /api/${path}` }, { status: 404 });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slug: string[] }> }
) {
  const { slug } = await context.params;
  const path = slug.join("/");
  const ctx = readContext(req);

  if (path === "personas/discover") {
    return jsonWithContext(getPersonas(ctx), ctx);
  }

  if (path === "personas/discover-domain") {
    const body = (await req.json().catch(() => ({}))) as {
      domain?: string;
      sub_niche?: string;
      custom_domain_prompt?: string;
    };
    const nextCtx: CartPulseContext = {
      preset: "d2c_curated",
      domain: body.domain || "All",
      subNiche: body.sub_niche || "All",
      customPrompt: body.custom_domain_prompt || "",
    };
    return jsonWithContext(getPersonas(nextCtx), nextCtx);
  }

  if (path === "personas/load-preset") {
    const presetParam = req.nextUrl.searchParams.get("preset");
    const nextCtx: CartPulseContext = {
      preset: presetParam === "amazon_public" ? "amazon_public" : "d2c_curated",
      domain: "All",
      subNiche: "All",
    };
    return jsonWithContext(getPersonas(nextCtx), nextCtx);
  }

  if (path === "personas/upload") {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ detail: "Missing upload file." }, { status: 400 });
    }
    const text = await file.text();
    try {
      const result = parseUploadedSignals(file.name, text);
      return jsonWithContext(result, DEFAULT_CONTEXT);
    } catch (err) {
      return NextResponse.json(
        { detail: err instanceof Error ? err.message : "Failed to parse uploaded dataset." },
        { status: 400 }
      );
    }
  }

  if (path === "shopify/import") {
    const limit = checkRateLimit(`shopify:${clientKey(req.headers)}`);
    if (!limit.ok) {
      return NextResponse.json(
        { detail: `Too many imports. Try again in ${Math.ceil(limit.retryAfterSec / 60)} min.` },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }
    const body = (await req.json().catch(() => ({}))) as {
      store?: string;
      token?: string;
      demo?: boolean;
      owner_confirmed?: boolean;
    };
    if (!body.demo && body.owner_confirmed !== true) {
      return NextResponse.json(
        { detail: "Confirm that you own or manage this store before importing its catalog." },
        { status: 400 }
      );
    }
    try {
      return NextResponse.json(
        await importShopifyCatalog({ store: body.store, token: body.token, demo: body.demo === true })
      );
    } catch (err) {
      const status = err instanceof ShopifyImportError ? err.status : 502;
      return NextResponse.json(
        { detail: err instanceof Error ? err.message : "Import failed." },
        { status }
      );
    }
  }

  // Polled by the Pitch page while the QR is open: sends the ad once the judge taps Start.
  if (path === "telegram/deliver") {
    const limit = checkRateLimit(`telegram:${clientKey(req.headers)}`, 150);
    if (!limit.ok) {
      return NextResponse.json({ detail: "Too many requests. Try again in a few minutes." }, { status: 429 });
    }
    const body = (await req.json().catch(() => ({}))) as { nonce?: unknown; ad?: unknown };
    const ad = sanitizeAd(body.ad);
    if (!isValidNonce(body.nonce) || !ad) {
      return NextResponse.json({ detail: "Invalid request." }, { status: 400 });
    }
    try {
      const chatId = await findStartChat(body.nonce);
      if (chatId === null) return NextResponse.json({ sent: false });
      await sendAd(chatId, ad, req.nextUrl.origin);
      return NextResponse.json({ sent: true });
    } catch (err) {
      const status = err instanceof TelegramError ? err.status : 502;
      return NextResponse.json({ detail: err instanceof Error ? err.message : "Telegram failed." }, { status });
    }
  }

  if (path === "research") {
    const limit = checkRateLimit(clientKey(req.headers));
    if (!limit.ok) {
      return NextResponse.json(
        { detail: `Too many research runs. Try again in ${Math.ceil(limit.retryAfterSec / 60)} min.` },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } }
      );
    }
    const body = (await req.json().catch(() => ({}))) as {
      query?: string;
      catalog?: unknown;
      sources?: unknown;
      keys?: unknown;
    };
    try {
      return NextResponse.json(
        await runResearch(body.query ?? "", sanitizeCatalog(body.catalog), {
          sources: sanitizeSources(body.sources),
          keys: sanitizeSellerKeys(body.keys),
        })
      );
    } catch (err) {
      const status = err instanceof ResearchError ? err.status : 500;
      return NextResponse.json(
        { detail: err instanceof Error ? err.message : "Research failed." },
        { status }
      );
    }
  }

  if (path === "personas/classify-visitor") {
    const body = (await req.json()) as {
      query?: string;
      budget_max_inr?: number | null;
      research?: unknown;
      catalog?: unknown;
    };
    if (!body.query?.trim()) {
      return NextResponse.json({ detail: "Query is required." }, { status: 400 });
    }
    return NextResponse.json(
      classifyVisitor(
        ctx,
        body.query.trim(),
        body.budget_max_inr ?? null,
        sanitizeResearchSnapshot(body.research),
        sanitizeCatalog(body.catalog)
      )
    );
  }

  if (path === "copilot/recommend") {
    const body = (await req.json()) as {
      query?: string;
      budget_max_inr?: number | null;
      utm_persona_id?: number | null;
      use_gemini?: boolean;
      research?: unknown;
      catalog?: unknown;
    };
    if (!body.query?.trim()) {
      return NextResponse.json({ detail: "Query is required." }, { status: 400 });
    }
    const result = await copilotRecommend(
      ctx,
      body.query.trim(),
      body.budget_max_inr ?? null,
      body.utm_persona_id ?? null,
      body.use_gemini ?? true,
      sanitizeResearchSnapshot(body.research),
      sanitizeCatalog(body.catalog)
    );
    return NextResponse.json(result);
  }

  if (path === "copilot/recommend/stream") {
    const body = (await req.json()) as {
      query?: string;
      budget_max_inr?: number | null;
      utm_persona_id?: number | null;
      use_gemini?: boolean;
      research?: unknown;
      catalog?: unknown;
    };
    if (!body.query?.trim()) {
      return NextResponse.json({ detail: "Query is required." }, { status: 400 });
    }
    const stream = copilotRecommendStream(
      ctx,
      body.query.trim(),
      body.budget_max_inr ?? null,
      body.utm_persona_id ?? null,
      body.use_gemini ?? true,
      sanitizeResearchSnapshot(body.research),
      sanitizeCatalog(body.catalog)
    );
    return new NextResponse(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  }

  return NextResponse.json({ detail: `Not found: /api/${path}` }, { status: 404 });
}
