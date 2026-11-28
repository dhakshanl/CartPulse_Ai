"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Compass,
  Megaphone,
  ShoppingBag,
  Upload,
  RefreshCw,
  Database,
} from "lucide-react";
import {
  api,
  PersonaCluster,
  PersonaDiscoveryResponse,
  Product,
} from "@/lib/api";
import PersonaExplorer from "@/components/PersonaExplorer";
import MarketingHub from "@/components/MarketingHub";
import StorefrontCopilot from "@/components/StorefrontCopilot";

type Tab = "explorer" | "marketing" | "storefront";

export default function HomePage() {
  const [tab, setTab] = useState<Tab>("explorer");
  const [preset, setPreset] = useState<"d2c_curated" | "amazon_public">(
    "d2c_curated"
  );
  const [data, setData] = useState<PersonaDiscoveryResponse | null>(null);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [activeAdPersona, setActiveAdPersona] = useState<PersonaCluster | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadInitial() {
    setLoading(true);
    setError(null);
    try {
      const [personasRes, catalogRes] = await Promise.all([
        api.getPersonas(),
        api.getCatalog(),
      ]);
      setData(personasRes);
      setCatalog(catalogRes);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to reach FastAPI backend on port 8000."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadInitial();
  }, []);

  async function handlePresetSwitch(nextPreset: "d2c_curated" | "amazon_public") {
    setPreset(nextPreset);
    setLoading(true);
    setError(null);
    try {
      const personasRes = await api.loadPreset(nextPreset, true);
      const catalogRes = await api.getCatalog();
      setData(personasRes);
      setCatalog(catalogRes);
      setActiveAdPersona(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to switch dataset.");
    } finally {
      setLoading(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.uploadSignals(file);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "CSV/JSON upload failed.");
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  function handleSimulateAdClick(persona: PersonaCluster) {
    setActiveAdPersona(persona);
    setTab("storefront");
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-sm font-black text-white">
              CP
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-slate-900">
                  CartPulse AI
                </h1>
                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                  Team Knights
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                UMAP + K-Means (Silhouette) + GMM Soft Clustering + Gemini Naming
              </p>
            </div>
          </div>

          {/* Dataset Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 text-xs font-semibold">
              <button
                onClick={() => handlePresetSwitch("d2c_curated")}
                disabled={loading}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  preset === "d2c_curated"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Database className="h-3.5 w-3.5 text-indigo-600" />
                D2C Demo Store
              </button>
              <button
                onClick={() => handlePresetSwitch("amazon_public")}
                disabled={loading}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  preset === "amazon_public"
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Database className="h-3.5 w-3.5 text-cyan-600" />
                Real Amazon Public Dataset
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Upload CSV/JSON
            </button>
            <button
              onClick={loadInitial}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        </div>

        {/* Workspace Tabs */}
        <div className="mx-auto flex max-w-7xl gap-2 px-4 sm:px-6">
          {[
            {
              id: "explorer" as Tab,
              label: "Persona Explorer (UMAP + GMM)",
              icon: Compass,
            },
            {
              id: "marketing" as Tab,
              label: "Seller Marketing Hub & Ad Kits",
              icon: Megaphone,
            },
            {
              id: "storefront" as Tab,
              label: "Ad-to-Cart Demo Storefront",
              icon: ShoppingBag,
            },
          ].map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-bold transition ${
                  active
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {error && (
          <div className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <strong>Backend Connection Notice:</strong> {error}. Make sure the
            FastAPI server is running on{" "}
            <code className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-xs">
              http://127.0.0.1:8000
            </code>
            .
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white py-20 text-center">
            <RefreshCw className="h-8 w-8 animate-spin text-indigo-600" />
            <p className="mt-4 text-sm font-semibold text-slate-800">
              Running Embeddings &rarr; UMAP &rarr; K-Means (Silhouette) &rarr;
              GMM &rarr; Gemini Naming...
            </p>
            <p className="mt-1 text-xs text-slate-500">
              First run compiles UMAP/Numba and clusters shopper signals.
            </p>
          </div>
        ) : data ? (
          <>
            {tab === "explorer" && <PersonaExplorer data={data} />}
            {tab === "marketing" && (
              <MarketingHub
                data={data}
                onSimulateAdClick={handleSimulateAdClick}
              />
            )}
            {tab === "storefront" && (
              <StorefrontCopilot
                catalog={catalog}
                activeAdPersona={activeAdPersona}
              />
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
