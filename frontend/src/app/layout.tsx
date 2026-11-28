import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CartPulse AI | Customer Discovery & Ad-to-Cart Copilot",
  description:
    "Embeddings -> UMAP -> K-Means (Silhouette) -> GMM Soft Membership -> Gemini Naming & Storefront Copilot",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta name="darkreader-lock" />
      </head>
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
