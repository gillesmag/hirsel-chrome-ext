// Tree-sitter highlighting shared by the service worker and the tests.
// Mirrors editors/vscode/src/highlights.ts in the Hirsel repository.
import { Language, Parser, Query } from "web-tree-sitter";
import { captures, tokenClasses } from "./tokens.js";

const files = {
  hirsel: ["tree-sitter-hirsel.wasm", "hirsel.scm"],
  hirsel_data: ["tree-sitter-hirsel_data.wasm", "hirsel_data.scm"],
};

/**
 * `load(name)` resolves a file in public/grammar to its bytes.
 * Returns `highlight(language, source)`, which yields a flat
 * [start, end, classIndex, ...] array of UTF-16 offsets, sorted and disjoint.
 */
export async function createHighlighter(load) {
  await Parser.init({ wasmBinary: await load("web-tree-sitter.wasm") });
  const languages = new Map();

  async function language(name) {
    if (!languages.has(name)) {
      languages.set(name, (async () => {
        const [wasm, scm] = files[name];
        const language = await Language.load(await load(wasm));
        const query = new Query(language, new TextDecoder().decode(await load(scm)));
        const parser = new Parser();
        parser.setLanguage(language);
        return { parser, query };
      })());
    }
    return languages.get(name);
  }

  return async function highlight(name, source) {
    if (!Object.hasOwn(files, name)) throw new Error(`Unknown language ${name}`);
    const { parser, query } = await language(name);
    const tree = parser.parse(source);
    try {
      const ranges = [];
      for (const { name, node } of query.captures(tree.rootNode)) {
        if (!Object.hasOwn(captures, name)) throw new Error(`No token class for @${name}`);
        const type = tokenClasses.indexOf(captures[name]);
        if (type < 0 || node.endIndex <= node.startIndex) continue;
        ranges.push({
          start: node.startIndex,
          end: node.endIndex,
          type,
          priority: name === "function.call" || name === "type.builtin" ? 1 : 0,
        });
      }
      // The earliest range wins. For equal starts, favor the shorter range and
      // then the more specific capture (e.g. a method call over a field).
      ranges.sort((a, b) => a.start - b.start || a.end - b.end || b.priority - a.priority || a.type - b.type);
      const tokens = [];
      let end = 0;
      for (const range of ranges) {
        if (range.start < end) continue;
        tokens.push(range.start, range.end, range.type);
        end = range.end;
      }
      return tokens;
    } finally {
      tree.delete();
    }
  };
}
