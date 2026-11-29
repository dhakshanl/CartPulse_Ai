"use client";

import React from "react";
import { motion, MotionValue, useTransform } from "motion/react";
import {
  CircleHelp,
  EyeOff,
  HandHeart,
  MapPin,
  Megaphone,
  Send,
  ServerOff,
  ShoppingCart,
  Sparkles,
  Store,
  Users,
} from "lucide-react";
import { LogoMark } from "../ui";

export type SceneProps = {
  /** 0 → 1 as the camera arrives; 1 → 0 as it leaves. */
  focus: MotionValue<number>;
  /** 0 → 1 while the camera rests on this scene (drives zooms inside snapshots). */
  local: MotionValue<number>;
};

/* ───────────── small building blocks ───────────── */

function Rise({
  focus,
  delay = 0,
  className = "",
  children,
  from = 40,
}: {
  focus: MotionValue<number>;
  delay?: number;
  className?: string;
  children: React.ReactNode;
  from?: number;
}) {
  // Staggered entrance: later items wait for more focus before appearing.
  const start = Math.min(0.85, 0.25 + delay);
  const opacity = useTransform(focus, [start, Math.min(1, start + 0.35)], [0, 1]);
  const y = useTransform(focus, [start, 1], [from, 0]);
  return (
    <motion.div style={{ opacity, y }} className={className}>
      {children}
    </motion.div>
  );
}

function Eyebrow({ icon: Icon, children }: { icon: typeof Users; children: React.ReactNode }) {
  return (
    <span className="glass-lite inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-pulse-300">
      <Icon className="h-3.5 w-3.5" />
      {children}
    </span>
  );
}

function SceneShell({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`mx-auto flex h-full w-full max-w-6xl items-center px-5 sm:px-10 ${className}`}>{children}</div>
  );
}

type Callout = { text: string; x: number; y: number; at: number };

/**
 * A real screenshot of the app in a glass-lite browser window. While the camera rests on the
 * scene it zooms into `focusPoint`, and plain-language callouts appear on top.
 */
function Snapshot({
  src,
  alt,
  focusPoint,
  callouts,
  focus,
  local,
  tilt = 10,
  zoom = 1.9,
  children,
}: {
  src: string;
  alt: string;
  focusPoint: [number, number];
  callouts: Callout[];
  focus: MotionValue<number>;
  local: MotionValue<number>;
  tilt?: number;
  zoom?: number;
  children?: React.ReactNode;
}) {
  const scale = useTransform(focus, [0, 1], [0.78, 1]);
  const rotateY = useTransform(focus, [0, 1], [tilt, 0]);
  const rotateX = useTransform(focus, [0, 1], [8, 0]);
  // Zoom in during the first half of the stop, so the close-up is there while the reader looks.
  const imgScale = useTransform(local, [0, 0.12, 0.48, 1], [1, 1, zoom, zoom]);
  return (
    <motion.div style={{ scale, rotateY, rotateX, transformPerspective: 1400 }} className="relative w-full">
      <div className="glass-lite overflow-hidden rounded-2xl p-1.5 sm:rounded-3xl sm:p-2">
        <div className="flex items-center gap-1.5 px-2 pb-1.5 pt-0.5 sm:pb-2">
          <span className="h-2 w-2 rounded-full bg-[#ff5f57]" />
          <span className="h-2 w-2 rounded-full bg-[#febc2e]" />
          <span className="h-2 w-2 rounded-full bg-[#28c840]" />
          <span className="ml-2 truncate rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-fog-400">
            cartpulse.ai/app
          </span>
        </div>
        <div className="relative aspect-[16/10] overflow-hidden rounded-xl bg-ink-950">
          <motion.img
            src={src}
            alt={alt}
            draggable={false}
            loading="eager"
            decoding="async"
            style={{ scale: imgScale, transformOrigin: `${focusPoint[0]}% ${focusPoint[1]}%` }}
            className="h-full w-full select-none object-cover object-top"
          />
          {callouts.map((c) => (
            <CalloutPill key={c.text} c={c} local={local} />
          ))}
        </div>
      </div>
      {children}
    </motion.div>
  );
}

function CalloutPill({ c, local }: { c: Callout; local: MotionValue<number> }) {
  const opacity = useTransform(local, [c.at, c.at + 0.12], [0, 1]);
  const scale = useTransform(local, [c.at, c.at + 0.12], [0.8, 1]);
  return (
    <motion.div
      style={{ opacity, scale, left: `${c.x}%`, top: `${c.y}%` }}
      className="absolute z-10 -translate-x-1/2 -translate-y-1/2"
    >
      <div className="flex items-center gap-2 whitespace-nowrap rounded-full border border-pulse-400/40 bg-ink-950/90 px-3 py-1.5 text-[11px] font-semibold text-fog-50 shadow-[0_8px_30px_-6px_rgba(0,0,0,0.8)] sm:text-xs">
        <span className="relative flex h-2 w-2">
          <span className="absolute inset-0 animate-pulse-ring rounded-full bg-pulse-400" />
          <span className="relative h-2 w-2 rounded-full bg-pulse-400" />
        </span>
        {c.text}
      </div>
    </motion.div>
  );
}

function StepText({
  focus,
  icon,
  step,
  title,
  accent,
  body,
  points,
}: {
  focus: MotionValue<number>;
  icon: typeof Users;
  step: string;
  title: string;
  accent: string;
  body: string;
  points: string[];
}) {
  return (
    <div className="max-w-md">
      <Rise focus={focus}>
        <Eyebrow icon={icon}>{step}</Eyebrow>
      </Rise>
      <Rise focus={focus} delay={0.08}>
        <h2 className="mt-4 font-display text-3xl font-semibold leading-[1.05] tracking-tight text-fog-50 sm:text-5xl">
          {title} <span className="text-pulse-400">{accent}</span>
        </h2>
      </Rise>
      <Rise focus={focus} delay={0.16}>
        <p className="mt-4 text-sm leading-relaxed text-fog-200 sm:text-base">{body}</p>
      </Rise>
      <ul className="mt-5 space-y-2">
        {points.map((pt, i) => (
          <Rise key={pt} focus={focus} delay={0.22 + i * 0.06} from={24}>
            <li className="flex items-start gap-2.5 text-sm text-fog-200">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-pulse-400" />
              {pt}
            </li>
          </Rise>
        ))}
      </ul>
    </div>
  );
}

function StepLayout({ reverse = false, text, visual }: { reverse?: boolean; text: React.ReactNode; visual: React.ReactNode }) {
  return (
    <SceneShell>
      <div
        className={`grid w-full items-center gap-6 sm:gap-10 ${
          reverse ? "lg:grid-cols-[1.2fr_0.8fr] lg:[&>*:first-child]:order-2" : "lg:grid-cols-[0.8fr_1.2fr]"
        }`}
      >
        {text}
        <div className="[perspective:1400px]">{visual}</div>
      </div>
    </SceneShell>
  );
}

/* ───────────── scenes ───────────── */

export function HeroScene({ focus }: SceneProps) {
  const logoScale = useTransform(focus, [0, 1], [0.6, 1]);
  const logoRotate = useTransform(focus, [0, 1], [-12, 0]);
  const chips = ["No tech skills needed", "Made for Indian online sellers", "Works with your Shopify store"];
  return (
    <SceneShell className="justify-center text-center">
      <div className="flex flex-col items-center">
        <motion.div style={{ scale: logoScale, rotate: logoRotate }} className="relative">
          <div className="absolute inset-0 -z-10 rounded-[2rem] bg-pulse-400/25 blur-3xl" />
          <div className="glass-lite flex h-28 w-28 items-center justify-center rounded-[2rem] sm:h-36 sm:w-36">
            <LogoMark className="h-[70%] w-[70%]" />
          </div>
        </motion.div>
        <Rise focus={focus} delay={0.05}>
          <p className="mt-7 text-xs font-semibold uppercase tracking-[0.28em] text-pulse-300">CartPulse · for small online sellers</p>
        </Rise>
        <Rise focus={focus} delay={0.1}>
          <h1 className="mt-4 max-w-4xl font-display text-4xl font-semibold leading-[1.02] tracking-tight text-fog-50 sm:text-7xl">
            Know who buys. <span className="text-pulse-400">Say the right thing.</span> Sell more.
          </h1>
        </Rise>
        <Rise focus={focus} delay={0.18}>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-fog-200 sm:text-lg">
            CartPulse reads what real shoppers say online, sorts them into types of buyers, and helps you reach each one
            with the right message. In four simple steps.
          </p>
        </Rise>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          {chips.map((c, i) => (
            <Rise key={c} focus={focus} delay={0.24 + i * 0.05} from={20}>
              <span className="glass-lite inline-block rounded-full px-3.5 py-1.5 text-xs text-fog-200">{c}</span>
            </Rise>
          ))}
        </div>
      </div>
    </SceneShell>
  );
}

export function ProblemScene({ focus }: SceneProps) {
  const questions = [
    { q: "Who actually buys my product?", x: "-8%", y: "-6%", d: 0 },
    { q: "Which cities should I advertise in?", x: "22%", y: "4%", d: 0.06 },
    { q: "What should my ad even say?", x: "-14%", y: "8%", d: 0.12 },
    { q: "Why do people visit but not buy?", x: "18%", y: "-4%", d: 0.18 },
  ];
  return (
    <SceneShell className="justify-center">
      <div className="grid w-full items-center gap-10 lg:grid-cols-2">
        <div>
          <Rise focus={focus}>
            <Eyebrow icon={CircleHelp}>The problem</Eyebrow>
          </Rise>
          <Rise focus={focus} delay={0.08}>
            <h2 className="mt-4 font-display text-3xl font-semibold leading-[1.05] tracking-tight text-fog-50 sm:text-6xl">
              You made something great. <span className="text-pulse-400">Now what?</span>
            </h2>
          </Rise>
          <Rise focus={focus} delay={0.16}>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-fog-200">
              Big brands pay agencies to answer these questions. Most small sellers just guess, and spend money on ads
              that the wrong people see.
            </p>
          </Rise>
          <Rise focus={focus} delay={0.24}>
            <p className="mt-4 max-w-lg text-base font-semibold text-fog-50">
              CartPulse answers them for you, using what shoppers are already saying.
            </p>
          </Rise>
        </div>
        <div className="relative flex flex-col gap-3">
          {questions.map((b) => (
            <FloatingQuestion key={b.q} focus={focus} {...b} />
          ))}
        </div>
      </div>
    </SceneShell>
  );
}

function FloatingQuestion({ focus, q, x, y, d }: { focus: MotionValue<number>; q: string; x: string; y: string; d: number }) {
  const opacity = useTransform(focus, [0.3 + d, 0.7 + d], [0, 1]);
  const tx = useTransform(focus, [0, 1], [x, "0%"]);
  const ty = useTransform(focus, [0, 1], [y, "0%"]);
  return (
    <motion.div style={{ opacity, x: tx, y: ty }} className="glass-lite flex items-center gap-3 rounded-2xl px-5 py-4 sm:py-5">
      <CircleHelp className="h-5 w-5 shrink-0 text-pulse-400" />
      <span className="text-base font-medium text-fog-50 sm:text-lg">{q}</span>
    </motion.div>
  );
}

export function PersonasScene({ focus, local }: SceneProps) {
  return (
    <StepLayout
      text={
        <StepText
          focus={focus}
          icon={Users}
          step="Step 1 · Personas"
          title="Meet your"
          accent="buyers."
          body="Type your product, like “gel sunscreen”. CartPulse reads public YouTube comments about it, removes names and links, and groups shoppers who want the same thing."
          points={[
            "Each group is a persona: a type of buyer with the same need.",
            "See what bothers them and what makes them buy.",
            "Bigger % means more shoppers like that.",
          ]}
        />
      }
      visual={
        <Snapshot
          src="/intro/personas.jpg"
          alt="CartPulse Personas page showing eight buyer groups"
          focusPoint={[62, 56]}
          zoom={1.85}
          focus={focus}
          local={local}
          callouts={[
            { text: "Each card = one type of buyer", x: 28, y: 9, at: 0.34 },
            { text: "% = how many shoppers are like this", x: 68, y: 91, at: 0.44 },
          ]}
        />
      }
    />
  );
}

export function PlacesScene({ focus, local }: SceneProps) {
  return (
    <StepLayout
      reverse
      text={
        <StepText
          focus={focus}
          icon={MapPin}
          step="Step 2 · Places"
          title="Find where they"
          accent="live."
          body="See which cities and regions talk about your product the most, so your ad money goes where buyers actually are."
          points={[
            "Regions ranked from best to worst bet.",
            "A suggested split of your ad budget.",
            "The best channel for each place: Reels, Google or WhatsApp.",
          ]}
        />
      }
      visual={
        <Snapshot
          src="/intro/places.jpg"
          alt="CartPulse Places page with a ranked list of regions and budget split"
          focusPoint={[60, 32]}
          zoom={1.7}
          tilt={-10}
          focus={focus}
          local={local}
          callouts={[
            { text: "Split your ad money like this", x: 32, y: 9, at: 0.34 },
            { text: "Your best city, ranked #1", x: 66, y: 91, at: 0.44 },
          ]}
        />
      }
    />
  );
}

export function PitchScene({ focus, local }: SceneProps) {
  const phoneY = useTransform(local, [0.3, 0.55], [120, 0]);
  const phoneOpacity = useTransform(local, [0.3, 0.48], [0, 1]);
  return (
    <StepLayout
      text={
        <StepText
          focus={focus}
          icon={Megaphone}
          step="Step 3 · Pitch"
          title="Ads written for"
          accent="each buyer."
          body="Every persona gets its own ready-to-use ad: the words, an Instagram Reel idea and a WhatsApp message, written from what those shoppers said."
          points={[
            "Copy it, download it, or send it to your phone to see it for real.",
            "Keywords to target and words to avoid.",
            "One click shows what happens when someone taps the ad.",
          ]}
        />
      }
      visual={
        <Snapshot
          src="/intro/pitch.jpg"
          alt="CartPulse Pitch page with a persona's ad preview"
          focusPoint={[76, 56]}
          zoom={1.75}
          focus={focus}
          local={local}
          callouts={[{ text: "The ad, as shoppers will see it", x: 66, y: 9, at: 0.36 }]}
        >
          <motion.div
            style={{ y: phoneY, opacity: phoneOpacity }}
            className="glass-lite absolute -bottom-8 -right-2 w-48 rounded-[1.6rem] p-2.5 sm:-right-8 sm:w-56"
          >
            <div className="rounded-[1.2rem] bg-[#0e1621] p-3">
              <div className="flex items-center gap-2 text-[11px] text-fog-200">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#2aabee]">
                  <Send className="h-3 w-3 text-white" />
                </span>
                CartPulse bot
              </div>
              <div className="mt-2.5 rounded-xl rounded-tl-sm bg-[#182533] p-2.5 text-[11px] leading-snug text-fog-50">
                📣 Stop Post-Lunch Bloating in 10 Days
                <div className="mt-1 text-fog-400">🛍 GutBloom Probiotic · ₹899</div>
              </div>
              <div className="mt-1.5 rounded-lg bg-[#2b5278] py-1.5 text-center text-[11px] font-semibold text-white">
                🛒 Shop with the AI copilot
              </div>
            </div>
          </motion.div>
        </Snapshot>
      }
    />
  );
}

export function PurchaseScene({ focus, local }: SceneProps) {
  return (
    <StepLayout
      reverse
      text={
        <StepText
          focus={focus}
          icon={ShoppingCart}
          step="Step 4 · Sell"
          title="Turn clicks into"
          accent="carts."
          body="When someone taps your ad, a shopping assistant welcomes them, understands what they want and how much they can spend, and fills their cart."
          points={[
            "Only suggests products you have in stock.",
            "Reads budgets like “under ₹2000” and never goes over.",
            "Knows which ad they came from, so it starts the right conversation.",
          ]}
        />
      }
      visual={
        <Snapshot
          src="/intro/purchase.jpg"
          alt="CartPulse shopping copilot suggesting an in-stock bundle"
          focusPoint={[34, 70]}
          zoom={1.8}
          tilt={-10}
          focus={focus}
          local={local}
          callouts={[
            { text: "Knows which ad they tapped", x: 30, y: 9, at: 0.34 },
            { text: "A ready-made cart, within budget", x: 34, y: 91, at: 0.44 },
          ]}
        />
      }
    />
  );
}

export function TrustScene({ focus }: SceneProps) {
  const tiles = [
    { icon: EyeOff, title: "Names stay private", body: "Usernames, links, emails and phone numbers are removed before anything is analysed." },
    { icon: ServerOff, title: "Nothing stored", body: "Results stay in your browser. Our server keeps no copy of your research." },
    { icon: Store, title: "Your store, read-only", body: "Connecting Shopify only reads your public products. Nothing is changed." },
    { icon: HandHeart, title: "No spam", body: "Messages only reach people who choose to get them, like tapping Start on Telegram." },
  ];
  return (
    <SceneShell className="justify-center">
      <div className="w-full">
        <div className="mx-auto max-w-2xl text-center">
          <Rise focus={focus}>
            <Eyebrow icon={Sparkles}>Built to be fair</Eyebrow>
          </Rise>
          <Rise focus={focus} delay={0.08}>
            <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-fog-50 sm:text-5xl">
              Smart about shoppers. <span className="text-pulse-400">Respectful of people.</span>
            </h2>
          </Rise>
        </div>
        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {tiles.map((t, i) => (
            <Rise key={t.title} focus={focus} delay={0.14 + i * 0.07}>
              <div className="glass-lite h-full rounded-2xl p-5">
                <t.icon className="h-5 w-5 text-pulse-400" />
                <div className="mt-3 font-display text-lg font-semibold text-fog-50">{t.title}</div>
                <p className="mt-1.5 text-sm leading-relaxed text-fog-400">{t.body}</p>
              </div>
            </Rise>
          ))}
        </div>
      </div>
    </SceneShell>
  );
}

export const SCENE_COMPONENTS = {
  hero: HeroScene,
  problem: ProblemScene,
  personas: PersonasScene,
  places: PlacesScene,
  pitch: PitchScene,
  purchase: PurchaseScene,
  trust: TrustScene,
} as const;
