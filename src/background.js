// Parsing runs here rather than in the content script: the service worker's
// CSP allows WebAssembly whatever github.com's own policy says, and one
// parser serves every tab.
import { createHighlighter } from "./highlight.js";

async function load(name) {
  const response = await fetch(chrome.runtime.getURL(`grammar/${name}`));
  if (!response.ok) throw new Error(`Could not load ${name}: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

let highlighter;

chrome.runtime.onMessage.addListener((message, _sender, respond) => {
  if (message?.type !== "highlight") return;
  highlighter ??= createHighlighter(load);
  highlighter
    .then((highlight) => highlight(message.language, message.source))
    .then((tokens) => respond({ tokens }), (error) => {
      console.error(error);
      respond({ error: String(error) });
    });
  return true;
});
