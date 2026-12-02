// Loads the built extension into Chrome for Testing, opens Hirsel code on
// github.com, and checks that each view gets painted.
//
//   npm run build && npm test [-- --screenshots DIR]
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";

const extension = fileURLToPath(new URL("../dist/chromium", import.meta.url));
const flag = process.argv.indexOf("--screenshots");
const screenshots = flag < 0 ? null : process.argv[flag + 1];
if (screenshots) mkdirSync(screenshots, { recursive: true });

const repo = "https://github.com/hirsel-lang/hirsel";
const commit = "15b9f1b2f65afe7c23f004b87ab0184ce2aab22d";
const cases = [
  ["blob", `${repo}/blob/${commit}/bench/awfy/hirsel/harness.hirsel`, { keyword: 100, function: 50, string: 1, comment: 1 }],
  ["blob-virtualized", `${repo}/blob/${commit}/core/std/json.hirsel`, { keyword: 100 }],
  ["blob-data", `${repo}/blob/${commit}/bench/float-simd/bounds/hirsel.hcfg`, { string: 3, type: 2 }],
  ["markdown", `${repo}/blob/${commit}/docs/COOKBOOK.md`, { keyword: 100, function: 100 }],
  ["commit-unified", `${repo}/commit/${commit}`, { keyword: 15, function: 5 }],
  ["commit-split", `${repo}/commit/${commit}?diff=split`, { keyword: 30, function: 5 }],
  ["pull", `${repo}/pull/4/files`, { keyword: 20, function: 20 }],
  ["not-hirsel", `${repo}/blob/${commit}/Cargo.toml`, {}],
];

const browser = await puppeteer.launch({
  headless: true,
  pipe: true,
  enableExtensions: [extension],
  defaultViewport: { width: 1400, height: 1000 },
});
let failed = false;
try {
  const page = await browser.newPage();
  // Highlight ranges live in the page; count them from the content script's world.
  const counts = () => page.evaluate(() => Object.fromEntries(
    [...CSS.highlights].filter(([name]) => name.startsWith("hirsel-")).map(([name, h]) => [name.slice(7), h.size])));
  for (const [name, url, expected] of cases) {
    await page.goto(url, { waitUntil: "networkidle2" });
    let seen = {};
    const met = () => Object.entries(expected).every(([type, least]) => (seen[type] ?? 0) >= least);
    for (let attempt = 0; attempt < 40; attempt++) {
      seen = await counts();
      if (met() && Object.keys(expected).length) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    const total = Object.values(seen).reduce((a, b) => a + b, 0);
    const ok = Object.keys(expected).length ? met() : total === 0;
    failed ||= !ok;
    console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${JSON.stringify(seen)}`);
    if (screenshots) await page.screenshot({ path: join(screenshots, `${name}.png`) });
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
