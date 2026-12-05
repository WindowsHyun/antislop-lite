#!/usr/bin/env node
// ui-audit: a heuristic line scanner for controls that look dead and for
// placeholder text left in shipped UI.
//
// It reports CANDIDATES with file:line. Matching is per line and pattern based,
// so it produces false positives (a deliberate "#" link, a documented example)
// and false negatives (a handler that is empty across several lines, a button
// wired to a function that does nothing). It supplements actually exercising the
// UI in a browser; it does not replace that.
//
// Read-only: it never writes anything. Zero dependencies, Node >= 18.

import { lstatSync, readdirSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCAN_EXTENSIONS = new Set([
  ".html", ".htm", ".xhtml", ".jsx", ".tsx", ".js", ".mjs", ".cjs", ".ts", ".mts",
  ".vue", ".svelte", ".astro", ".mdx", ".hbs", ".ejs", ".njk", ".erb", ".php",
]);
const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", ".next", ".nuxt", ".svelte-kit",
  ".turbo", ".cache", "coverage", ".output", ".vercel", ".parcel-cache",
]);
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_SNIPPET = 100;

const EMPTY_ARROW_BODY = String.raw`(?:\{\s*(?:\/\*.*?\*\/)?\s*\}|null|undefined|void\s+0)`;
const ARROW_PARAMS = String.raw`(?:\(\s*[\w\s,]*\)|\w+)`;

/** Pattern table. Each rule is a heuristic, not a verdict. */
export const RULES = Object.freeze([
  {
    id: "href-hash",
    message: 'link to "#" goes nowhere',
    pattern: /\bhref\s*=\s*(?:"#"|'#'|\{\s*(?:"#"|'#'|`#`)\s*\})/i,
  },
  {
    id: "href-empty",
    message: "link with an empty href",
    pattern: /\bhref\s*=\s*(?:""|''|\{\s*(?:""|''|``)\s*\})/i,
  },
  {
    id: "js-void",
    message: "javascript: pseudo-link, usually a dead link",
    pattern: /javascript\s*:\s*(?:void\b|;)/i,
  },
  {
    id: "click-empty",
    message: "click handler that does nothing",
    pattern: new RegExp(
      String.raw`\bonclick\s*=\s*(?:""|''|\{\s*(?:${ARROW_PARAMS}\s*=>\s*${EMPTY_ARROW_BODY}|function\s*\(\s*[\w\s,]*\)\s*\{\s*\}|noop|undefined|null)\s*\})`,
      "i",
    ),
  },
  {
    id: "click-empty-framework",
    message: "framework click binding with no handler",
    pattern: /(?:@click|v-on:click|\(click\))\s*=\s*(?:""|'')/,
  },
  {
    id: "lorem-ipsum",
    message: "placeholder text",
    pattern: /lorem\s+ipsum/i,
  },
]);

/** Scan one text. Returns findings { line, column, rule, message, snippet }. */
export function scanText(text) {
  const findings = [];
  const lines = text.split(/\r\n|\n|\r/);
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      const match = rule.pattern.exec(line);
      if (!match) continue;
      const trimmed = line.trim();
      findings.push({
        line: index + 1,
        column: match.index + 1,
        rule: rule.id,
        message: rule.message,
        snippet: trimmed.length > MAX_SNIPPET ? `${trimmed.slice(0, MAX_SNIPPET)}...` : trimmed,
      });
    }
  });
  return findings;
}

function looksBinary(buffer) {
  return buffer.subarray(0, 8000).includes(0);
}

function display(absolute, cwd) {
  const relative = path.relative(cwd, absolute);
  const shown = relative === "" || relative.startsWith("..") || path.isAbsolute(relative) ? absolute : relative;
  return shown.split(path.sep).join("/");
}

function collect(inputs, cwd) {
  const files = [];
  const errors = [];
  const skippedInputs = [];
  const seen = new Set();
  const add = (absolute) => {
    if (!seen.has(absolute)) {
      seen.add(absolute);
      files.push(absolute);
    }
  };
  const skippedName = (name) => /\.min\.(?:js|css)$/i.test(name);
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(full);
      } else if (entry.isFile() && SCAN_EXTENSIONS.has(path.extname(entry.name).toLowerCase()) && !skippedName(entry.name)) {
        add(full);
      }
    }
  };
  for (const input of inputs) {
    const absolute = path.resolve(cwd, input);
    let stat;
    try {
      stat = lstatSync(absolute);
    } catch {
      errors.push(`${input}: no such file or directory`);
      continue;
    }
    if (stat.isSymbolicLink() || absolute.split(path.sep).some((segment) => SKIP_DIRS.has(segment))) {
      skippedInputs.push(input);
      continue;
    }
    if (stat.isDirectory()) walk(absolute);
    else if (stat.isFile()) add(absolute); // an explicit file bypasses the extension list
  }
  return { files, errors, skippedInputs };
}

const USAGE = `Usage: node ui-audit.mjs <file-or-dir>...

Heuristic scan for dead-looking controls and placeholder text. Read-only.
Reports candidates as file:line. Expect false positives and misses; it
supplements exercising the UI, it does not replace it.

Directories are searched for common web source files (html, jsx, tsx, vue, svelte,
astro, ...), skipping node_modules, .git and build output. Binary files and files
over 1 MiB are skipped.
Exit codes: 0 nothing found, 1 candidates found, 2 usage error.
`;

/** Run the CLI. Returns the exit code; `io` lets tests capture output. */
export function main(argv, io = {}) {
  const stdout = io.stdout ?? ((s) => process.stdout.write(s));
  const stderr = io.stderr ?? ((s) => process.stderr.write(s));
  const cwd = io.cwd ?? process.cwd();

  if (argv.includes("-h") || argv.includes("--help")) {
    stdout(USAGE);
    return 0;
  }
  const unknown = argv.find((arg) => arg.startsWith("-"));
  if (unknown) {
    stderr(`ui-audit: unknown option ${unknown}\n\n${USAGE}`);
    return 2;
  }
  if (argv.length === 0) {
    stderr(`ui-audit: pass at least one file or directory\n\n${USAGE}`);
    return 2;
  }

  const { files, errors, skippedInputs } = collect(argv, cwd);
  for (const message of errors) stderr(`ui-audit: ${message}\n`);
  if (errors.length > 0) return 2;
  for (const input of skippedInputs) stderr(`ui-audit: skipped ${input} (symbolic link, or inside node_modules, .git or build output)\n`);

  stdout(
    "ui-audit: HEURISTIC scan. Each line below is a candidate, not a verdict.\n" +
      "It can flag code that is fine (false positives) and miss dead controls it cannot\n" +
      "pattern-match (false negatives). It does not replace using the UI.\n\n",
  );

  let scanned = 0;
  let skipped = 0;
  let total = 0;
  const filesWithFindings = new Set();
  for (const absolute of files) {
    let buffer;
    try {
      if (lstatSync(absolute).size > MAX_FILE_BYTES) {
        skipped++;
        continue;
      }
      buffer = readFileSync(absolute);
    } catch {
      skipped++;
      continue;
    }
    if (looksBinary(buffer)) {
      skipped++;
      continue;
    }
    scanned++;
    const shown = display(absolute, cwd);
    for (const finding of scanText(buffer.toString("utf8"))) {
      total++;
      filesWithFindings.add(shown);
      stdout(`${shown}:${finding.line}:${finding.column}  [${finding.rule}] ${finding.message}\n    ${finding.snippet}\n`);
    }
  }

  const skippedNote = skipped > 0 ? ` (${skipped} skipped as binary, unreadable or over 1 MiB)` : "";
  if (total === 0) {
    stdout(`No candidates in ${scanned} file(s)${skippedNote}. That does not prove every control works.\n`);
    return 0;
  }
  stdout(`\n${total} candidate(s) in ${filesWithFindings.size} file(s), ${scanned} scanned${skippedNote}. Confirm each by hand.\n`);
  return 1;
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

// A reader that closes early (`| head`) makes writes fail with EPIPE. Stop writing to that
// stream quietly and let the run finish, so the exit code still reflects what it found.
// Any other stream error is still fatal.
function quietWriter(stream) {
  let closed = false;
  stream.on("error", (error) => {
    if (error.code !== "EPIPE" && error.code !== "ERR_STREAM_DESTROYED") throw error;
    closed = true;
  });
  return (text) => {
    if (!closed) stream.write(text);
  };
}

if (isMainModule()) {
  process.exitCode = main(process.argv.slice(2), {
    stdout: quietWriter(process.stdout),
    stderr: quietWriter(process.stderr),
  });
}
