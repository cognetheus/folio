import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk, Literata } from "next/font/google";
import { ToastProvider } from "@/components/toast";
import "./globals.css";

const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin"],
  display: "swap",
});

const literata = Literata({
  variable: "--font-literata",
  subsets: ["latin"],
  display: "swap",
});

const siteUrl = process.env.SITE_URL ?? "https://folio.cognetheus.dev";
const description = "Create, edit, import and share documents. Developed by Cognetheus.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Folio — Shared documents", template: "%s · Folio" },
  description,
  applicationName: "Folio",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon.ico" },
    ],
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
  openGraph: {
    type: "website",
    url: "/",
    siteName: "Folio",
    title: "Folio — Shared documents",
    description,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Folio: collaborative documents with rich formatting" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Folio — Shared documents",
    description,
    images: ["/og-image.png"],
  },
};

export const viewport: Viewport = {
  themeColor: "#4F46E5",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${hanken.variable} ${literata.variable} h-full`}>
      <body className="min-h-full bg-paper text-ink">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
