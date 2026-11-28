"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  Megaphone,
  ShoppingBag,
  Upload,
  RefreshCw,
  Database,
  MapPin,
  Sparkles,
} from "lucide-react";
import {
  api,
  DomainInfo,
  PersonaCluster,
  PersonaDiscoveryResponse,
  Product,
} from "@/lib/api";
import PersonaExplorer from "@/components/PersonaExplorer";
import MarketingHub from "@/components/MarketingHub";
import StorefrontCopilot from "@/components/StorefrontCopilot";
import SalesAreasPanel from "@/components/SalesAreasPanel";

type Tab = "explorer" | "areas" | "marketing" | "storefront";

interface Campaign {
  id: string;
  personaId: number;
  personaName: string;
  headline: string;
  utmParams: string;
  createdAt: string;
}

export default function HomePage() {
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<Tab>("explorer");
  const [preset, setPreset] = useState<"d2c_curated" | "amazon_public">(
    "d2c_curated"
  );
  const [domains, setDomains] = useState<DomainInfo[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<string>("All");
  const [selectedSubNiche, setSelectedSubNiche] = useState<string>("All");
  const [customDomain, setCustomDomain] = useState<string>("");
  const [data, setData] = useState<PersonaDiscoveryResponse | null>(null);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [activeAdPersona, setActiveAdPersona] = useState<PersonaCluster | null>(
    null
  );
  const [activeUtmPersonaId, setActiveUtmPersonaId] = useState<number | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load campaigns from localStorage on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem("cartpulse-campaigns");
      if (stored) {
        setCampaigns(JSON.parse(stored));
      }
    } catch {
      // Ignore parse errors
    }
  }, []);

  // Save campaigns to localStorage
  useEffect(() => {
    if (mounted) {
      localStorage.setItem("cartpulse-campaigns", JSON.stringify(campaigns));
    }
  }, [campaigns, mounted]);

  const availableSubNiches = useMemo(() => {
    const match = domains.find((d) => d.domain === selectedDomain);
    return match ? match.sub_niches : [];
  }, [domains, selectedDomain]);

  async function loadInitial() {
    setLoading(true);
    setError(null);
    try {
      const [personasRes, catalogRes, domainsRes] = await Promise.all([
        api.getPersonas(),
        api.getCatalog(),
        api.getDomains(),
      ]);
      setData(personasRes);
      setCatalog(catalogRes);
      setDomains(domainsRes);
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
    setMounted(true);
    loadInitial();
  }, []);

  if (!mounted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-semibold text-slate-600">
        Loading CartPulse AI...
      </div>
    );
  }

  async function runDomainDiscovery(
    domain: string,
    subNiche: string,
    customPrompt = ""
  ) {
    setPreset("d2c_curated");
    setSelectedDomain(domain);
    setSelectedSubNiche(subNiche);
    setLoading(true);
    setError(null);
    try {
      const personasRes = await api.discoverDomain(
        domain,
        subNiche,
        customPrompt,
        true
      );
      const catalogRes = await api.getCatalog();
      setData(personasRes);
      setCatalog(catalogRes);
      setActiveAdPersona(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to analyze domain."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleCustomDomainSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customDomain.trim()) return;
    await runDomainDiscovery("Custom", "All", customDomain.trim());
  }

  async function handlePresetSwitch(
    nextPreset: "d2c_curated" | "amazon_public"
  ) {
    setPreset(nextPreset);
    setSelectedDomain("All");
    setSelectedSubNiche("All");
    setCustomDomain("");
    setLoading(true);
    setError(null);
    try {
      const personasRes = await api.loadPreset(nextPreset, true);
      const catalogRes = await api.getCatalog();
      setData(personasRes);
      setCatalog(catalogRes);
      setActiveAdPersona(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to switch dataset."
      );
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
    setActiveUtmPersonaId(persona.cluster_id);
    setTab("storefront");
  }

  function handleLaunchCampaign(persona: PersonaCluster) {
    const utmParams = new URLSearchParams({
      utm_source: "meta",
      utm_medium: "social",
      utm_campaign: `persona_${persona.cluster_id}`,
      utm_content: persona.ad_kit.ad_headlines[0].replace(/\s+/g, "_").slice(0, 50),
      utm_term: persona.persona_name.replace(/\s+/g, "_"),
    }).toString();

    const newCampaign: Campaign = {
      id: `camp_${Date.now()}`,
      personaId: persona.cluster_id,
      personaName: persona.persona_name,
      headline: persona.ad_kit.ad_headlines[0],
      utmParams,
      createdAt: new Date().toISOString(),
    };

    setCampaigns((prev) => [newCampaign, ...prev]);
    setActiveAdPersona(persona);
    setActiveUtmPersonaId(persona.cluster_id);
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
                  Team Knights • KartAI Ecosystem
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Seller Domain &rarr; Customer Personas (UMAP + K-Means + GMM)
                &rarr; Top Sales Areas &amp; Copilot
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
                KartAI Multi-Domain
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
                Amazon Data (120 Reviews)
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
        <div className="mx-auto flex max-w-7xl flex-wrap gap-2 px-4 sm:px-6">
          {[
            {
              id: "explorer" as Tab,
              label: "1. Customers (UMAP + GMM)",
              icon: Compass,
            },
            {
              id: "areas" as Tab,
              label: "2. Top Sales Areas (Geo)",
              icon: MapPin,
            },
            {
              id: "marketing" as Tab,
              label: "3. Ad, IG & WhatsApp Kits",
              icon: Megaphone,
            },
            {
              id: "storefront" as Tab,
              label: "4. Ad-to-Cart Demo Store",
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
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Seller Domain & Specific Sub-Niche Picker */}
        {preset === "d2c_curated" && (
          <section className="rounded-2xl border border-indigo-200 bg-white p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Step 1: Select Your Product Domain &amp; Specific Niche
                </h2>
                <p className="text-xs text-slate-500">
                  Pick a vertical (Healthcare, Education, Skincare, Ethnic Wear,
                  Jewelry) or type any custom niche to discover target customers
                  &amp; top sales areas.
                </p>
              </div>
              <form
                onSubmit={handleCustomDomainSubmit}
                className="flex w-full gap-2 sm:w-auto"
              >
                <input
                  type="text"
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="Custom domain (e.g. Pet Grooming, Herbal Tea)..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs sm:w-72 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || !customDomain.trim()}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Analyze Niche
                </button>
              </form>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => {
                  setCustomDomain("");
                  runDomainDiscovery("All", "All");
                }}
                disabled={loading}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  selectedDomain === "All"
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                All Domains
              </button>
              {domains.map((d) => {
                const active = selectedDomain === d.domain;
                return (
                  <button
                    key={d.domain}
                    onClick={() => {
                      setCustomDomain("");
                      runDomainDiscovery(d.domain, "All");
                    }}
                    disabled={loading}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-indigo-600 text-white"
                        : "bg-indigo-50 text-indigo-800 hover:bg-indigo-100"
                    }`}
                  >
                    {d.domain}{" "}
                    <span className="opacity-75">({d.signal_count})</span>
                  </button>
                );
              })}
            </div>

            {availableSubNiches.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
                <span className="text-[11px] font-bold uppercase text-slate-400">
                  Specific Sub-Niche:
                </span>
                <button
                  onClick={() => runDomainDiscovery(selectedDomain, "All")}
                  disabled={loading}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    selectedSubNiche === "All"
                      ? "bg-cyan-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  All {selectedDomain}
                </button>
                {availableSubNiches.map((sub) => (
                  <button
                    key={sub}
                    onClick={() => runDomainDiscovery(selectedDomain, sub)}
                    disabled={loading}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                      selectedSubNiche === sub
                        ? "bg-cyan-600 text-white"
                        : "bg-cyan-50 text-cyan-800 hover:bg-cyan-100"
                    }`}
                  >
                    {sub}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {preset === "amazon_public" && (
          <div className="rounded-2xl border border-cyan-200 bg-cyan-50/70 px-4 py-3 text-xs text-cyan-950">
            <strong>Generalization Check (120 Real Amazon Reviews &amp; 80 SKUs):</strong>{" "}
            Demonstrates the exact same Embeddings &rarr; UMAP &rarr; K-Means &rarr; GMM &rarr; Gemini pipeline running on real public retail reviews.
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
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
              Discovering Customers &amp; Top Sales Areas via Embeddings &rarr;
              UMAP &rarr; K-Means &rarr; GMM &rarr; Gemini...
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Analyzing domain buyer signals, regional intent density, and
              ad-targeting kits (cold starts on free hosting may take ~20–30s).
            </p>
          </div>
        ) : data ? (
          <>
            {tab === "explorer" && <PersonaExplorer data={data} />}
            {tab === "areas" && <SalesAreasPanel data={data} />}
            {tab === "marketing" && (
              <MarketingHub
                data={data}
                onSimulateAdClick={handleSimulateAdClick}
                onLaunchCampaign={handleLaunchCampaign}
              />
            )}
            {tab === "storefront" && (
              <StorefrontCopilot
                catalog={catalog}
                activeAdPersona={activeAdPersona}
                utmPersonaId={activeUtmPersonaId}
                campaigns={campaigns}
                topAreaName={data.top_sales_areas[0]?.area_name}
              />
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}
