/**
 * Stackra file contract:
 * Purpose: holds the editor schemas working without the network: every config file that names its schema by a
 *          relative path points into node_modules at a package the workspace declares (a root devDependency, from
 *          a catalog) and at a file that package ships at the pinned version; every JSON file that names a remote
 *          schema names a host .vscode/settings.json trusts; each member runway names its schema and holds no
 *          empty key; and the generated files open read-only.
 * Boundary: reads tracked files, package.json and pnpm-workspace.yaml only, so it runs before any install; it never
 *           opens node_modules. SHIPPED below is the record of which schema file each package ships, checked by
 *           looking in the installed package at the listed version: a catalog bump fails here until the new
 *           version is looked at and the record updated. YAML and TOML files may name remote schemas freely: their
 *           editor extensions read no trust list.
 * Runtime: node (`node --test ".github/scripts/__tests__/*.test.mjs"`, the `scripts` check of preview-gate.mjs)
 * Governing contract: Stackra ADR 0027 (one toolchain for editor, hooks and CI), ADR 0013 (versions only from
 *                     catalogs)
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

/** The repository root, two folders above this file. */
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/**
 * The schema files each package ships, by the version they were looked at. Checked by listing the installed
 * package's files: oxfmt and oxlint `configuration_schema.json`, knip `schema-jsonc.json` (the JSONC flavour),
 * turbo and lefthook `schema.json`, @stackra/runway `schema/` with one file per runway kind (its package.json
 * exports `./schema/*.json`).
 */
const SHIPPED = new Map([
  ["oxfmt", { version: "0.71.0", files: ["configuration_schema.json"] }],
  ["oxlint", { version: "1.86.0", files: ["configuration_schema.json"] }],
  ["knip", { version: "6.41.0", files: ["schema-jsonc.json", "schema.json"] }],
  ["turbo", { version: "2.11.9", files: ["schema.json"] }],
  ["lefthook", { version: "2.2.1", files: ["schema.json"] }],
  [
    "@stackra/runway",
    { version: "0.34.0", files: ["schema/root.json", "schema/service.json", "schema/app.json"] },
  ],
]);

/** The generated files the editor opens read-only, the same patterns .gitattributes marks generated. */
const GENERATED = ["**/stackra.manifest.json", "**/openapi.json", "**/.stackra/**"];

/** Config files that can name a schema. A `.overlay` suffix is judged by the file it becomes. */
const CONFIG = /\.(?:json|jsonc|json5|ya?ml|toml)$/;

/** Files the VS Code JSON service reads (and so the trust list governs). JSON5 is its own language there. */
const JSON_LANGUAGE = /\.(?:json|jsonc)$/;

/** The tracked files of this checkout. */
function tracked() {
  const result = spawnSync("git", ["ls-files", "-z"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.split("\0").filter(Boolean);
}

/** Reads a file of the repository as text. */
const read = (path) => readFileSync(join(ROOT, path), "utf8");

/**
 * The path a file has in the app: an overlay source under `starter/<profile>/` lands at the same path from the app
 * root, without its `.overlay` suffix, and the root runway source `root-runway.yaml` lands as `runway.yaml`.
 * @param path - the tracked path.
 * @returns the app path and, for an overlay source, the folder its siblings live in.
 * @example
 * appPath("starter/x/.oxfmtrc.jsonc.overlay"); // { target: ".oxfmtrc.jsonc", folder: "starter/x" }
 */
function appPath(path) {
  const match = /^(starter\/[^/]+)\/(.+)$/.exec(path);
  if (match === null) return { target: path, folder: "" };
  const target = match[2].replace(/\.overlay$/, "").replace(/^root-runway\.yaml$/, "runway.yaml");
  return { target, folder: match[1] };
}

/**
 * The file a profile's app gets for a root path: the profile's own copy under its folder when there is one, the
 * root file otherwise.
 * @param folder - the overlay folder, or "" for the root.
 * @param path - the root path, such as `package.json`.
 * @param names - the tracked paths.
 * @returns the tracked path to read.
 */
function profileFile(folder, path, names) {
  if (folder === "") return path;
  for (const candidate of [`${folder}/${path}`, `${folder}/${path}.overlay`])
    if (names.has(candidate)) return candidate;
  return path;
}

/**
 * The schema a config file names in itself: a JSON `"$schema"` value, a `# yaml-language-server: $schema=` modeline
 * or a TOML `#:schema` line, each looked for near the top.
 * @param text - the file's text.
 * @returns the reference, or undefined.
 * @example
 * schemaRef('{\n  "$schema": "./node_modules/x/s.json"\n}'); // "./node_modules/x/s.json"
 */
function schemaRef(text) {
  const head = text.split("\n").slice(0, 40).join("\n");
  return (
    /^#\s*yaml-language-server:\s*\$schema=(\S+)/m.exec(head)?.[1] ??
    /^#:schema\s+(\S+)/m.exec(head)?.[1] ??
    /^\s*"\$schema"\s*:\s*"([^"]+)"/m.exec(head)?.[1]
  );
}

/**
 * JSONC without its comments, so JSON.parse can read it: `//` and block comments outside strings go.
 * @param text - JSON with comments and no trailing commas.
 * @returns plain JSON text.
 * @example
 * JSON.parse(stripComments('{ "a": "//" // note\n}')); // { a: "//" }
 */
function stripComments(text) {
  let out = "";
  for (let at = 0; at < text.length; at += 1) {
    const char = text[at];
    if (char === '"') {
      const end = /"(?:[^"\\]|\\.)*"/y;
      end.lastIndex = at;
      const string = end.exec(text)[0];
      out += string;
      at += string.length - 1;
    } else if (text.startsWith("//", at)) {
      while (at < text.length && text[at] !== "\n") at += 1;
      out += "\n";
    } else if (text.startsWith("/*", at)) {
      at = text.indexOf("*/", at) + 1;
    } else out += char;
  }
  return out;
}

/**
 * The catalogs of a pnpm-workspace.yaml: catalog name to package to version. Reads the block layout the file is
 * written in (`catalogs:`, two-space names, four-space entries); comments and quotes are dropped.
 * @param text - the workspace file.
 * @returns the catalogs.
 */
function catalogs(text) {
  const out = new Map();
  let inside = false;
  let current;
  for (const line of text.split("\n")) {
    if (/^\S/.test(line)) inside = line.startsWith("catalogs:");
    if (!inside) continue;
    const name = /^ {2}([\w-]+):\s*$/.exec(line);
    if (name !== null) out.set((current = name[1]), new Map());
    const entry = /^ {4}"?([^":\s]+)"?:\s*"?([^"\s#]+)"?/.exec(line);
    if (entry !== null && current !== undefined) out.get(current).set(entry[1], entry[2]);
  }
  return out;
}

/**
 * What is wrong with a relative schema reference, or undefined when it reaches a shipped file of a declared package.
 * @param from - the folder of the file in the app (posix, "" for the root).
 * @param ref - the relative reference.
 * @param devDependencies - the app root's devDependencies.
 * @param pins - the workspace catalogs.
 * @returns the problem.
 */
function localProblem(from, ref, devDependencies, pins) {
  const resolved = posix.normalize(posix.join(from, ref));
  const match = /^node_modules\/((?:@[^/]+\/)?[^/]+)\/(.+)$/.exec(resolved);
  if (match === null) return `${ref} does not reach the root node_modules`;
  const [, name, file] = match;
  const spec = devDependencies[name];
  if (spec === undefined)
    return `${name} is not a root devDependency, so pnpm does not link it there`;
  const catalog = /^catalog:(.*)$/.exec(spec)?.[1];
  if (catalog === undefined) return `${name} is not taken from a catalog`;
  const version = pins.get(catalog === "" ? "default" : catalog)?.get(name);
  const known = SHIPPED.get(name);
  if (known === undefined) return `${name} has no SHIPPED record`;
  if (version !== known.version)
    return `${name} is pinned at ${version}; look at its schema files and update SHIPPED (${known.version})`;
  if (!known.files.includes(file)) return `${name} ${version} ships no ${file}`;
  return undefined;
}

/** Whether a remote URL starts with one of the trusted prefixes. */
const trusted = (url, domains) =>
  Object.entries(domains ?? {}).some(([prefix, on]) => on === true && url.startsWith(prefix));

const names = tracked();
const nameSet = new Set(names);

test("stripComments, schemaRef and catalogs read the shapes the repository's files use", () => {
  assert.deepEqual(JSON.parse(stripComments('{ "a": "//x", /* b */ "c": 1 // d\n}')), {
    a: "//x",
    c: 1,
  });
  assert.equal(schemaRef("# yaml-language-server: $schema=./s.json\na: 1\n"), "./s.json");
  assert.equal(schemaRef("#:schema https://x/s.json\n"), "https://x/s.json");
  assert.equal(
    schemaRef('// header\n{\n  "$schema": "./node_modules/t/schema.json",\n'),
    "./node_modules/t/schema.json",
  );
  const pins = catalogs(
    'packages:\n  - a\ncatalogs:\n  build:\n    turbo: 2.11.9\n    "@s/r": 0.33.0\n',
  );
  assert.equal(pins.get("build").get("turbo"), "2.11.9");
  assert.equal(pins.get("build").get("@s/r"), "0.33.0");
  assert.equal(
    localProblem("", "./node_modules/turbo/schema.json", { turbo: "catalog:build" }, pins),
    undefined,
  );
  assert.match(
    localProblem("", "./node_modules/turbo/schema.json", {}, pins),
    /not a root devDependency/,
  );
  assert.match(
    localProblem("x", "./node_modules/turbo/schema.json", {}, pins),
    /root node_modules/,
  );
});

test("every relative schema path reaches a schema file a declared, catalog-pinned package ships", () => {
  const pins = catalogs(read("pnpm-workspace.yaml"));
  const found = [];
  for (const path of names) {
    const { target, folder } = appPath(path);
    if (!CONFIG.test(target)) continue;
    const manifest = JSON.parse(read(profileFile(folder, "package.json", nameSet)));
    const devDependencies = manifest.devDependencies ?? {};
    // A URL or a package path (`@stackra/runway/...`, read by the tool, not the editor) is not relative.
    const ref = schemaRef(read(path));
    if (ref !== undefined && !/^[a-z]+:/i.test(ref) && !ref.startsWith("@")) {
      const problem = localProblem(
        posix.dirname(target).replace(/^\.$/, ""),
        ref,
        devDependencies,
        pins,
      );
      if (problem !== undefined) found.push(`${path}: ${problem}`);
    }
    // A relative yaml.schemas key is read from the workspace root.
    if (target !== ".vscode/settings.json") continue;
    for (const key of Object.keys(JSON.parse(stripComments(read(path)))["yaml.schemas"] ?? {})) {
      if (!key.startsWith(".")) continue;
      const keyProblem = localProblem("", key, devDependencies, pins);
      if (keyProblem !== undefined) found.push(`${path}: yaml.schemas ${keyProblem}`);
    }
  }
  assert.deepEqual(found, []);
});

test("every remote schema a JSON file names, in itself or through json.schemas, is on its trust list", () => {
  const found = [];
  for (const path of names) {
    const { target, folder } = appPath(path);
    const settingsPath = profileFile(folder, ".vscode/settings.json", nameSet);
    if (!existsSync(join(ROOT, settingsPath))) continue;
    const settings = JSON.parse(stripComments(read(settingsPath)));
    const domains = settings["json.schemaDownload.trustedDomains"];
    if (target === ".vscode/settings.json") {
      for (const { url } of settings["json.schemas"] ?? [])
        if (/^https?:/.test(url) && !trusted(url, domains))
          found.push(`${path}: json.schemas ${url}`);
      continue;
    }
    if (!JSON_LANGUAGE.test(target)) continue;
    const ref = schemaRef(read(path));
    if (ref !== undefined && /^https?:/.test(ref) && !trusted(ref, domains))
      found.push(`${path}: ${ref}`);
  }
  assert.deepEqual(
    found,
    [],
    "trust the host in .vscode/settings.json, with a comment naming the file",
  );
});

test("the member runways name their schema from the installed package and hold no empty key", () => {
  const runways = names.filter((path) =>
    /^(?:services|apps|workers)\/[^/]+\/runway\.yaml$/.test(path),
  );
  for (const path of runways.filter((name) => name.startsWith("services/"))) {
    const text = read(path);
    assert.equal(
      text.split("\n")[0],
      "# yaml-language-server: $schema=../../node_modules/@stackra/runway/schema/service.json",
      `${path} opens with the service schema's modeline`,
    );
    assert.doesNotMatch(text, /^requires:\s*\{\}\s*$/m, `${path} has no empty requires`);
    assert.doesNotMatch(text, /^secrets:\s*\[\]\s*$/m, `${path} has no empty secrets`);
  }
  // Members added later get the schema through the yaml.schemas mapping.
  const settings = JSON.parse(stripComments(read(".vscode/settings.json")))["yaml.schemas"];
  assert.equal(
    settings["./node_modules/@stackra/runway/schema/service.json"],
    "services/*/runway.yaml",
  );
});

test("the generated files open read-only in the editor, in every settings file", () => {
  for (const path of names.filter((name) =>
    /(?:^|\/)\.vscode\/settings\.json(?:\.overlay)?$/.test(name),
  )) {
    const readonly = JSON.parse(stripComments(read(path)))["files.readonlyInclude"] ?? {};
    for (const glob of GENERATED)
      assert.equal(readonly[glob], true, `${path} makes ${glob} read-only`);
  }
});
