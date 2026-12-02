// Compiles the Hirsel Tree-sitter grammars to WASM and stages them, with their
// highlight queries and the Tree-sitter runtime, in public/grammar.
//
//   HIRSEL_REPO=/path/to/hirsel npm run grammar     (default: ~/work/hirsel)
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const resolve = createRequire(import.meta.url).resolve;
const repo = process.env.HIRSEL_REPO ?? join(homedir(), "work/hirsel");
const grammar = join(repo, "editors/tree-sitter-hirsel");
if (!existsSync(join(grammar, "src/parser.c"))) {
  throw new Error(`No Hirsel grammar at ${grammar}; set HIRSEL_REPO`);
}
const output = fileURLToPath(new URL("../public/grammar/", import.meta.url));
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });

// Tree-sitter writes intermediate files beside parser.c, so build from a copy.
const staging = mkdtempSync(join(tmpdir(), "hirsel-grammar-"));
try {
  for (const entry of ["tree-sitter.json", "src", "data/src"]) {
    cpSync(join(grammar, entry), join(staging, entry), { recursive: true });
  }
  for (const [subdir, name, query] of [
    ["", "hirsel", "queries/highlights.scm"],
    ["data", "hirsel_data", "data/queries/hirsel_data/highlights.scm"],
  ]) {
    const result = spawnSync(process.execPath, [
      resolve("tree-sitter-cli/cli.js"), "build", "--wasm",
      "--output", join(output, `tree-sitter-${name}.wasm`), join(staging, subdir),
    ], { stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Building the ${name} grammar failed`);
    cpSync(join(grammar, query), join(output, `${name}.scm`));
  }
  cpSync(resolve("web-tree-sitter/web-tree-sitter.wasm"), join(output, "web-tree-sitter.wasm"));
} finally {
  rmSync(staging, { recursive: true, force: true });
}
