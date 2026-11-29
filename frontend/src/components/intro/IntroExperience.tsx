"use client";

import React, { useRef, useState } from "react";
import Link from "next/link";
import {
  motion,
  MotionValue,
  useMotionTemplate,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import { ArrowRight, ChevronDown, CirclePlay } from "lucide-react";
import { LogoMark } from "../ui";
import {
  JourneySegment,
  SCENES,
  SceneId,
  WORLD,
  cameraKeyframes,
  focusRange,
  journeySegments,
  localRange,
  sceneTime,
} from "./camera";
import { SCENE_COMPONENTS, SceneProps } from "./scenes";

const CONTENT_SCENES = SCENES.filter((s) => s.id !== "overview") as (typeof SCENES[number] & {
  id: Exclude<SceneId, "overview">;
})[];
/** Scroll length per scene, in viewport heights. */
const VH_PER_SCENE = 150;

/** Soft colour pools across the world, so the glass has something to blur. */
const BLOBS = [
  { x: 40, y: 30, r: 55, c: "rgba(208,255,79,0.22)" },
  { x: 170, y: 140, r: 60, c: "rgba(51,140,237,0.25)" },
  { x: 260, y: 40, r: 55, c: "rgba(147,112,250,0.24)" },
  { x: 360, y: 160, r: 60, c: "rgba(34,197,94,0.18)" },
  { x: 240, y: 260, r: 60, c: "rgba(236,72,153,0.2)" },
  { x: 140, y: 260, r: 55, c: "rgba(245,179,1,0.18)" },
  { x: 40, y: 160, r: 55, c: "rgba(51,140,237,0.2)" },
  { x: 330, y: 50, r: 45, c: "rgba(208,255,79,0.12)" },
  { x: 60, y: 260, r: 45, c: "rgba(147,112,250,0.14)" },
  { x: 350, y: 270, r: 45, c: "rgba(51,140,237,0.14)" },
];

function SceneSlot({ index, progress, reduced }: { index: number; progress: MotionValue<number>; reduced: boolean }) {
  const sc = CONTENT_SCENES[index];
  const f = focusRange(index);
  const focus = useTransform(progress, f.input, f.output);
  const local = useTransform(progress, localRange(index), [0, 1]);
  const still = useMotionValue(1);
  const stillLocal = useMotionValue(0.6);
  const Scene = SCENE_COMPONENTS[sc.id] as React.ComponentType<SceneProps>;
  if (reduced) {
    return (
      <section aria-label={sc.label} className="relative min-h-screen py-16">
        <Scene focus={still} local={stillLocal} />
      </section>
    );
  }
  return (
    <section
      aria-label={sc.label}
      className="absolute h-screen w-screen"
      style={{ left: `${sc.cx - 50}vw`, top: `${sc.cy - 50}vh` }}
    >
      <Scene focus={focus} local={local} />
    </section>
  );
}

function JourneyPiece({ seg, progress }: { seg: JourneySegment; progress: MotionValue<number> }) {
  const draw = useTransform(progress, [seg.start, seg.end], [0, 1]);
  return (
    <svg
      className="pointer-events-none absolute"
      style={{ left: `${seg.x}vw`, top: `${seg.y}vh`, width: `${seg.w}vw`, height: `${seg.h}vh` }}
      viewBox={`0 0 ${seg.w} ${seg.h}`}
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
    >
      <path d={seg.d} stroke="rgba(255,255,255,0.1)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="4 8" />
      {/* Glow = a wide faint stroke under the line (cheaper than a blur filter). */}
      <motion.path d={seg.d} stroke="rgba(208,255,79,0.25)" strokeWidth={10} strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ pathLength: draw }} />
      <motion.path d={seg.d} stroke="#d0ff4f" strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" style={{ pathLength: draw }} />
    </svg>
  );
}

function ProgressDots({ active, onJump }: { active: number; onJump: (i: number) => void }) {
  return (
    <nav aria-label="Intro sections" className="glass flex items-center gap-1 rounded-full px-2 py-1.5">
      {SCENES.map((s, i) => (
        <button
          key={s.id}
          onClick={() => onJump(i)}
          aria-label={s.label}
          aria-current={active === i ? "step" : undefined}
          className="group relative flex h-6 items-center px-1"
        >
          <span
            className={`block h-1.5 rounded-full transition-all duration-300 ${
              active === i ? "w-6 bg-pulse-400" : "w-1.5 bg-white/30 group-hover:bg-white/60"
            }`}
          />
          <span className="pointer-events-none absolute bottom-8 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-ink-900/90 px-2 py-1 text-[11px] text-fog-200 group-hover:block">
            {s.label}
          </span>
        </button>
      ))}
    </nav>
  );
}

export default function IntroExperience() {
  const reduced = Boolean(useReducedMotion());
  const containerRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: containerRef, offset: ["start start", "end end"] });
  const progress = useSpring(scrollYProgress, { stiffness: 80, damping: 22, mass: 0.45 });

  const kf = cameraKeyframes();
  const camX = useTransform(progress, kf.input, kf.x);
  const camY = useTransform(progress, kf.input, kf.y);
  const camS = useTransform(progress, kf.input, kf.s);
  // Put the camera's target point at the centre of the screen, then zoom around it.
  const worldTransform = useMotionTemplate`translate3d(50vw, 50vh, 0) scale(${camS}) translate3d(${camX}vw, ${camY}vh, 0)`;

  const hintOpacity = useTransform(progress, [0, 0.03], [1, 0]);
  const ctaOpacity = useTransform(progress, [0.9, 0.98], [0, 1]);
  const ctaY = useTransform(progress, [0.9, 0.98], [40, 0]);

  const [active, setActive] = useState(0);
  const [ctaLive, setCtaLive] = useState(false);
  const [ctaShown, setCtaShown] = useState(false);
  useMotionValueEvent(progress, "change", (v) => {
    setActive(Math.round(v * (SCENES.length - 1)));
    setCtaLive(v > 0.93);
    setCtaShown(v > 0.88);
  });

  function jumpTo(i: number) {
    const el = containerRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const range = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + sceneTime(i) * range, behavior: "smooth" });
  }

  const header = (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between p-4 sm:p-6">
      <Link href="/" className="glass pointer-events-auto flex items-center gap-2.5 rounded-full py-1.5 pl-1.5 pr-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0b0c10]">
          <LogoMark className="h-5 w-5" />
        </span>
        <span className="font-display text-sm font-semibold text-fog-50">
          CartPulse<span className="text-pulse-400">.ai</span>
        </span>
      </Link>
      <Link
        href="/app"
        className="glass pointer-events-auto inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-fog-50 hover:text-pulse-300"
      >
        Skip intro <ArrowRight className="h-4 w-4" />
      </Link>
    </header>
  );

  const cta = (
    <div className="mx-auto max-w-xl text-center">
      <h2 className="font-display text-3xl font-semibold tracking-tight text-fog-50 sm:text-5xl">
        Ready? <span className="text-pulse-400">Start with your product.</span>
      </h2>
      <p className="mt-3 text-sm text-fog-200 sm:text-base">
        Type what you sell and see your buyers in about a minute. No sign-up needed.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/app" className="btn-primary h-12 px-6 text-base">
          Open CartPulse <ArrowRight className="h-4 w-4" />
        </Link>
        <Link href="/app?demo=1" className="glass inline-flex h-12 items-center gap-2 rounded-xl px-5 text-base font-semibold text-fog-50 hover:text-pulse-300">
          <CirclePlay className="h-4 w-4" /> Watch the guided demo
        </Link>
      </div>
    </div>
  );

  // Calm version for people who turn off motion: the same scenes, stacked.
  if (reduced) {
    return (
      <div className="relative min-h-screen overflow-x-hidden bg-ink-950">
        {header}
        {CONTENT_SCENES.map((_, i) => (
          <SceneSlot key={i} index={i} progress={progress} reduced />
        ))}
        <section className="flex min-h-[70vh] items-center justify-center px-5 pb-20">{cta}</section>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative bg-ink-950" style={{ height: `${SCENES.length * VH_PER_SCENE}vh` }}>
      {header}
      <div className="sticky top-0 h-screen w-full overflow-hidden">
        <div className="dot-grid pointer-events-none absolute inset-0 opacity-30" />
        <motion.div
          className="absolute left-0 top-0 will-change-transform"
          style={{ width: `${WORLD.w}vw`, height: `${WORLD.h}vh`, transform: worldTransform, transformOrigin: "0 0" }}
        >
          {/* Background: colour pools and a faint dot grid across the whole world. */}
          {BLOBS.map((b, i) => (
            <div
              key={i}
              className="pointer-events-none absolute rounded-full"
              style={{
                left: `${b.x - b.r}vw`,
                top: `${b.y - b.r}vh`,
                width: `${b.r * 2}vw`,
                height: `${b.r * 2}vh`,
                background: `radial-gradient(closest-side, ${b.c}, transparent)`,
              }}
            />
          ))}

          {/* The journey line: one small piece per gap, drawn as the camera flies through it. */}
          {journeySegments().map((seg, i) => (
            <JourneyPiece key={i} seg={seg} progress={progress} />
          ))}

          {CONTENT_SCENES.map((_, i) => (
            <SceneSlot key={i} index={i} progress={progress} reduced={false} />
          ))}
        </motion.div>

        {/* Scroll hint on the first screen. */}
        <motion.div
          style={{ opacity: hintOpacity }}
          className="pointer-events-none absolute inset-x-0 bottom-20 flex flex-col items-center gap-1 text-xs text-fog-400"
        >
          Scroll to take the tour
          <ChevronDown className="h-5 w-5 animate-bounce text-pulse-400" />
        </motion.div>

        {/* Final call to action over the zoomed-out journey map. */}
        <motion.div
          style={{ opacity: ctaOpacity, y: ctaY }}
          className={`absolute inset-0 flex items-center justify-center px-5 ${ctaLive ? "" : "pointer-events-none"} ${
            ctaShown ? "" : "invisible"
          }`}
          aria-hidden={!ctaLive}
        >
          <div className="glass rounded-3xl px-6 py-8 sm:px-12 sm:py-10">{cta}</div>
        </motion.div>

        <div className="absolute inset-x-0 bottom-5 flex justify-center">
          <ProgressDots active={active} onJump={jumpTo} />
        </div>
      </div>
    </div>
  );
}
