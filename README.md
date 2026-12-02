# Hirsel for GitHub

A Chrome extension that syntax-highlights [Hirsel](https://github.com/hirsel-lang/hirsel)
source on github.com, which has no grammar for it and shows it as plain text.

It highlights:

- file views of `.hirsel` and `.hcfg` files, including large files GitHub renders lazily
- diffs of those files in commits, comparisons, and pull requests, unified or split
- Markdown code fences tagged `hirsel`, `hcfg`, or `hirsel-data`

Colors come from GitHub's own syntax theme, so they follow your light or dark theme.

## Install

Download the zip from the
[latest release](https://github.com/gillesmag/hirsel-chrome-ext/releases/latest)
and unzip it. Open `chrome://extensions`, turn on **Developer mode**, choose
**Load unpacked**, and select the unzipped folder.

Or build it yourself:

```sh
npm install
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**,
and select `dist/chromium`.

## Develop

Built with [Extension.js](https://extension.js.org). Needs Node.js 22.12 or newer.

- `npm run dev` opens a browser with the extension loaded and reloads it as you edit.
- `npm run build` writes the production extension to `dist/chromium`.
- `npm test` loads the build into Chrome for Testing and checks each kind of
  page on github.com. Pass `-- --screenshots DIR` to save what it saw.
- `npm run grammar` rebuilds `public/grammar` from a Hirsel checkout
  (`HIRSEL_REPO`, default `~/work/hirsel`). Run it when the grammar or its
  highlight queries change. The first run downloads the WASI SDK.

## Release

Set the new version in `src/manifest.json` and `package.json`, commit, then tag
and push:

```sh
git tag v0.2.0
git push origin main v0.2.0
```

The tag triggers `.github/workflows/release.yml`, which builds the extension
and attaches the zip to a new GitHub release. The tag must match the manifest
version.

## How it works

Parsing uses Hirsel's own Tree-sitter grammars and highlight queries
(`editors/tree-sitter-hirsel` in the Hirsel repository), compiled to WebAssembly,
the same ones the VS Code extension uses.

- `src/background.js` is the service worker. It runs the parser and answers
  `highlight` messages with a list of token ranges.
- `src/content/scripts.js` finds Hirsel text on the page, sends it for parsing,
  and paints the tokens with the
  [CSS Custom Highlight API](https://developer.mozilla.org/docs/Web/API/CSS_Custom_Highlight_API).
  That API colors ranges of existing text, so the extension never modifies
  GitHub's DOM.
- `src/tokens.js` maps Tree-sitter capture names to token classes, and
  `src/content/styles.css` gives each class a color.

A diff shows only fragments of a file, so each side is parsed from its visible
lines, with each hunk's header line as context. Highlighting there is
best-effort where a hunk starts mid-expression.
