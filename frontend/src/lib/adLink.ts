// Links and short messages for sharing a persona's ad outside the app (Telegram, WhatsApp).
// Pure functions: safe to use in the browser and on the server.

export type SharedAd = {
  personaId: number;
  personaName: string;
  headline: string;
  productName?: string;
  price?: string;
  /** What a shopper from this persona would ask the copilot. */
  query: string;
};

/** Shorten at a word boundary so the shopper's question doesn't end mid-word. */
function clipWords(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut;
}

/** Opens CartPulse straight into the copilot for this persona (read by the home page). */
export function adShopUrl(origin: string, ad: SharedAd, source: string, maxQuery = 160): string {
  const params = new URLSearchParams({
    tab: "storefront",
    ad_persona: ad.personaName,
    ad_headline: ad.headline,
    ad_query: clipWords(ad.query, maxQuery),
    utm_source: source,
    utm_medium: "message",
    utm_campaign: `persona_${ad.personaId}`,
  });
  return `${origin}/?${params.toString()}`;
}

/**
 * Short WhatsApp message with the shop link. Kept small so the wa.me QR code stays easy to
 * scan: the whole message travels inside the QR.
 */
export function whatsappText(ad: SharedAd, origin: string): string {
  const product = ad.productName ? `\n🛍 ${ad.productName}${ad.price ? ` · ${ad.price}` : ""}` : "";
  const url = adShopUrl(origin, { ...ad, headline: ad.headline.slice(0, 60) }, "whatsapp", 60);
  return `📣 *${ad.headline}*${product}\n\nShop with the AI copilot: ${url}\n\n(CartPulse AI demo ad for “${ad.personaName}”)`;
}

/** wa.me link with the message pre-typed; WhatsApp asks which chat to send it to. */
export function whatsappLink(ad: SharedAd, origin: string): string {
  return `https://wa.me/?text=${encodeURIComponent(whatsappText(ad, origin))}`;
}
