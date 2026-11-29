"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Command as CommandIcon,
  Compass,
  Database,
  Layers,
  MapPin,
  Play,
  Megaphone,
  Radar,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Upload,
} from "lucide-react";
import {
  api,
  DomainInfo,
  PersonaCluster,
  PersonaDiscoveryResponse,
  Product,
  ShopifyImport,
  toResearchSnapshot,
} from "@/lib/api";
import PersonaExplorer from "@/components/PersonaExplorer";
import MarketingHub from "@/components/MarketingHub";
import StorefrontCopilot from "@/components/StorefrontCopilot";
import SalesAreasPanel from "@/components/SalesAreasPanel";
import CommandPalette, { Command } from "@/components/CommandPalette";
import PipelineLoader from "@/components/PipelineLoader";
import ResearchBar from "@/components/ResearchBar";
import ShopifyConnect from "@/components/ShopifyConnect";
import DataUsePanel from "@/components/DataUsePanel";
import DemoTour, { TourStep } from "@/components/DemoTour";
import { Logo, LiveDot, PulseLine } from "@/components/ui";

type Tab = "explorer" | "areas" | "marketing" | "storefront";
type Preset = "d2c_curated" | "amazon_public";

interface Campaign {
  id: string;
  personaId: number;
  personaName: string;
  headline: string;
  utmParams: string;
  createdAt: string;
}

const STAGES: {
  id: Tab;
  num: string;
  label: string;
  verb: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "explorer", num: "01", label: "Personas", verb: "Discover who buys", icon: Compass },
  { id: "areas", num: "02", label: "Places", verb: "Find where they are", icon: MapPin },
  { id: "marketing", num: "03", label: "Pitch", verb: "Say the right thing", icon: Megaphone },
  { id: "storefront", num: "04", label: "Purchase", verb: "Turn clicks to carts", icon: ShoppingBag },
];

export default function HomePage() {
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState<Tab>("explorer");
  const [preset, setPreset] = useState<Preset>("d2c_curated");
  const [domains, setDomains] = useState<DomainInfo[]>([]);
  const [selectedDomain, setSelectedDomain] = useState<string>("All");
  const [selectedSubNiche, setSelectedSubNiche] = useState<string>("All");
  const [customDomain, setCustomDomain] = useState<string>("");
  const [data, setData] = useState<PersonaDiscoveryResponse | null>(null);
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [activeAdPersona, setActiveAdPersona] = useState<PersonaCluster | null>(null);
  const [activeUtmPersonaId, setActiveUtmPersonaId] = useState<number | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingLabel, setLoadingLabel] = useState<string | undefined>();
  const [loadingVariant, setLoadingVariant] = useState<"ml" | "research">("ml");
  const [researchLive, setResearchLive] = useState<boolean | null>(null);
  const [researchSources, setResearchSources] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [dataUseOpen, setDataUseOpen] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [shopify, setShopify] = useState<ShopifyImport | null>(null);
  const [shopifyOpen, setShopifyOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nicheInputRef = useRef<HTMLInputElement>(null);
  const researchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("cartpulse-campaigns");
      if (stored) setCampaigns(JSON.parse(stored));
    } catch {
      // Ignore parse errors
    }
  }, []);

  useEffect(() => {
    if (mounted) localStorage.setItem("cartpulse-campaigns", JSON.stringify(campaigns));
  }, [campaigns, mounted]);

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

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const researchSnapshot = useMemo(() => toResearchSnapshot(data), [data]);

  const availableSubNiches = useMemo(() => {
    const match = domains.find((d) => d.domain === selectedDomain);
    return match ? match.sub_niches.filter((s) => s !== "All") : [];
  }, [domains, selectedDomain]);

  async function loadInitial() {
    setLoading(true);
    setLoadingLabel(undefined);
    setError(null);
    try {
      const [personasRes, catalogRes, domainsRes] = await Promise.all([
        api.getPersonas(),
        api.getCatalog(),
        api.getDomains(),
      ]);
      setData(personasRes);
      setCatalog(catalogRes);
      setDomains(domainsRes.filter((d) => d.domain !== "All"));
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
        setResearchLive(s.live);
        setResearchSources(s.sources);
      })
      .catch(() => setResearchLive(false));
  }, []);

  async function runProductResearch(query: string): Promise<boolean> {
    setLoading(true);
    setLoadingVariant("research");
    setLoadingLabel(`Reading what shoppers say about “${query}”`);
    setError(null);
    try {
      const res = await api.researchProduct(query, shopify?.products ?? null);
      setData(res);
      setPreset("d2c_curated");
      setSelectedDomain("Research");
      setSelectedSubNiche("All");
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

  const runDomainDiscovery = useCallback(
    async (domain: string, subNiche: string, customPrompt = "") => {
      setPreset("d2c_curated");
      setSelectedDomain(domain);
      setSelectedSubNiche(subNiche);
      setLoading(true);
      setLoadingLabel(
        domain === "Custom"
          ? `Reading the market for “${customPrompt}”`
          : domain === "All"
            ? "Reading every domain at once"
            : `Reading the ${subNiche !== "All" ? subNiche : domain} market`
      );
      setError(null);
      try {
        const personasRes = await api.discoverDomain(domain, subNiche, customPrompt, true);
        const catalogRes = await api.getCatalog();
        setData(personasRes);
        setCatalog(catalogRes);
        setActiveAdPersona(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to analyze domain.");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const handlePresetSwitch = useCallback(async (nextPreset: Preset) => {
    setPreset(nextPreset);
    setSelectedDomain("All");
    setSelectedSubNiche("All");
    setCustomDomain("");
    setLoading(true);
    setLoadingLabel(
      nextPreset === "amazon_public" ? "Re-running on 120 real Amazon reviews" : undefined
    );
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
  }, []);

  async function handleCustomDomainSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customDomain.trim()) return;
    await runDomainDiscovery("Custom", "All", customDomain.trim());
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setLoadingLabel(`Clustering ${file.name}`);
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
      utm_content: (persona.ad_kit.ad_headlines[0] ?? "").replace(/\s+/g, "_").slice(0, 50),
      utm_term: persona.persona_name.replace(/\s+/g, "_"),
    }).toString();

    setCampaigns((prev) => [
      {
        id: `camp_${Date.now()}`,
        personaId: persona.cluster_id,
        personaName: persona.persona_name,
        headline: persona.ad_kit.ad_headlines[0] ?? "",
        utmParams,
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
    setActiveAdPersona(persona);
    setActiveUtmPersonaId(persona.cluster_id);
    setTab("storefront");
  }

  const commands: Command[] = useMemo(() => {
    const list: Command[] = STAGES.map((s) => ({
      id: `stage-${s.id}`,
      group: "Journey",
      label: `${s.num} · ${s.label}`,
      hint: s.verb,
      icon: s.icon,
      run: () => setTab(s.id),
    }));
    list.push({
      id: "domain-all",
      group: "Domains",
      label: "All domains",
      icon: Layers,
      run: () => runDomainDiscovery("All", "All"),
    });
    for (const d of domains) {
      list.push({
        id: `domain-${d.domain}`,
        group: "Domains",
        label: d.domain,
        hint: `${d.signal_count} signals`,
        icon: Layers,
        run: () => runDomainDiscovery(d.domain, "All"),
      });
      for (const sub of d.sub_niches.filter((x) => x !== "All")) {
        list.push({
          id: `sub-${d.domain}-${sub}`,
          group: "Sub-niches",
          label: `${d.domain} › ${sub}`,
          icon: Sparkles,
          run: () => runDomainDiscovery(d.domain, sub),
        });
      }
    }
    list.push(
      {
        id: "preset-d2c",
        group: "Dataset",
        label: "KartAI multi-domain (curated D2C)",
        icon: Database,
        run: () => handlePresetSwitch("d2c_curated"),
      },
      {
        id: "preset-amazon",
        group: "Dataset",
        label: "Amazon public data (120 reviews)",
        icon: Database,
        run: () => handlePresetSwitch("amazon_public"),
      },
      {
        id: "research",
        group: "Actions",
        label: "Research a product from real shopper posts…",
        icon: Radar,
        run: () => setTimeout(() => researchInputRef.current?.focus(), 20),
      },
      {
        id: "custom-niche",
        group: "Actions",
        label: "Analyze a custom niche…",
        icon: Sparkles,
        run: () => setTimeout(() => nicheInputRef.current?.focus(), 20),
      },
      {
        id: "shopify",
        group: "Actions",
        label: "Connect Shopify store…",
        icon: ShoppingBag,
        run: () => setShopifyOpen(true),
      },
      {
        id: "data-use",
        group: "Actions",
        label: "How we use data",
        icon: ShieldCheck,
        run: () => setDataUseOpen(true),
      },
      {
        id: "demo",
        group: "Actions",
        label: "Start guided demo",
        icon: Play,
        run: () => setTourStep(0),
      },
      {
        id: "upload",
        group: "Actions",
        label: "Upload signals CSV / JSON",
        icon: Upload,
        run: () => fileInputRef.current?.click(),
      }
    );
    return list;
  }, [domains, runDomainDiscovery, handlePresetSwitch]);

  if (!mounted) {
    return <div className="min-h-screen bg-ink-950" />;
  }

  const stageMeta: Record<Tab, string | null> = {
    explorer: data ? `${data.personas.length} personas · K=${data.best_k}` : null,
    areas: data?.top_sales_areas[0]?.area_name ?? null,
    marketing: data ? `${data.personas.length} ad kits` : null,
    storefront: campaigns.length
      ? `${campaigns.length} campaigns live`
      : `${(shopify?.products ?? catalog).length} SKUs${shopify ? " · Shopify" : ""}`,
  };

  const activeIdx = STAGES.findIndex((s) => s.id === tab);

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
      body: `Each dot is one post; colours are personas. K-Means tried K = 3…10 and kept K = ${data?.best_k ?? "…"} because it had the best silhouette score.`,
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
      body: "Every persona gets its own ad kit: headlines, a reel script and a WhatsApp message written from its own posts.",
      action: "Simulate an ad click",
      run: () => {
        if (!topPersona) return false;
        handleSimulateAdClick(topPersona);
      },
    },
    {
      title: "5 · Turn the click into a cart",
      body: `The shopper arrives from the “${topPersona?.persona_name ?? "persona"}” ad. The copilot reads their budget from the message and only suggests in-stock products that fit it.`,
      action: "Finish demo",
      run: () => undefined,
    },
  ];
  const contextLabel = data?.research_meta
    ? `Research › ${data.research_meta.query}`
    : preset === "amazon_public"
      ? "Amazon public data"
      : selectedDomain === "Custom"
        ? customDomain || "Custom niche"
        : selectedDomain === "All"
          ? "All domains"
          : `${selectedDomain}${selectedSubNiche !== "All" ? ` › ${selectedSubNiche}` : ""}`;

  return (
    <div className="flex min-h-screen">
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} commands={commands} />
      <ShopifyConnect open={shopifyOpen} onClose={() => setShopifyOpen(false)} onImported={connectShopify} />
      {tourStep !== null && (
        <DemoTour steps={tourSteps} step={tourStep} onStep={setTourStep} onClose={() => setTourStep(null)} />
      )}
      <DataUsePanel open={dataUseOpen} onClose={() => setDataUseOpen(false)} sources={researchSources} />
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.json"
        onChange={handleFileUpload}
        className="hidden"
      />

      {/* ───────────── Journey rail (desktop) ───────────── */}
      <aside className="sticky top-0 hidden h-screen w-[272px] shrink-0 flex-col border-r border-white/[0.05] bg-ink-900/60 px-5 py-6 backdrop-blur-md lg:flex">
        <div className="flex items-center gap-3">
          <Logo />
          <div>
            <div className="font-display text-[17px] font-semibold tracking-tight text-fog-50">
              CartPulse<span className="text-pulse-400">.ai</span>
            </div>
            <div className="text-[11px] text-fog-500">Team Knights · KartAI</div>
          </div>
        </div>

        <div className="mt-9 eyebrow">Seller journey</div>
        <nav className="relative mt-4">
          {/* rail: node centers sit at 28px + i * 62px */}
          <div className="absolute left-[15px] top-[28px] w-px bg-white/[0.07]" style={{ height: (STAGES.length - 1) * 62 }} />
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
                            : "border-white/10 bg-ink-900 text-fog-500 group-hover:border-white/25 group-hover:text-fog-200"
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

        <div className="mt-9 eyebrow">Dataset</div>
        <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.06] bg-ink-950/60 p-1 text-[11.5px] font-semibold">
          {(
            [
              ["d2c_curated", "KartAI D2C"],
              ["amazon_public", "Amazon"],
            ] as [Preset, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => handlePresetSwitch(id)}
              disabled={loading}
              className={`rounded-lg px-2 py-1.5 transition ${
                preset === id ? "bg-white/[0.08] text-fog-50" : "text-fog-500 hover:text-fog-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={loading}
          className="btn-ghost mt-2 w-full text-xs"
        >
          <Upload className="h-3.5 w-3.5" />
          Upload signals
        </button>

        <div className="mt-6 eyebrow">Your store</div>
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
          <div className="panel p-3.5">
            <div className="flex items-center gap-2 text-[11px] font-semibold text-fog-200">
              <LiveDot color={error ? "#f04545" : "#d0ff4f"} />
              {error ? "Pipeline offline" : loading ? "Pipeline running" : "Pipeline healthy"}
            </div>
            <PulseLine width={220} height={28} beats={3} className="mt-2 h-7 w-full" animate={!error} />
            {data && (
              <div className="mt-2 space-y-0.5 font-mono text-[10px] leading-relaxed text-fog-600">
                <div className="truncate">{data.embedding_backend}</div>
                <div className="truncate">{data.naming_backend}</div>
              </div>
            )}
          </div>
          <button
            onClick={() => setDataUseOpen(true)}
            className="mt-2 inline-flex w-full items-center justify-center gap-1.5 text-[11px] text-fog-500 hover:text-fog-50"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-good" />
            How we use data
          </button>
        </div>
      </aside>

      {/* ───────────── Main column ───────────── */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-white/[0.05] bg-ink-950/75 backdrop-blur-xl">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-8">
            <div className="flex items-center gap-2.5 lg:hidden">
              <Logo size={30} />
              <span className="font-display font-semibold text-fog-50">CartPulse</span>
            </div>
            <div className="hidden min-w-0 items-center gap-2 text-sm lg:flex">
              <span className="text-fog-500">Market</span>
              <span className="text-fog-600">/</span>
              <span className="truncate font-medium text-fog-50">{contextLabel}</span>
              <span className="text-fog-600">/</span>
              <span className="text-fog-400">{STAGES[activeIdx].label}</span>
            </div>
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
                onClick={() => setPaletteOpen(true)}
                className="btn-ghost hidden h-9 gap-3 pr-2 text-xs text-fog-400 sm:inline-flex"
              >
                <span>Search or jump…</span>
                <kbd className="flex items-center gap-0.5 rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[10px] text-fog-400">
                  <CommandIcon className="h-2.5 w-2.5" />K
                </kbd>
              </button>
              <button
                onClick={loadInitial}
                disabled={loading}
                aria-label="Refresh"
                className="btn-ghost h-9 w-9 p-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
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
                  s.id === tab ? "bg-pulse-400 text-ink-950" : "bg-white/[0.04] text-fog-400"
                }`}
              >
                <span className="font-mono text-[10px] opacity-70">{s.num}</span>
                {s.label}
              </button>
            ))}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 space-y-6 px-4 py-6 sm:px-8 sm:py-8">
          <ResearchBar
            live={researchLive}
            sources={researchSources}
            loading={loading}
            onResearch={runProductResearch}
            inputRef={researchInputRef}
          />

          {/* ── Market selector ── */}
          {preset === "d2c_curated" ? (
            <section className="panel relative overflow-hidden p-5">
              <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-pulse-400/[0.06] blur-3xl" />
              <div className="relative flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
                <div className="min-w-0">
                  <div className="eyebrow">Step 0 · Choose your market</div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <DomainChip
                      active={selectedDomain === "All"}
                      disabled={loading}
                      onClick={() => {
                        setCustomDomain("");
                        runDomainDiscovery("All", "All");
                      }}
                    >
                      All domains
                    </DomainChip>
                    {domains.map((d) => (
                      <DomainChip
                        key={d.domain}
                        active={selectedDomain === d.domain}
                        disabled={loading}
                        count={d.signal_count}
                        onClick={() => {
                          setCustomDomain("");
                          runDomainDiscovery(d.domain, "All");
                        }}
                      >
                        {d.domain}
                      </DomainChip>
                    ))}
                  </div>
                  {availableSubNiches.length > 0 && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 font-mono text-[10.5px] text-fog-600">└ niche</span>
                      {["All", ...availableSubNiches].map((sub) => (
                        <button
                          key={sub}
                          onClick={() => runDomainDiscovery(selectedDomain, sub)}
                          disabled={loading}
                          className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                            selectedSubNiche === sub
                              ? "bg-white/[0.1] text-fog-50 ring-1 ring-white/15"
                              : "text-fog-400 hover:bg-white/[0.04] hover:text-fog-200"
                          }`}
                        >
                          {sub === "All" ? `All ${selectedDomain}` : sub}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <form onSubmit={handleCustomDomainSubmit} className="w-full xl:w-[380px]">
                  <label className="eyebrow" htmlFor="niche">
                    Or describe any niche
                  </label>
                  <div className="mt-2 flex items-center gap-2 rounded-xl border border-white/[0.08] bg-ink-950/70 p-1.5 pl-3 transition focus-within:border-pulse-400/50 focus-within:ring-4 focus-within:ring-pulse-400/10">
                    <span className="font-mono text-sm text-pulse-400">›</span>
                    <input
                      id="niche"
                      ref={nicheInputRef}
                      type="text"
                      value={customDomain}
                      onChange={(e) => setCustomDomain(e.target.value)}
                      placeholder="pet grooming, herbal tea, cricket gear…"
                      className="min-w-0 flex-1 bg-transparent text-sm text-fog-50 placeholder:text-fog-600 outline-none"
                    />
                    <button
                      type="submit"
                      disabled={loading || !customDomain.trim()}
                      className="btn-primary h-8 px-3 text-xs"
                    >
                      Analyze
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </form>
              </div>
            </section>
          ) : (
            <section className="panel flex flex-wrap items-center justify-between gap-3 p-5">
              <div>
                <div className="eyebrow">Generalization check</div>
                <p className="mt-1.5 text-sm text-fog-200">
                  Same pipeline, real data:{" "}
                  <span className="text-fog-50">120 public Amazon reviews</span> and{" "}
                  <span className="text-fog-50">80 retail SKUs</span>.
                </p>
              </div>
              <button onClick={() => handlePresetSwitch("d2c_curated")} className="btn-ghost text-xs">
                Back to KartAI D2C
              </button>
            </section>
          )}

          {error && (
            <div className="flex items-start gap-3 rounded-2xl border border-bad/30 bg-bad/[0.07] p-4 text-sm">
              <span className="mt-1">
                <LiveDot color="#f04545" />
              </span>
              <div>
                <div className="font-semibold text-fog-50">Couldn&apos;t reach the pipeline</div>
                <div className="mt-0.5 text-fog-400">{error}</div>
                <div className="mt-1 text-xs text-fog-500">
                  Locally, start FastAPI on{" "}
                  <code className="font-mono text-fog-200">127.0.0.1:8000</code> or set{" "}
                  <code className="font-mono text-fog-200">NEXT_PUBLIC_API_URL</code>. On Vercel the
                  built-in <code className="font-mono text-fog-200">/api</code> routes are used.
                </div>
              </div>
            </div>
          )}

          {loading ? (
            <PipelineLoader key={loadingLabel ?? "init"} label={loadingLabel} variant={loadingVariant} sources={researchSources} />
          ) : data ? (
            <div key={`${tab}-${data.active_domain}-${data.active_sub_niche}`} className="animate-fade-up">
              {tab === "explorer" && (
                <PersonaExplorer data={data} importedCatalog={shopify?.products ?? null} />
              )}
              {tab === "areas" && <SalesAreasPanel data={data} />}
              {tab === "marketing" && (
                <MarketingHub
                  data={data}
                  onSimulateAdClick={handleSimulateAdClick}
                  onLaunchCampaign={handleLaunchCampaign}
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
                  campaigns={campaigns}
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
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 text-fog-400 transition group-hover:border-pulse-400 group-hover:bg-pulse-400 group-hover:text-ink-950">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </button>
              )}
            </div>
          ) : null}
        </main>

        <footer className="border-t border-white/[0.05] px-4 py-5 text-[11px] text-fog-600 sm:px-8">
          Shopper signals, DMs, ad clicks, regional baselines and demo checkouts are simulated for the
          Code to Cart hackathon. The Amazon preset uses real public reviews.
        </footer>
      </div>
    </div>
  );
}

function DomainChip({
  active,
  disabled,
  count,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  count?: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition disabled:opacity-50 ${
        active
          ? "border-pulse-400/60 bg-pulse-400/10 text-pulse-300"
          : "border-white/[0.07] bg-white/[0.02] text-fog-200 hover:border-white/20 hover:bg-white/[0.05]"
      }`}
    >
      {children}
      {count !== undefined && (
        <span className={`font-mono text-[10.5px] ${active ? "text-pulse-400/80" : "text-fog-500"}`}>
          {count}
        </span>
      )}
    </button>
  );
}
