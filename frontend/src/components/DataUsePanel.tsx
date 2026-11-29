"use client";

import React, { useEffect } from "react";
import { Ban, Database, Eye, ShieldCheck, X } from "lucide-react";

const SOURCE_ROWS: { id: string; name: string; what: string; terms: string }[] = [
  {
    id: "youtube",
    name: "YouTube Data API v3",
    what: "Public comments under top review videos for the product (India region).",
    terms: "YouTube API Services Terms",
  },
  {
    id: "reddit",
    name: "Reddit Data API (opt-in)",
    what: "Public posts in Indian shopping subreddits. Off unless REDDIT_ENABLED=true.",
    terms: "Reddit Data API Terms",
  },
  {
    id: "shopify",
    name: "Shopify catalog import",
    what: "Your own store's published products (name, price, stock, tags, photo, link).",
    terms: "Only after you confirm you own or manage the store",
  },
  {
    id: "telegram",
    name: "Telegram ad preview",
    what: "Sends one persona ad to a person who scans the QR and taps Start. Their chat is not stored.",
    terms: "Telegram bots can only message people who started them",
  },
  {
    id: "whatsapp",
    name: "WhatsApp ad preview",
    what: "A QR that opens WhatsApp with the ad typed in. You pick the chat and press send.",
    terms: "Nothing is sent by CartPulse; no WhatsApp account is used",
  },
];

function Section({ icon: Icon, title, children }: { icon: typeof Eye; title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex items-center gap-2 text-xs font-semibold text-fog-50">
        <Icon className="h-3.5 w-3.5 text-pulse-400" />
        {title}
      </div>
      <ul className="mt-2 space-y-1.5 pl-5 text-xs leading-relaxed text-fog-400 [&>li]:list-disc">{children}</ul>
    </div>
  );
}

export default function DataUsePanel({
  open,
  onClose,
  sources,
}: {
  open: boolean;
  onClose: () => void;
  sources: string[];
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="How we use data"
        className="panel max-h-[90vh] w-full max-w-2xl animate-fade-up overflow-y-auto bg-ink-850 p-6"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-good/15">
              <ShieldCheck className="h-4 w-4 text-good" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-fog-50">How we use data</h3>
              <p className="text-xs text-fog-500">
                CartPulse studies groups of shoppers, never individual people.
              </p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-fog-500 hover:bg-white/[0.06] hover:text-fog-50">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 overflow-hidden rounded-xl border border-white/[0.06]">
          <table className="w-full text-left text-xs">
            <thead className="bg-white/[0.03] text-fog-500">
              <tr>
                <th className="px-3 py-2 font-semibold">Source</th>
                <th className="px-3 py-2 font-semibold">What we read</th>
                <th className="px-3 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {SOURCE_ROWS.map((s) => {
                const onRequest = s.id === "shopify" || s.id === "telegram" || s.id === "whatsapp";
                const on = onRequest || sources.includes(s.id);
                return (
                  <tr key={s.id} className="align-top">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-fog-50">{s.name}</div>
                      <div className="mt-0.5 text-[11px] text-fog-600">{s.terms}</div>
                    </td>
                    <td className="px-3 py-2.5 text-fog-400">{s.what}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          on ? "bg-good/15 text-good" : "bg-white/[0.06] text-fog-500"
                        }`}
                      >
                        {onRequest ? "ON REQUEST" : on ? "ON" : "OFF"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {sources.length === 0 && (
          <p className="mt-2 text-[11px] text-warn">
            No live source is configured, so research runs in demo mode on simulated sample posts.
          </p>
        )}

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          <Section icon={Eye} title="What we keep from a post">
            <li>Only the text and the public link to the thread or video.</li>
            <li>Usernames, @handles, links, emails and phone numbers are removed before analysis.</li>
            <li>Posts are grouped into buyer personas; results show groups and short quotes.</li>
          </Section>
          <Section icon={Database} title="Where data lives">
            <li>Nothing is saved on our server: each research run is computed and returned.</li>
            <li>Your results and imported catalog stay in this browser until you disconnect.</li>
            <li>
              With a Gemini key set, post text is sent to Google&apos;s Gemini API to build embeddings and
              persona names.
            </li>
          </Section>
          <Section icon={Ban} title="What we never do">
            <li>No profiles of individual people and no tracking of who wrote a post.</li>
            <li>No ad targeting of specific users: ads target personas and regions.</li>
            <li>No selling or sharing of collected posts.</li>
          </Section>
          <Section icon={ShieldCheck} title="Limits">
            <li>Research is rate-limited to 6 runs per visitor every 10 minutes.</li>
            <li>Store import only reads public product data, and only for stores you manage.</li>
            <li>Imports block addresses that point to private or internal networks.</li>
          </Section>
        </div>
      </div>
    </div>
  );
}
