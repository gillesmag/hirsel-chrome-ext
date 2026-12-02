// Renders src/images/icon-*.png from the SVG below.
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="#0d1117"/>
  <path d="M40 30v68M40 66c0-14 10-22 24-22s24 8 24 22v32" fill="none" stroke="#ff7b72" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

const browser = await puppeteer.launch({ headless: true });
try {
  const page = await browser.newPage();
  for (const size of [16, 32, 48, 128]) {
    await page.setViewport({ width: size, height: size });
    await page.setContent(`<body style="margin:0;background:transparent">${svg}</body>`);
    await page.screenshot({
      path: fileURLToPath(new URL(`../src/images/icon-${size}.png`, import.meta.url)),
      omitBackground: true,
    });
  }
} finally {
  await browser.close();
}
