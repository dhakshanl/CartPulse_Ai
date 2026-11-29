"use client";

import React, { useEffect, useState } from "react";
import { ChevronDown, Loader2, ShoppingBag, X } from "lucide-react";
import { api, ShopifyImport } from "@/lib/api";

export default function ShopifyConnect({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: (result: ShopifyImport) => void;
}) {
  const [store, setStore] = useState("");
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [owner, setOwner] = useState(false);
  const [busy, setBusy] = useState<"store" | "demo" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function run(demo: boolean) {
    setBusy(demo ? "demo" : "store");
    setError(null);
    try {
      const result = await api.importShopify(
        demo ? { demo: true } : { store, token: showToken ? token : undefined, ownerConfirmed: owner }
      );
      onImported(result);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-label="Connect Shopify store"
        className="panel w-full max-w-md animate-fade-up bg-ink-850 p-6"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#95bf47]/15">
              <ShoppingBag className="h-4 w-4 text-[#95bf47]" />
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-fog-50">Connect your Shopify store</h3>
              <p className="text-xs text-fog-500">Imports your published products. Nothing is changed in your store.</p>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-fog-500 hover:bg-white/[0.06] hover:text-fog-50">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="mt-5 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (store.trim() && owner && !busy) run(false);
          }}
        >
          <label className="block">
            <span className="text-xs text-fog-500">Store address</span>
            <input
              value={store}
              onChange={(e) => setStore(e.target.value)}
              placeholder="yourstore.myshopify.com"
              className="field mt-1.5"
              autoFocus
            />
          </label>

          <button
            type="button"
            onClick={() => setShowToken((v) => !v)}
            className="inline-flex items-center gap-1 text-xs text-fog-500 hover:text-fog-200"
          >
            <ChevronDown className={`h-3.5 w-3.5 transition ${showToken ? "rotate-180" : ""}`} />
            Store blocks automatic access? Use a Storefront API token
          </button>
          {showToken && (
            <label className="block">
              <span className="text-xs text-fog-500">
                Storefront access token (Shopify admin → Sales channels → Headless). It's a public,
                read-only token and is not saved.
              </span>
              <input
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Storefront access token"
                className="field mt-1.5 font-mono text-xs"
                autoComplete="off"
              />
            </label>
          )}

          <label className="flex items-start gap-2.5 text-xs text-fog-400">
            <input
              type="checkbox"
              checked={owner}
              onChange={(e) => setOwner(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-[#d0ff4f]"
            />
            I own or manage this store and want to import its public product catalog.
          </label>

          {error && <p className="rounded-lg border border-bad/30 bg-bad/[0.07] px-3 py-2 text-xs text-fog-200">{error}</p>}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="submit" disabled={!store.trim() || !owner || busy !== null} className="btn-primary">
              {busy === "store" && <Loader2 className="h-4 w-4 animate-spin" />}
              Import catalog
            </button>
            <button type="button" onClick={() => run(true)} disabled={busy !== null} className="btn-ghost">
              {busy === "demo" && <Loader2 className="h-4 w-4 animate-spin" />}
              Try Shopify's demo store
            </button>
          </div>
          <p className="text-[11px] leading-relaxed text-fog-600">
            The demo uses mock.shop, Shopify&apos;s official sample store. Imported products stay in this
            browser and replace the sample catalog until you disconnect.
          </p>
        </form>
      </div>
    </div>
  );
}
