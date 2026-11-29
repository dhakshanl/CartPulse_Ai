"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { CheckCircle2, ExternalLink, Loader2, Send, X } from "lucide-react";
import { api, TelegramAdPayload } from "@/lib/api";

const POLL_MS = 2500;
const EXPIRE_MS = 3 * 60 * 1000;

function makeNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type Status = "waiting" | "sent" | "expired" | "error";

/** QR → judge taps Start in Telegram → the persona's ad arrives on their phone. */
export default function TelegramSend({
  ad,
  botUsername,
  onClose,
}: {
  ad: TelegramAdPayload;
  botUsername: string;
  onClose: () => void;
}) {
  const [nonce, setNonce] = useState(makeNonce);
  const [qr, setQr] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("waiting");
  const [error, setError] = useState<string | null>(null);
  const link = `https://t.me/${botUsername}?start=${nonce}`;

  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 440, color: { dark: "#0b0c10", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [link]);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function restart() {
    setError(null);
    setNonce(makeNonce());
    setStatus("waiting");
  }

  // Portal to <body>: an animated (transformed) parent would otherwise clip this fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Send this ad to your phone"
        className="panel w-full max-w-md animate-fade-up bg-ink-850 p-6"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2aabee]/15">
              <Send className="h-4 w-4 text-[#2aabee]" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-fog-50">Get this ad on your phone</h3>
              <p className="text-xs text-fog-500">The {ad.personaName} ad, delivered by our Telegram bot.</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-fog-500 hover:bg-white/[0.06] hover:text-fog-50">
            <X className="h-4 w-4" />
          </button>
        </div>

        {status === "sent" ? (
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
        ) : (
          <>
            <div className="mt-5 flex justify-center">
              <div className="relative rounded-2xl bg-white p-3">
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} alt="QR code that opens the CartPulse bot in Telegram" className="h-52 w-52" />
                ) : (
                  <div className="h-52 w-52 skeleton" />
                )}
                {status !== "waiting" && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-white/90">
                    <button onClick={restart} className="btn-primary text-xs">
                      New code
                    </button>
                  </div>
                )}
              </div>
            </div>

            <ol className="mt-5 space-y-1.5 text-sm text-fog-400">
              <li>
                <span className="font-mono text-pulse-400">1</span> Scan with your phone camera
              </li>
              <li>
                <span className="font-mono text-pulse-400">2</span> Tap <span className="text-fog-50">Start</span> in Telegram
              </li>
              <li>
                <span className="font-mono text-pulse-400">3</span> The ad arrives in a few seconds
              </li>
            </ol>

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
              <a href={link} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-1 text-fog-400 hover:text-fog-50">
                Open on this device <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </>
        )}

        <p className="mt-5 border-t border-white/[0.05] pt-3 text-[11px] leading-relaxed text-fog-600">
          The bot only messages people who tap Start themselves. We don&apos;t store your number or chat.
        </p>
      </div>
    </div>,
    document.body
  );
}
