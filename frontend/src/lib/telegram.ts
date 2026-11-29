// Send a persona's ad to a judge's own Telegram, with no database.
//
// Flow: the app shows a QR for t.me/<bot>?start=<nonce>. The judge taps Start, so Telegram
// queues "/start <nonce>" for the bot. The presenter's browser polls /api/telegram/deliver with
// the nonce and the ad; the server reads the bot's update queue (getUpdates), finds that chat
// and sends the ad once. Bots can only message people who pressed Start themselves.

const API = "https://api.telegram.org";
const NONCE_RE = /^[A-Za-z0-9_-]{16,64}$/;

export class TelegramError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export type TelegramAd = {
  personaId: number;
  personaName: string;
  headline: string;
  copy: string;
  productName?: string;
  price?: string;
  imageUrl?: string;
  productUrl?: string;
  /** What a shopper from this persona would ask the copilot. */
  query: string;
};

export function telegramConfigured(): boolean {
  return Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim());
}

async function call<T>(method: string, body?: Record<string, unknown>): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new TelegramError("Telegram is not configured.", 503);
  const res = await fetch(`${API}/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  const json = (await res.json().catch(() => null)) as { ok: boolean; result?: T; description?: string } | null;
  if (!json?.ok) throw new TelegramError(json?.description || `Telegram ${method} failed (${res.status}).`);
  return json.result as T;
}

let usernameCache: string | null = null;
export async function botUsername(): Promise<string> {
  if (usernameCache) return usernameCache;
  const me = await call<{ username: string }>("getMe");
  usernameCache = me.username;
  return usernameCache;
}

export function isValidNonce(nonce: unknown): nonce is string {
  return typeof nonce === "string" && NONCE_RE.test(nonce);
}

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
const httpsOrEmpty = (v: unknown) => {
  const s = clip(v, 600);
  try {
    return s && new URL(s).protocol === "https:" ? s : "";
  } catch {
    return "";
  }
};

/** Keep only safe, short fields from the browser's ad payload. */
export function sanitizeAd(raw: unknown): TelegramAd | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const ad: TelegramAd = {
    personaId: Number.isInteger(r.personaId) ? Math.max(0, Math.min(99, r.personaId as number)) : 0,
    personaName: clip(r.personaName, 60),
    headline: clip(r.headline, 120),
    copy: clip(r.copy, 400),
    productName: clip(r.productName, 100) || undefined,
    price: clip(r.price, 20) || undefined,
    imageUrl: httpsOrEmpty(r.imageUrl) || undefined,
    productUrl: httpsOrEmpty(r.productUrl) || undefined,
    query: clip(r.query, 160),
  };
  return ad.headline && ad.personaName ? ad : null;
}

/** Link that opens CartPulse on the judge's phone, straight into the copilot for this persona. */
export function shopUrl(origin: string, ad: TelegramAd): string {
  const params = new URLSearchParams({
    tab: "storefront",
    ad_persona: ad.personaName,
    ad_headline: ad.headline,
    ad_query: ad.query,
    utm_source: "telegram",
    utm_medium: "message",
    utm_campaign: `persona_${ad.personaId}`,
  });
  return `${origin}/?${params.toString()}`;
}

export function adText(ad: TelegramAd): string {
  return [
    `📣 ${ad.headline}`,
    "",
    ad.copy,
    ...(ad.productName ? ["", `🛍 ${ad.productName}${ad.price ? ` · ${ad.price}` : ""}`] : []),
    "",
    `Made for: ${ad.personaName}`,
    "— sent by the CartPulse AI demo because you tapped Start",
  ].join("\n");
}

type Update = { update_id: number; message?: { text?: string; chat: { id: number; type: string } } };

/** Chat that sent "/start <nonce>", if it is in the bot's recent update queue. */
export async function findStartChat(nonce: string): Promise<number | null> {
  // offset -100: read the latest 100 updates (Telegram drops older ones), so the queue never fills up.
  const updates = await call<Update[]>("getUpdates", { offset: -100, limit: 100, timeout: 0, allowed_updates: ["message"] });
  for (let i = updates.length - 1; i >= 0; i--) {
    const m = updates[i].message;
    if (m?.chat.type === "private" && m.text?.trim() === `/start ${nonce}`) return m.chat.id;
  }
  return null;
}

export async function sendAd(chatId: number, ad: TelegramAd, origin: string): Promise<void> {
  const text = adText(ad);
  const buttons = [[{ text: "🛒 Shop with the AI copilot", url: shopUrl(origin, ad) }]];
  if (ad.productUrl) buttons.push([{ text: "View product", url: ad.productUrl }]);
  const markup = { inline_keyboard: buttons };
  try {
    if (ad.imageUrl && text.length <= 1024) {
      await call("sendPhoto", { chat_id: chatId, photo: ad.imageUrl, caption: text, reply_markup: markup });
    } else {
      await call("sendMessage", { chat_id: chatId, text, reply_markup: markup, link_preview_options: { is_disabled: true } });
    }
  } catch {
    // Local URLs (http://localhost) are rejected as buttons, and some images can't be fetched:
    // fall back to a plain message with the link in the text.
    await call("sendMessage", { chat_id: chatId, text: `${text}\n\nShop: ${shopUrl(origin, ad)}` });
  }
}
