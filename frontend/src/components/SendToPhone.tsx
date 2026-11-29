"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { CheckCircle2, ExternalLink, Loader2, MessageCircle, Send, Smartphone, X } from "lucide-react";
import { api, TelegramAdPayload } from "@/lib/api";
import { whatsappLink } from "@/lib/adLink";

const POLL_MS = 2500;
const EXPIRE_MS = 3 * 60 * 1000;

type Channel = "telegram" | "whatsapp";

function makeNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** QR as an SVG data URL: vector, so it stays sharp (and scannable) at any display size. */
function useQr(text: string): string | null {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toString(text, {
      type: "svg",
      margin: 1,
      errorCorrectionLevel: "L",
      color: { dark: "#0b0c10", light: "#ffffff" },
    })
      .then((svg) => setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`))
      .catch(() => setQr(null));
  }, [text]);
  return qr;
}

function QrBox({ qr, alt, overlay }: { qr: string | null; alt: string; overlay?: React.ReactNode }) {
  return (
    <div className="mt-5 flex justify-center">
      <div className="relative rounded-2xl bg-white p-3">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={alt} className="h-60 w-60" />
        ) : (
          <div className="skeleton h-60 w-60" />
        )}
        {overlay && (
          <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-white/90">{overlay}</div>
        )}
      </div>
    </div>
  );
}

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="mt-5 space-y-1.5 text-sm text-fog-400">
      {items.map((item, i) => (
        <li key={i}>
          <span className="font-mono text-pulse-400">{i + 1}</span> {item}
        </li>
      ))}
    </ol>
  );
}

function OpenHere({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-fog-400 hover:text-fog-50">
      Open on this device <ExternalLink className="h-3 w-3" />
    </a>
  );
}

/** QR → judge taps Start in Telegram → our bot sends the persona's ad to their phone. */
function TelegramPanel({ ad, botUsername }: { ad: TelegramAdPayload; botUsername: string }) {
  const [nonce, setNonce] = useState(makeNonce);
  const [status, setStatus] = useState<"waiting" | "sent" | "expired" | "error">("waiting");
  const [error, setError] = useState<string | null>(null);
  const link = `https://t.me/${botUsername}?start=${nonce}`;
  const qr = useQr(link);

  // Ask the server every few seconds whether the judge has tapped Start yet.
  useEffect(() => {
    if (status !== "waiting") return;
    let stopped = false;
    const started = Date.now();
    (async () => {
      while (!stopped) {
        if (Date.now() - started > EXPIRE_MS) {
          setStatus("expired");
          return;
        }
        try {
          if (await api.telegramDeliver(nonce, ad)) {
            if (!stopped) setStatus("sent");
            return;
          }
        } catch {
          if (!stopped) {
            setError("Couldn't reach Telegram. Check the bot token in Vercel and try again.");
            setStatus("error");
          }
          return;
        }
        await new Promise((r) => setTimeout(r, POLL_MS));
      }
    })();
    return () => {
      stopped = true;
    };
  }, [nonce, status, ad]);

  function restart() {
    setError(null);
    setNonce(makeNonce());
    setStatus("waiting");
  }

  if (status === "sent") {
    return (
      <div className="mt-6 flex flex-col items-center text-center">
        <CheckCircle2 className="h-12 w-12 text-good" />
        <p className="mt-3 font-display text-lg font-semibold text-fog-50">Check your Telegram</p>
        <p className="mt-1 text-sm text-fog-400">
          Tap <span className="text-fog-50">Shop with the AI copilot</span> in the message to land in the store as this
          shopper.
        </p>
        <button onClick={restart} className="btn-ghost mt-5 text-xs">
          Send to another phone
        </button>
      </div>
    );
  }

  return (
    <>
      <QrBox
        qr={qr}
        alt="QR code that opens the CartPulse bot in Telegram"
        overlay={
          status !== "waiting" ? (
            <button onClick={restart} className="btn-primary text-xs">
              New code
            </button>
          ) : undefined
        }
      />
      <Steps
        items={[
          "Scan with your phone camera",
          <>
            Tap <span className="text-fog-50">Start</span> in Telegram
          </>,
          "The ad arrives in a few seconds",
        ]}
      />
      <div className="mt-4 flex items-center justify-between gap-3 text-xs">
        <span className="inline-flex items-center gap-1.5 text-fog-500">
          {status === "waiting" && (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Waiting for Start…
            </>
          )}
          {status === "expired" && "Code expired after 3 minutes."}
          {status === "error" && <span className="text-bad">{error}</span>}
        </span>
        <OpenHere href={link} />
      </div>
      <p className="mt-5 border-t border-white/[0.05] pt-3 text-[11px] leading-relaxed text-fog-600">
        The bot only messages people who tap Start themselves. We don&apos;t store your number or chat.
      </p>
    </>
  );
}

/** QR → WhatsApp opens on the judge's phone with the ad already typed; they choose where to send it. */
function WhatsAppPanel({ ad }: { ad: TelegramAdPayload }) {
  const link = whatsappLink(ad, window.location.origin);
  const qr = useQr(link);
  return (
    <>
      <QrBox qr={qr} alt="QR code that opens WhatsApp with this ad typed in" />
      <Steps
        items={[
          "Scan with your phone camera",
          <>
            WhatsApp opens with the ad typed in. Pick <span className="text-fog-50">Message yourself</span> (or any chat)
          </>,
          <>
            Send it, then tap the link to shop as this persona
          </>,
        ]}
      />
      <div className="mt-4 flex items-center justify-end text-xs">
        <OpenHere href={link} />
      </div>
      <p className="mt-5 border-t border-white/[0.05] pt-3 text-[11px] leading-relaxed text-fog-600">
        Nothing is sent automatically: you choose the chat and press send. No account or number is needed on our side.
      </p>
    </>
  );
}

export default function SendToPhone({
  ad,
  botUsername,
  onClose,
}: {
  ad: TelegramAdPayload;
  /** Telegram bot, when TELEGRAM_BOT_TOKEN is set; otherwise only WhatsApp is offered. */
  botUsername: string | null;
  onClose: () => void;
}) {
  const [channel, setChannel] = useState<Channel>(botUsername ? "telegram" : "whatsapp");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const tabs: { id: Channel; label: string; icon: typeof Send; color: string }[] = [
    ...(botUsername ? [{ id: "telegram" as const, label: "Telegram", icon: Send, color: "#2aabee" }] : []),
    { id: "whatsapp", label: "WhatsApp", icon: MessageCircle, color: "#25d366" },
  ];

  // Portal to <body>: an animated (transformed) parent would otherwise clip this fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Send this ad to your phone"
        className="panel max-h-[95vh] w-full max-w-md animate-fade-up overflow-y-auto bg-ink-850 p-6"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-pulse-400/10">
              <Smartphone className="h-4 w-4 text-pulse-400" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-fog-50">Get this ad on your phone</h3>
              <p className="text-xs text-fog-500">The {ad.personaName} ad, as a real message.</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-fog-500 hover:bg-white/[0.06] hover:text-fog-50">
            <X className="h-4 w-4" />
          </button>
        </div>

        {tabs.length > 1 && (
          <div role="tablist" className="mt-5 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.06] bg-ink-950/60 p-1 text-xs font-semibold">
            {tabs.map((t) => (
              <button
                key={t.id}
                role="tab"
                aria-selected={channel === t.id}
                onClick={() => setChannel(t.id)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 transition ${
                  channel === t.id ? "bg-white/[0.08] text-fog-50" : "text-fog-500 hover:text-fog-200"
                }`}
              >
                <t.icon className="h-3.5 w-3.5" style={{ color: t.color }} />
                {t.label}
              </button>
            ))}
          </div>
        )}

        {channel === "telegram" && botUsername ? (
          <TelegramPanel ad={ad} botUsername={botUsername} />
        ) : (
          <WhatsAppPanel ad={ad} />
        )}
      </div>
    </div>,
    document.body
  );
}
