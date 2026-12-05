#!/usr/bin/env node
// lite-cleanup: a conservative whitespace pass for text files that get loaded
// into model context over and over (CLAUDE.md, AGENTS.md, SKILL.md, prompt
// templates, docs).
//
// What it does: collapses runs of blank lines to one, strips trailing spaces and
// tabs, and trims trailing blank lines at the end of the file. What it never
// touches: fenced code (byte for byte), a leading YAML frontmatter block, line
// endings, and Markdown hard line breaks (exactly two trailing spaces) unless
// asked. Default is a dry run; it only writes with --write and never deletes.
//
// Zero dependencies, Node >= 18. This is an independent implementation of an
// idea that appears in OmniRoute's Lite compression mode (see NOTICE.md).

import { lstatSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_EXTENSIONS = Object.freeze([
  ".md", ".mdx", ".mdc", ".markdown", ".txt", ".prompt", ".prompty", ".tmpl", ".tpl",
]);
const MARKDOWN_EXTENSIONS = new Set([".md", ".mdx", ".mdc", ".markdown"]);
const SKIP_DIRS = new Set(["node_modules", ".git"]);
const DEFAULT_DUPE_MIN_LENGTH = 80;

const REASONS = {
  binary: "binary file (NUL byte found)",
  "not-utf8": "not valid UTF-8",
  "unterminated-fence": "unterminated code fence, left untouched",
  "would-empty": "cleaning would empty the file, left untouched",
  symlink: "symbolic link, not followed",
  "excluded-dir": "inside node_modules or .git",
  unreadable: "could not be read",
};

// ---------------------------------------------------------------------------
// Line model

/** Split text into { c: content, eol } lines. A final newline yields no phantom line. */
export function splitLines(text) {
  const parts = text.split("\n");
  const lines = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (i === parts.length - 1) {
      if (part !== "") lines.push({ c: part, eol: "" });
    } else if (part.endsWith("\r")) {
      lines.push({ c: part.slice(0, -1), eol: "\r\n" });
    } else {
      lines.push({ c: part, eol: "\n" });
    }
  }
  return lines;
}

function indentWidth(content) {
  let width = 0;
  for (const ch of content) {
    if (ch === " ") width += 1;
    else if (ch === "\t") width += 4;
    else break;
  }
  return width;
}

const FENCE_OPEN = /^[ \t]*(`{3,}|~{3,})(.*)$/;

function closesFence(content, marker, openIndent) {
  const trimmed = content.trim();
  if (trimmed.length < marker.length || trimmed !== marker[0].repeat(trimmed.length)) return false;
  // CommonMark lets a closer sit up to 3 columns deeper than its opener.
  return indentWidth(content) <= openIndent + 3;
}

/**
 * Mark the lines that must stay byte for byte: a leading frontmatter block and
 * every fenced block (opener and closer included). Openers may sit at any
 * indentation, which also covers fences nested in list items; treating an
 * indented code block that merely looks like a fence as a fence only ever
 * protects more text. Returns { flags, error } with error set when a fence never closes.
 */
export function protectedLines(lines) {
  const flags = new Array(lines.length).fill(false);
  let i = 0;
  if (lines.length > 0 && /^---[ \t]*$/.test(lines[0].c)) {
    for (let j = 1; j < lines.length; j++) {
      if (/^(?:---|\.\.\.)[ \t]*$/.test(lines[j].c)) {
        for (let k = 0; k <= j; k++) flags[k] = true;
        i = j + 1;
        break;
      }
    }
  }
  for (; i < lines.length; i++) {
    const match = FENCE_OPEN.exec(lines[i].c);
    if (!match) continue;
    const marker = match[1];
    // An info string with a backtick means inline code such as ```x```, not a fence.
    if (marker[0] === "`" && match[2].includes("`")) continue;
    const openIndent = indentWidth(lines[i].c);
    let close = -1;
    for (let j = i + 1; j < lines.length; j++) {
      if (closesFence(lines[j].c, marker, openIndent)) {
        close = j;
        break;
      }
    }
    if (close === -1) return { flags, error: "unterminated-fence" };
    for (let k = i; k <= close; k++) flags[k] = true;
    i = close;
  }
  return { flags, error: null };
}

// ---------------------------------------------------------------------------
// Cleaning

const BLANK = /^[ \t]*$/;
// Non-space character followed by exactly two spaces: a Markdown hard line break.
const HARD_BREAK = /[^ \t] {2}$/;

function stripTrailing(content, keepHardBreak) {
  if (keepHardBreak && HARD_BREAK.test(content)) return content;
  return content.replace(/[ \t]+$/, "");
}

/**
 * Clean one string. Returns { text, skipped } where `skipped` is null, or a reason
 * code when the input was deliberately left as it was ("unterminated-fence",
 * "would-empty"). `text` is always the input itself when nothing changes.
 */
export function cleanText(text, { markdown = false, stripHardBreaks = false } = {}) {
  if (typeof text !== "string" || text.length === 0) return { text, skipped: null };
  const bom = text.charCodeAt(0) === 0xfeff ? "﻿" : "";
  const lines = splitLines(text.slice(bom.length));
  const { flags, error } = protectedLines(lines);
  if (error) return { text, skipped: error };

  const keepHardBreak = markdown && !stripHardBreaks;
  const out = [];
  let previousBlank = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (flags[i]) {
      out.push(line);
      previousBlank = false;
    } else if (BLANK.test(line.c)) {
      if (!previousBlank) out.push({ c: "", eol: line.eol, blank: true });
      previousBlank = true;
    } else {
      out.push({ c: stripTrailing(line.c, keepHardBreak), eol: line.eol });
      previousBlank = false;
    }
  }
  // Trailing blank lines collapse into the final newline of the last real line.
  while (out.length > 0 && out[out.length - 1].blank) out.pop();

  const joined = bom + out.map((line) => line.c + line.eol).join("");
  if (joined === text) return { text, skipped: null };
  if (joined.trim() === "") return { text, skipped: "would-empty" };
  return { text: joined, skipped: null };
}

// ---------------------------------------------------------------------------
// Duplicate paragraphs (report only)

/** Paragraphs outside fences and frontmatter: runs of non-blank lines, trailing space ignored. */
export function extractParagraphs(text) {
  const lines = splitLines(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  const { flags, error } = protectedLines(lines);
  if (error) return { paragraphs: [], error };
  const paragraphs = [];
  let current = null;
  const flush = () => {
    if (current) paragraphs.push({ text: current.rows.join("\n"), line: current.line });
    current = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const content = lines[i].c.replace(/[ \t]+$/, "");
    if (flags[i] || content === "") {
      flush();
    } else if (current) {
      current.rows.push(content);
    } else {
      current = { rows: [content], line: i + 1 };
    }
  }
  flush();
  return { paragraphs, error: null };
}

/**
 * Exact duplicate paragraphs of at least `minLength` characters, within and across
 * the given files. Never modifies anything. Returns { groups, skipped } where each
 * group is { text, occurrences: [{ file, line }] }.
 */
export function findDuplicateParagraphs(files, { minLength = DEFAULT_DUPE_MIN_LENGTH } = {}) {
  const seen = new Map();
  const skipped = [];
  for (const file of files) {
    const { paragraphs, error } = extractParagraphs(file.text);
    if (error) {
      skipped.push({ file: file.path, reason: error });
      continue;
    }
    for (const paragraph of paragraphs) {
      if (paragraph.text.length < minLength) continue;
      const list = seen.get(paragraph.text) ?? [];
      list.push({ file: file.path, line: paragraph.line });
      seen.set(paragraph.text, list);
    }
  }
  const groups = [];
  for (const [text, occurrences] of seen) {
    if (occurrences.length > 1) groups.push({ text, occurrences });
  }
  return { groups, skipped };
}

// ---------------------------------------------------------------------------
// Files

function isMarkdownPath(file) {
  return MARKDOWN_EXTENSIONS.has(path.extname(file).toLowerCase());
}

function hasSkippedSegment(absolute) {
  return absolute.split(path.sep).some((segment) => SKIP_DIRS.has(segment));
}

function readText(file) {
  let buffer;
  try {
    buffer = readFileSync(file);
  } catch {
    return { skip: "unreadable" };
  }
  if (buffer.includes(0)) return { skip: "binary" };
  const text = buffer.toString("utf8");
  // A lossy decode would corrupt the file on write, so refuse anything that does not round-trip.
  if (!Buffer.from(text, "utf8").equals(buffer)) return { skip: "not-utf8" };
  return { text, bytes: buffer.length };
}

function display(absolute, cwd) {
  const relative = path.relative(cwd, absolute);
  const shown = relative === "" || relative.startsWith("..") || path.isAbsolute(relative) ? absolute : relative;
  return shown.split(path.sep).join("/");
}

/** Resolve the paths the user passed into files to process. Never follows symlinks. */
function collect(inputs, cwd) {
  const files = [];
  const skipped = [];
  const errors = [];
  const seen = new Set();
  const add = (absolute) => {
    if (seen.has(absolute)) return;
    seen.add(absolute);
    files.push(absolute);
  };
  const walk = (dir) => {
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(full);
      } else if (entry.isFile() && DEFAULT_EXTENSIONS.includes(path.extname(entry.name).toLowerCase())) {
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
    if (stat.isSymbolicLink()) skipped.push({ path: display(absolute, cwd), reason: "symlink" });
    else if (hasSkippedSegment(absolute)) skipped.push({ path: display(absolute, cwd), reason: "excluded-dir" });
    else if (stat.isDirectory()) walk(absolute);
    else if (stat.isFile()) add(absolute); // an explicit file bypasses the extension allow-list
  }
  return { files, skipped, errors };
}

// ---------------------------------------------------------------------------
// CLI

const USAGE = `Usage: node lite-cleanup.mjs [options] <file-or-dir>...

Collapse blank-line runs, strip trailing spaces, trim trailing blank lines.
Fenced code, YAML frontmatter and line endings are left exactly as they are.
Dry run by default: nothing is written unless you pass --write.

Options:
  --write               Apply the changes to the files.
  --check               Exit 1 if any file would change (writes nothing).
  --strip-hard-breaks   In Markdown, also strip the two-space hard line break.
  --dupes               Also list exact duplicate paragraphs (report only).
  --min-dupe-length N   Minimum paragraph length for --dupes (default ${DEFAULT_DUPE_MIN_LENGTH}).
  -h, --help            Show this help.

Directories are searched for ${DEFAULT_EXTENSIONS.join(" ")} (skipping node_modules
and .git). A file path you pass explicitly is processed whatever its extension.
Exit codes: 0 ok, 1 --check found changes, 2 usage error or unreadable path.
`;

function parseArgs(argv) {
  const opts = { write: false, check: false, stripHardBreaks: false, dupes: false, minDupeLength: DEFAULT_DUPE_MIN_LENGTH, paths: [], help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--write") opts.write = true;
    else if (arg === "--check") opts.check = true;
    else if (arg === "--strip-hard-breaks") opts.stripHardBreaks = true;
    else if (arg === "--dupes") opts.dupes = true;
    else if (arg === "-h" || arg === "--help") opts.help = true;
    else if (arg === "--min-dupe-length" || arg.startsWith("--min-dupe-length=")) {
      const raw = arg.includes("=") ? arg.slice(arg.indexOf("=") + 1) : argv[++i];
      const value = Number(raw);
      if (raw === undefined || !Number.isInteger(value) || value < 1) return { error: "--min-dupe-length needs a positive integer" };
      opts.minDupeLength = value;
    } else if (arg === "--") {
      opts.paths.push(...argv.slice(i + 1));
      break;
    } else if (arg.startsWith("-")) return { error: `unknown option ${arg}` };
    else opts.paths.push(arg);
  }
  return { opts };
}

const number = (n) => n.toLocaleString("en-US");

/** Run the CLI. Returns the exit code; `io` lets tests capture output. */
export function main(argv, io = {}) {
  const stdout = io.stdout ?? ((s) => process.stdout.write(s));
  const stderr = io.stderr ?? ((s) => process.stderr.write(s));
  const cwd = io.cwd ?? process.cwd();

  const parsed = parseArgs(argv);
  if (parsed.error) {
    stderr(`lite-cleanup: ${parsed.error}\n\n${USAGE}`);
    return 2;
  }
  const { opts } = parsed;
  if (opts.help) {
    stdout(USAGE);
    return 0;
  }
  if (opts.write && opts.check) {
    stderr("lite-cleanup: --write and --check cannot be combined\n");
    return 2;
  }
  if (opts.paths.length === 0) {
    stderr(`lite-cleanup: pass at least one file or directory\n\n${USAGE}`);
    return 2;
  }

  const { files, skipped, errors } = collect(opts.paths, cwd);
  for (const message of errors) stderr(`lite-cleanup: ${message}\n`);

  const mode = opts.write ? "write" : opts.check ? "check" : "dry run, nothing is written";
  stdout(`lite-cleanup (${mode})\n`);

  let changedCount = 0;
  let savedBytes = 0;
  let unchangedCount = 0;
  let skippedCount = 0;
  const loaded = [];
  for (const item of skipped) {
    skippedCount++;
    stdout(`skipped    ${item.path}  ${REASONS[item.reason]}\n`);
  }
  for (const absolute of files) {
    const shown = display(absolute, cwd);
    const read = readText(absolute);
    if (read.skip) {
      skippedCount++;
      stdout(`skipped    ${shown}  ${REASONS[read.skip]}\n`);
      continue;
    }
    loaded.push({ path: shown, text: read.text });
    const result = cleanText(read.text, { markdown: isMarkdownPath(absolute), stripHardBreaks: opts.stripHardBreaks });
    if (result.skipped) {
      skippedCount++;
      stdout(`skipped    ${shown}  ${REASONS[result.skipped]}\n`);
      continue;
    }
    if (result.text === read.text) {
      unchangedCount++;
      stdout(`unchanged  ${shown}\n`);
      continue;
    }
    const after = Buffer.byteLength(result.text, "utf8");
    const saved = read.bytes - after;
    changedCount++;
    savedBytes += saved;
    if (opts.write) {
      try {
        writeFileSync(absolute, result.text);
      } catch (error) {
        stderr(`lite-cleanup: could not write ${shown}: ${error.message}\n`);
        return 2;
      }
    }
    const verb = opts.write ? "wrote     " : "would change";
    stdout(`${verb} ${shown}  ${number(read.bytes)} -> ${number(after)} bytes (saved ${number(saved)})\n`);
  }

  if (opts.dupes) stdout(formatDupes(findDuplicateParagraphs(loaded, { minLength: opts.minDupeLength }), opts.minDupeLength));

  const label = opts.write ? "changed" : "would change";
  stdout(
    `\n${files.length + skipped.length} file(s) seen: ${changedCount} ${label}, ${unchangedCount} unchanged, ${skippedCount} skipped. ` +
      `Bytes saved: ${number(savedBytes)} (~${number(Math.round(savedBytes / 4))} tokens, rough estimate = bytes / 4, not a measurement).\n`,
  );
  if (errors.length > 0) return 2;
  return opts.check && changedCount > 0 ? 1 : 0;
}

function formatDupes({ groups, skipped }, minLength) {
  let text = `\nDuplicate paragraphs of ${minLength}+ characters (report only, nothing is deleted; a human decides):\n`;
  for (const item of skipped) text += `  not scanned ${item.file}  ${REASONS[item.reason]}\n`;
  if (groups.length === 0) return `${text}  none found\n`;
  groups.forEach((group, index) => {
    const first = group.text.split("\n")[0];
    const preview = first.length > 72 ? `${first.slice(0, 72)}...` : first;
    text += `  #${index + 1}  ${group.occurrences.length} occurrences, ${group.text.length} chars: ${preview}\n`;
    for (const occurrence of group.occurrences) text += `      ${occurrence.file}:${occurrence.line}\n`;
  });
  return text;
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
// stream quietly and let the run finish, so the exit code still reflects what it found
// and a --write run is never left half done. Any other stream error is still fatal.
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
