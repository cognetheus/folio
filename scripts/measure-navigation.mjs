#!/usr/bin/env node
/**
 * Measures navigation latency in a real browser.
 *
 *   node scripts/measure-navigation.mjs [baseUrl] [runs]
 *
 * Signs in as Alice (public demo account), then times these navigations, from click to the
 * destination being usable:
 *   - workspace -> document (editor content visible)
 *   - document -> workspace (document list visible)
 *   - All documents -> Owned by me (view switch)
 * The first run of each is reported as "cold"; later runs are "warm". Read-only: creates nothing.
 */
import { chromium } from "@playwright/test";

const BASE = (process.argv[2] ?? "https://folio.cognetheus.dev").replace(/\/$/, "");
const RUNS = Number(process.argv[3] ?? 4);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const t = () => performance.now();
const results = { "workspace→document": [], "document→workspace": [], "view switch": [], "sign-in→workspace": [] };

let start = t();
await page.goto(`${BASE}/login`);
await page.getByRole("button", { name: "Sign in as Alice" }).click();
await page.getByRole("button", { name: "New document" }).filter({ visible: true }).first().waitFor();
results["sign-in→workspace"].push(t() - start);
await page.waitForLoadState("networkidle");

for (let i = 0; i < RUNS; i++) {
  start = t();
  await page.getByRole("link", { name: /Q3 Launch Plan/ }).first().click();
  await page.getByRole("textbox", { name: "Document content" }).waitFor();
  results["workspace→document"].push(t() - start);
  await page.waitForLoadState("networkidle");

  start = t();
  await page.getByRole("link", { name: "Back to documents" }).click();
  await page.getByRole("link", { name: /Q3 Launch Plan/ }).first().waitFor();
  results["document→workspace"].push(t() - start);
  await page.waitForLoadState("networkidle");

  start = t();
  await page.getByRole("link", { name: "Owned by me" }).filter({ visible: true }).first().click();
  await page.waitForURL(/view=owned/);
  await page.getByRole("heading", { name: "Owned by me" }).first().waitFor();
  results["view switch"].push(t() - start);
  await page.getByRole("link", { name: "All documents" }).filter({ visible: true }).first().click();
  await page.waitForURL((u) => !u.search.includes("view="));
  await page.waitForLoadState("networkidle");
}

await browser.close();
const fmt = (ms) => `${Math.round(ms)} ms`;
for (const [name, values] of Object.entries(results)) {
  const [cold, ...warm] = values;
  const sorted = [...warm].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : undefined;
  console.log(
    `${name.padEnd(20)} first ${fmt(cold)}${median !== undefined ? ` | warm median ${fmt(median)} (n=${warm.length})` : ""}`,
  );
}
