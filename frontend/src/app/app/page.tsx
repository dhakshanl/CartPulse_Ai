"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ArrowRight, FlaskConical, Moon, Play, ShieldCheck, ShoppingBag, Sun } from "lucide-react";
import {
  api,
  PersonaCluster,
  PersonaDiscoveryResponse,
  Product,
  ResearchSourceSettings,
  ResearchSourceStatus,
  ShopifyImport,
  toResearchSnapshot,
} from "@/lib/api";
import {
  EMPTY_SOURCE_SETTINGS,
  activeSources,
  loadSourceSettings,
  saveSourceSettings,
  sourcesForRequest,
} from "@/lib/researchSources";
import PersonaExplorer from "@/components/PersonaExplorer";
import MarketingHub from "@/components/MarketingHub";
import StorefrontCopilot, { AdLanding } from "@/components/StorefrontCopilot";
import SalesAreasPanel from "@/components/SalesAreasPanel";
import PipelineLoader from "@/components/PipelineLoader";
import ResearchBar from "@/components/ResearchBar";
import ShopifyConnect from "@/components/ShopifyConnect";
import DataUsePanel from "@/components/DataUsePanel";
import DemoTour, { TourStep } from "@/components/DemoTour";
import { Logo, LiveDot } from "@/components/ui";
import Link from "next/link";

type Tab = "explorer" | "areas" | "marketing" | "storefront";
const STAGES: {
  id: Tab;
  num: string;
  label: string;
  verb: string;
}[] = [
  { id: "explorer", num: "01", label: "Personas", verb: "Discover who buys" },
  { id: "areas", num: "02", label: "Places", verb: "Find where they are" },
  { id: "marketing", num: "03", label: "Pitch", verb: "Say the right thing" },
  { id: "storefront", num: "04", label: "Purchase", verb: "Turn clicks to carts" },
];

export default function HomePage() {
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<Tab>("explorer");
  const [data, setData] = useState<PersonaDiscoveryResponse | null>(null);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [activeAdPersona, setActiveAdPersona] = useState<PersonaCluster | null>(null);
  const [activeUtmPersonaId, setActiveUtmPersonaId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingLabel, setLoadingLabel] = useState<string | undefined>();
  const [loadingVariant, setLoadingVariant] = useState<"ml" | "research">("ml");
  // Live sources the server offers (null while loading) and the seller's runtime choice.
  const [sourceStatus, setSourceStatus] = useState<ResearchSourceStatus[] | null>(null);
  const [sourceSettings, setSourceSettings] = useState<ResearchSourceSettings>(EMPTY_SOURCE_SETTINGS);
  const [error, setError] = useState<string | null>(null);
  // ML numbers (K, silhouette, embeddings…) stay hidden unless the seller asks for them.
  const [showDetails, setShowDetails] = useState(false);
  // Light or dark, remembered in this browser; first visit follows the device setting.
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [dataUseOpen, setDataUseOpen] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [landing, setLanding] = useState<AdLanding | null>(null);
  const [shopify, setShopify] = useState<ShopifyImport | null>(null);
  const [shopifyOpen, setShopifyOpen] = useState(false);

  // A connected Shopify catalog lives in this browser only.
  useEffect(() => {
    try {
      const stored = localStorage.getItem("cartpulse-shopify");
      if (stored) setShopify(JSON.parse(stored) as ShopifyImport);
    } catch {
      // ignore
    }
  }, []);

  function connectShopify(result: ShopifyImport | null) {
    setShopify(result);
    setActiveAdPersona(null);
    try {
      if (result) localStorage.setItem("cartpulse-shopify", JSON.stringify(result));
      else localStorage.removeItem("cartpulse-shopify");
    } catch {
      // storage full or disabled: keep it in memory only
    }
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    try {
      localStorage.setItem("cartpulse-theme", next);
    } catch {
      // storage disabled: keep it for this visit only
    }
  }

  // The theme lives on <html> so overlays portalled to <body> follow it. Removed on leaving /app,
  // so the intro always stays dark.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    return () => {
      delete root.dataset.theme;
    };
  }, [theme]);

  function toggleDetails() {
    const next = !showDetails;
    setShowDetails(next);
    try {
      localStorage.setItem("cartpulse-details", next ? "1" : "0");
    } catch {
      // storage disabled: keep it for this visit only
    }
  }

  function changeSourceSettings(next: ResearchSourceSettings) {
    setSourceSettings(next);
    saveSourceSettings(next);
  }

  const researchSources = useMemo(
    () => activeSources(sourceStatus ?? [], sourceSettings),
    [sourceStatus, sourceSettings]
  );
  const researchLive = sourceStatus === null ? null : researchSources.length > 0;


  const researchSnapshot = useMemo(() => toResearchSnapshot(data), [data]);

  async function loadInitial() {
    setLoading(true);
    setLoadingLabel(undefined);
    setError(null);
    try {
      const [personasRes, catalogRes] = await Promise.all([api.getPersonas(), api.getCatalog()]);
      setData(personasRes);
      setCatalog(catalogRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reach the CartPulse API.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setMounted(true);
    loadInitial();
    api
      .researchStatus()
      .then((s) => {
        setSourceStatus(s.available);
      })
      .catch(() => setSourceStatus([]));
    setSourceSettings(loadSourceSettings());
    setShowDetails(localStorage.getItem("cartpulse-details") === "1");
    const savedTheme = localStorage.getItem("cartpulse-theme");
    setTheme(
      savedTheme === "light" || savedTheme === "dark"
        ? savedTheme
        : window.matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark"
    );

    // Opened from an ad link (e.g. "Shop" in the Telegram message): go straight to the store.
    const params = new URLSearchParams(window.location.search);
    // "Watch the guided demo" on the intro page opens /app?demo=1.
    if (params.get("demo") === "1") {
      setTourStep(0);
      window.history.replaceState(null, "", window.location.pathname);
    }
    const personaName = params.get("ad_persona");
    if (personaName) {
      setLanding({
        source: (params.get("utm_source") || "ad").slice(0, 20),
        personaName: personaName.slice(0, 60),
        headline: (params.get("ad_headline") || "").slice(0, 120),
        query: (params.get("ad_query") || personaName).slice(0, 160),
        campaign: (params.get("utm_campaign") || "").slice(0, 40),
      });
      setTab("storefront");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);

  async function runProductResearch(query: string): Promise<boolean> {
    setLoading(true);
    setLoadingVariant("research");
    setLoadingLabel(`Reading what shoppers say about “${query}”`);
    setError(null);
    try {
      // Status not loaded: send no choice, so the server uses its defaults.
      const sources = sourceStatus?.length ? sourcesForRequest(sourceStatus, sourceSettings) : null;
      const res = await api.researchProduct(query, shopify?.products ?? null, sources);
      setData(res);
      setActiveAdPersona(null);
      setTab("explorer");
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Research failed.");
      return false;
    } finally {
      setLoading(false);
      setLoadingVariant("ml");
    }
  }

  function handleSimulateAdClick(persona: PersonaCluster) {
    setActiveAdPersona(persona);
    setActiveUtmPersonaId(persona.cluster_id);
    setTab("storefront");
  }


  if (!mounted) {
    return <div className="min-h-screen bg-ink-950" />;
  }

  const stageMeta: Record<Tab, string | null> = {
    explorer: data ? `${data.personas.length} buyer groups` : null,
    areas: data?.top_sales_areas[0]?.area_name ?? null,
    marketing: data ? `${data.personas.length} ready-made ads` : null,
    storefront: `${(shopify?.products ?? catalog).length} products${shopify ? " · Shopify" : ""}`,
  };

  const activeIdx = STAGES.findIndex((s) => s.id === tab);
  const shopperView = Boolean(landing) && tab === "storefront";

  // Guided demo: research → personas → places → pitch → simulated ad click → purchase.
  // The sample posts only cover the sample categories, so use the store's products only with live research.
  const demoQuery =
    shopify && researchLive ? (shopify.products[0]?.category ?? "t-shirt").toLowerCase() : "gel sunscreen";
  const topPersona = data ? [...data.personas].sort((a, b) => b.signal_count - a.signal_count)[0] : undefined;
  const tourSteps: TourStep[] = [
    {
      title: "1 · Research real shoppers",
      body: `A seller types a product. CartPulse reads public posts about it, removes names and links, and groups the buyers. We'll try “${demoQuery}”.`,
      action: `Research “${demoQuery}”`,
      run: () => runProductResearch(demoQuery),
    },
    {
      title: "2 · Meet the buyer groups",
      body: `Each dot is one post and each colour is a group of similar buyers. CartPulse found ${data?.personas.length ?? "…"} groups.`,
      action: "Next: where they are",
      run: () => setTab("areas"),
    },
    {
      title: "3 · Where to sell",
      body: "Regions are ranked by how many posts mention them, with a suggested ad-budget split. Only posts that name a city count.",
      action: "Next: write the ads",
      run: () => setTab("marketing"),
    },
    {
      title: "4 · Say the right thing",
      body: "Every buyer group gets its own ad, reel idea and WhatsApp message, written from what they said.",
      action: "Simulate an ad click",
      run: () => {
        if (!topPersona) return false;
        handleSimulateAdClick(topPersona);
      },
    },
    {
      title: "5 · Turn the click into a cart",
      body: `The shopper arrives from the “${topPersona?.persona_name ?? "buyer group"}” ad. The assistant reads their budget from the message and only suggests in-stock products that fit it.`,
      action: "Finish demo",
      run: () => undefined,
    },
  ];
  const contextLabel = data?.research_meta ? `Your research: ${data.research_meta.query}` : "Sample shoppers";

  return (
    <div className="flex min-h-screen">
      <ShopifyConnect open={shopifyOpen} onClose={() => setShopifyOpen(false)} onImported={connectShopify} />
      {tourStep !== null && (
        <DemoTour steps={tourSteps} step={tourStep} onStep={setTourStep} onClose={() => setTourStep(null)} />
      )}
      <DataUsePanel open={dataUseOpen} onClose={() => setDataUseOpen(false)} sources={researchSources} />
      {/* ───────────── Journey rail (desktop) ───────────── */}
      <aside className="sticky top-0 hidden h-screen w-[272px] shrink-0 flex-col border-r border-edge/[0.05] bg-ink-900/60 px-5 py-6 backdrop-blur-md lg:flex">
        <Link href="/" title="Back to the guide" className="flex items-center gap-3">
          <Logo />
          <div>
            <div className="font-display text-[17px] font-semibold tracking-tight text-fog-50">
              CartPulse<span className="text-pulse-400">.ai</span>
            </div>
            <div className="text-[11px] text-fog-500">Team Knights · KartAI</div>
          </div>
        </Link>

        <div className="mt-9 eyebrow">Seller journey</div>
        <nav className="relative mt-4">
          {/* rail: node centers sit at 28px + i * 62px */}
          <div className="absolute left-[15px] top-[28px] w-px bg-edge/[0.07]" style={{ height: (STAGES.length - 1) * 62 }} />
          <div
            className="absolute left-[15px] top-[28px] w-px bg-gradient-to-b from-pulse-400/40 to-pulse-400 transition-all duration-500"
            style={{ height: activeIdx * 62 }}
          />
          <ul className="space-y-1.5">
            {STAGES.map((s, i) => {
              const active = s.id === tab;
              const passed = i < activeIdx;
              return (
                <li key={s.id}>
                  <button
                    onClick={() => setTab(s.id)}
                    className="group relative flex h-14 w-full items-center gap-3 text-left"
                  >
                    <span
                      className={`relative z-10 flex h-[31px] w-[31px] shrink-0 items-center justify-center rounded-full border font-mono text-[10.5px] font-semibold transition ${
                        active
                          ? "border-pulse-400 bg-pulse-400 text-ink-950 shadow-[0_0_24px_-2px_rgba(208,255,79,0.6)]"
                          : passed
                            ? "border-pulse-400/50 bg-ink-900 text-pulse-400"
                            : "border-edge/10 bg-ink-900 text-fog-500 group-hover:border-white/25 group-hover:text-fog-200"
                      }`}
                    >
                      {s.num}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block text-sm font-semibold ${
                          active ? "text-fog-50" : "text-fog-400 group-hover:text-fog-200"
                        }`}
                      >
                        {s.label}
                      </span>
                      <span className="block truncate text-xs text-fog-600">
                        {stageMeta[s.id] ?? s.verb}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="mt-9 eyebrow">Your store</div>
        {shopify ? (
          <div className="mt-3 rounded-xl border border-[#95bf47]/25 bg-[#95bf47]/[0.06] p-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-fog-50">
              <ShoppingBag className="h-3.5 w-3.5 text-[#95bf47]" />
              <span className="truncate">{shopify.store}</span>
            </div>
            <div className="mt-1 text-[11px] text-fog-500">
              {shopify.products.length} products{shopify.truncated ? " (first 250)" : ""}
              {shopify.currency ? ` · ${shopify.currency}` : ""}
            </div>
            <div className="mt-2 flex gap-3 text-[11px]">
              <button onClick={() => setShopifyOpen(true)} className="text-fog-400 hover:text-fog-50">
                Re-import
              </button>
              <button onClick={() => connectShopify(null)} className="text-fog-400 hover:text-bad">
                Disconnect
              </button>
            </div>
          </div>
        ) : (
          <button onClick={() => setShopifyOpen(true)} className="btn-ghost mt-3 w-full text-xs">
            <ShoppingBag className="h-3.5 w-3.5 text-[#95bf47]" />
            Connect Shopify
          </button>
        )}

        <div className="mt-auto">
          <button
            onClick={() => setDataUseOpen(true)}
            className="inline-flex w-full items-center justify-center gap-1.5 text-[11px] text-fog-500 hover:text-fog-50"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-good" />
            How we use data
          </button>
        </div>
      </aside>

      {/* ───────────── Main column ───────────── */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-edge/[0.05] bg-ink-950/75 backdrop-blur-xl">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-8">
            <Link href="/" title="Back to the guide" className="flex items-center gap-2.5 lg:hidden">
              <Logo size={30} />
              <span className="font-display font-semibold text-fog-50">CartPulse</span>
            </Link>
            <div className="hidden min-w-0 truncate text-sm text-fog-400 lg:block">{contextLabel}</div>
            <div className="ml-auto flex items-center gap-2">
              <button
                onClick={() => setTourStep(0)}
                disabled={loading || tourStep !== null}
                className="btn-primary h-9 px-3 text-xs"
              >
                <Play className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Start demo</span>
              </button>
              <button
                onClick={toggleDetails}
                role="switch"
                aria-checked={showDetails}
                title="Show the numbers behind the results"
                className={`btn-ghost h-9 px-3 text-xs ${showDetails ? "!border-pulse-400/40 text-fog-50" : "text-fog-400"}`}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{showDetails ? "Hide technical details" : "Technical details"}</span>
              </button>
              <button
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
                title={theme === "dark" ? "Light mode" : "Dark mode"}
                className="btn-ghost h-9 w-9 p-0"
              >
                {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          {/* mobile stage tabs */}
          <div className="flex gap-1 overflow-x-auto px-3 pb-2 lg:hidden">
            {STAGES.map((s) => (
              <button
                key={s.id}
                onClick={() => setTab(s.id)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
                  s.id === tab ? "bg-pulse-400 text-ink-950" : "bg-edge/[0.04] text-fog-400"
                }`}
              >
                <span className="font-mono text-[10px] opacity-70">{s.num}</span>
                {s.label}
              </button>
            ))}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 space-y-6 px-4 py-6 sm:px-8 sm:py-8">
          {/* A shopper arriving from an ad sees the store first, not the seller's research tools. */}
          {!shopperView && (
            <ResearchBar
              available={sourceStatus}
              settings={sourceSettings}
              onSettingsChange={changeSourceSettings}
              loading={loading}
              onResearch={runProductResearch}
            />
          )}

          {data && !data.research_meta && !loading && !shopperView && (
            <p className="flex items-center gap-2 px-1 text-xs text-fog-500">
              <LiveDot color="var(--color-warn)" />
              Showing sample shoppers. Type your product above to find your own buyers.
            </p>
          )}

          {error && (
            <div className="flex items-start gap-3 rounded-2xl border border-bad/30 bg-bad/[0.07] p-4 text-sm">
              <span className="mt-1">
                <LiveDot color="var(--color-bad)" />
              </span>
              <div>
                <div className="font-semibold text-fog-50">Something went wrong</div>
                <div className="mt-0.5 text-fog-400">{error}</div>
                {showDetails && (
                <div className="mt-1 text-xs text-fog-500">
                  Locally, start FastAPI on{" "}
                  <code className="font-mono text-fog-200">127.0.0.1:8000</code> or set{" "}
                  <code className="font-mono text-fog-200">NEXT_PUBLIC_API_URL</code>. On Vercel the
                  built-in <code className="font-mono text-fog-200">/api</code> routes are used.
                </div>
                )}
              </div>
            </div>
          )}

          {loading ? (
            <PipelineLoader key={loadingLabel ?? "init"} label={loadingLabel} variant={loadingVariant} sources={researchSources} showDetails={showDetails} />
          ) : data ? (
            <div key={`${tab}-${data.active_domain}-${data.active_sub_niche}`} className="animate-fade-up">
              {tab === "explorer" && (
                <PersonaExplorer data={data} importedCatalog={shopify?.products ?? null} showDetails={showDetails} />
              )}
              {tab === "areas" && <SalesAreasPanel data={data} />}
              {tab === "marketing" && (
                <MarketingHub
                  data={data}
                  onSimulateAdClick={handleSimulateAdClick}
                  storeName={shopify?.store}
                />
              )}
              {tab === "storefront" && (
                <StorefrontCopilot
                  catalog={shopify?.products ?? catalog}
                  importedCatalog={shopify?.products ?? null}
                  storeName={shopify?.store}
                  activeAdPersona={activeAdPersona}
                  utmPersonaId={activeUtmPersonaId}
                  landing={landing}
                  topAreaName={data.top_sales_areas[0]?.area_name}
                  research={researchSnapshot}
                  researchQuery={data.research_meta?.query}
                />
              )}

              {/* Next-stage handoff */}
              {activeIdx < STAGES.length - 1 && (
                <button
                  onClick={() => setTab(STAGES[activeIdx + 1].id)}
                  className="panel panel-hover group mt-8 flex w-full items-center justify-between gap-4 p-5 text-left"
                >
                  <div>
                    <div className="eyebrow">Next · {STAGES[activeIdx + 1].num}</div>
                    <div className="mt-1 font-display text-lg font-semibold text-fog-50">
                      {STAGES[activeIdx + 1].verb}
                    </div>
                  </div>
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-edge/10 text-fog-400 transition group-hover:border-pulse-400 group-hover:bg-pulse-400 group-hover:text-ink-950">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </button>
              )}
            </div>
          ) : null}
        </main>

        <footer className="border-t border-edge/[0.05] px-4 py-5 text-[11px] text-fog-600 sm:px-8">
          Sample shoppers, ad clicks and checkouts are simulated for the Code to Cart hackathon. Research
          results come from public posts when live keys are set.
        </footer>
      </div>
    </div>
  );
}
