import type { Metadata } from "next";
import { redirect } from "next/navigation";
import IntroExperience from "@/components/intro/IntroExperience";

export const metadata: Metadata = {
  title: "CartPulse AI | Know who buys, say the right thing, sell more",
  description:
    "A simple guide for small online sellers: find your buyers, where they live, what to say to them, and turn ad clicks into carts.",
};

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function Home({ searchParams }: { searchParams: Search }) {
  // Ad links sent before the app moved to /app (e.g. Telegram "Shop" buttons) still work.
  const params = await searchParams;
  if (params.ad_persona || params.tab) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (typeof v === "string") qs.set(k, v);
    }
    redirect(`/app?${qs.toString()}`);
  }
  return <IntroExperience />;
}
