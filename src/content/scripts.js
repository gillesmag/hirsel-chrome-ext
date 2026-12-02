// Paints Hirsel syntax highlighting onto GitHub's code views.
//
// GitHub renders files it has no grammar for as plain text. This script finds
// that text (file views, diffs, and Markdown code fences), asks the service
// worker to parse it, and colors it with the CSS Custom Highlight API. That
// API styles ranges of existing text, so the page's DOM, which React owns and
// virtualizes, is never modified.
import { tokenClasses } from "../tokens.js";

const fences = { hirsel: "hirsel", hcfg: "hirsel_data", "hirsel-data": "hirsel_data" };

function languageOf(path) {
  if (/\.hirsel$/i.test(path ?? "")) return "hirsel";
  if (/\.hcfg$/i.test(path ?? "")) return "hirsel_data";
  return null;
}

export default function main() {
  if (!globalThis.CSS?.highlights) return;

  const highlights = tokenClasses.map((name) => {
    const highlight = new Highlight();
    CSS.highlights.set(`hirsel-${name}`, highlight);
    return highlight;
  });

  // Parsed sources, most recently used last. A value is a pending marker,
  // null for a failed parse, or the flat [start, end, class, ...] token list.
  const pending = Symbol("pending");
  const parsed = new Map();
  // Element -> what is painted on it.
  const painted = new Map();
  let stopped = false;
  let timer = 0;

  function tokensFor(language, source) {
    const key = `${language}\0${source}`;
    const known = parsed.get(key);
    if (known !== undefined) {
      parsed.delete(key);
      parsed.set(key, known);
      return known === pending ? null : known;
    }
    parsed.set(key, pending);
    if (parsed.size > 64) parsed.delete(parsed.keys().next().value);
    chrome.runtime.sendMessage({ type: "highlight", language, source }).then((reply) => {
      if (parsed.has(key)) parsed.set(key, reply?.tokens ?? null);
      schedule();
    }, () => {
      // The extension was reloaded or removed; this script is orphaned.
      stop();
    });
    return null;
  }

  function clear(element) {
    for (const [type, range] of painted.get(element)?.ranges ?? []) highlights[type].delete(range);
    painted.delete(element);
  }

  // Paints the tokens that fall in [base, base + length) of the parsed source
  // onto `element`, whose text is that slice.
  function paint(element, tokens, base, length, seen) {
    seen.add(element);
    const previous = painted.get(element);
    if (previous && previous.tokens === tokens && previous.base === base && previous.length === length &&
        previous.ranges.every(([, range]) => range.startContainer.isConnected && range.endContainer.isConnected)) {
      return;
    }
    clear(element);

    // First token ending after `base`.
    let low = 0;
    let high = tokens.length / 3;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (tokens[middle * 3 + 1] <= base) low = middle + 1;
      else high = middle;
    }

    const ranges = [];
    const limit = base + length;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    let nodeStart = 0;
    for (let i = low * 3; node && i < tokens.length && tokens[i] < limit; i += 3) {
      const start = Math.max(tokens[i], base) - base;
      const end = Math.min(tokens[i + 1], limit) - base;
      while (node && nodeStart + node.length <= start) {
        nodeStart += node.length;
        node = walker.nextNode();
      }
      if (!node) break;
      const startContainer = node;
      const startOffset = start - nodeStart;
      while (node && nodeStart + node.length < end) {
        nodeStart += node.length;
        node = walker.nextNode();
      }
      if (!node) break;
      const range = new StaticRange({ startContainer, startOffset, endContainer: node, endOffset: end - nodeStart });
      highlights[tokens[i + 2]].add(range);
      ranges.push([tokens[i + 2], range]);
    }
    painted.set(element, { tokens, base, length, ranges });
  }

  // File view. The page keeps the whole file in a textarea even when it only
  // renders the lines near the viewport.
  function scanBlob(seen) {
    const language = languageOf(decodeURIComponent(location.pathname));
    const source = language && document.querySelector("#read-only-cursor-text-area")?.value;
    if (!source) return;
    const tokens = tokensFor(language, source);
    if (!tokens) return;
    let starts = scanBlob.starts;
    if (scanBlob.source !== source) {
      starts = [0];
      for (let i = source.indexOf("\n"); i >= 0; i = source.indexOf("\n", i + 1)) starts.push(i + 1);
      scanBlob.source = source;
      scanBlob.starts = starts;
    }
    for (const line of document.querySelectorAll(".react-file-line[id^=LC]")) {
      const number = Number(line.id.slice(2)) - 1;
      if (!(number >= 0 && number < starts.length)) continue;
      const text = line.textContent.replace(/[\r\n]+$/, "");
      const base = starts[number];
      if (source.startsWith(text, base) && /^\r?(\n|$)/.test(source.slice(base + text.length, base + text.length + 2))) {
        paint(line, tokens, base, text.length, seen);
      }
    }
  }

  // Markdown code fences tagged `hirsel` or `hcfg`.
  function scanFences(seen) {
    for (const block of document.querySelectorAll("pre[lang]")) {
      const language = fences[block.getAttribute("lang").toLowerCase()];
      if (!language) continue;
      const source = block.textContent;
      const tokens = tokensFor(language, source);
      if (tokens) paint(block, tokens, 0, source.length, seen);
    }
  }

  // The path of the file a diff table shows. GitHub's diff views each record
  // it differently; the last resort is the file header's link to the table.
  function diffPath(table) {
    const label = table.getAttribute("aria-label");
    if (label?.startsWith("Diff for: ")) return label.slice(10);
    const holder = table.closest("[data-tagsearch-path], [data-file-path], [data-path]");
    const recorded = holder?.getAttribute("data-tagsearch-path") ?? holder?.getAttribute("data-file-path") ??
      holder?.getAttribute("data-path");
    if (recorded) return recorded;
    const anchor = table.getAttribute("data-diff-anchor");
    for (const link of anchor ? document.querySelectorAll(`a[href$="#${CSS.escape(anchor)}"]`) : []) {
      const name = (link.getAttribute("title") ?? link.textContent).replace(/\u200e/g, "").trim();
      if (languageOf(name)) return name;
    }
    return null;
  }

  // GitHub has three diff renderers: the server-rendered tables
  // (.blob-code-inner), and two React ones whose class names are either plain
  // (.diff-text-inner) or CSS-module hashed (diffTextInner__<hash>).
  const lineSelector = '.diff-text-inner, .blob-code-inner, [class*="diffTextInner"]';

  // "+" for an added line, "-" for a removed one, "" for context.
  function changeOf(line) {
    const marker = line.parentElement.querySelector(':scope > .diff-text-marker, :scope > [class*="diffTextMarker"]');
    if (marker) return marker.textContent.trim();
    const cell = line.closest("code.diff-text, td.blob-code");
    if (cell?.matches(".deletion, .blob-code-deletion")) return "-";
    if (cell?.matches(".addition, .blob-code-addition")) return "+";
    return "";
  }

  // Diffs, in each of GitHub's diff views and in unified or split layout. A
  // diff shows fragments of two files, so each side is parsed as the text of
  // its visible lines; Tree-sitter recovers at the hunk boundaries.
  function scanDiffs(seen) {
    for (const table of document.querySelectorAll("table[data-diff-anchor]")) {
      const language = languageOf(diffPath(table));
      if (!language) continue;

      // Each side lists [line element, text, whether this side paints it].
      const before = [];
      const after = [];
      const text = (line) => line.textContent.replace(/[\r\n]+$/, "");
      for (const row of table.rows) {
        const context = [];
        for (const line of row.querySelectorAll(lineSelector)) {
          if (line.closest("table") !== table) continue;
          if (line.closest('.hunk, .blob-code-hunk, [class*="diffHunk"]')) {
            // A hunk header names the enclosing declaration, usually the
            // function the hunk starts inside. Parsing it ahead of the hunk
            // puts the hunk's lines back in a function body.
            const heading = /^@@[^@]*@@ ?(.*)/.exec(text(line))?.[1] ?? "";
            before.push([null, heading, false]);
            after.push([null, heading, false]);
            continue;
          }
          const change = changeOf(line);
          if (change === "-") before.push([line, text(line), true]);
          else if (change === "+") after.push([line, text(line), true]);
          else context.push(line);
        }
        if (context.length === 2) {
          before.push([context[0], text(context[0]), true]);
          after.push([context[1], text(context[1]), true]);
        } else if (context.length === 1) {
          // A unified context line belongs to both files.
          before.push([context[0], text(context[0]), false]);
          after.push([context[0], text(context[0]), true]);
        }
      }

      for (const side of [before, after]) {
        if (!side.some(([, , paints]) => paints)) continue;
        const tokens = tokensFor(language, side.map(([, text]) => text).join("\n"));
        if (!tokens) continue;
        let base = 0;
        for (const [line, text, paints] of side) {
          if (paints && line.textContent.length === text.length) paint(line, tokens, base, text.length, seen);
          base += text.length + 1;
        }
      }
    }
  }

  function scan() {
    timer = 0;
    if (stopped) return;
    const seen = new Set();
    scanBlob(seen);
    scanFences(seen);
    scanDiffs(seen);
    for (const element of [...painted.keys()]) {
      if (!seen.has(element)) clear(element);
    }
  }

  function schedule() {
    if (!stopped && !timer) timer = setTimeout(scan, 30);
  }

  function stop() {
    stopped = true;
    clearTimeout(timer);
    observer.disconnect();
    tokenClasses.forEach((name, index) => {
      if (CSS.highlights.get(`hirsel-${name}`) === highlights[index]) CSS.highlights.delete(`hirsel-${name}`);
    });
    painted.clear();
  }

  // GitHub navigates without reloading and renders lines as they scroll into
  // view, so every DOM change may reveal new code.
  const observer = new MutationObserver(schedule);
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  schedule();

  return stop;
}
