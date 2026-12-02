/** @type {import('extension').FileConfig} */
const startingUrl = "https://github.com/hirsel-lang/hirsel/blob/main/core/std/json.hirsel";

export default {
  browser: {
    chrome: { startingUrl },
    chromium: { startingUrl },
    edge: { startingUrl },
    "chromium-based": { startingUrl },
  },
};
