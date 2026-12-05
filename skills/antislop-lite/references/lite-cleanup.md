# Lite cleanup: details

Read this when running `scripts/lite-cleanup.mjs` and you need the exact behaviour, the flags or the limits.

Contents: what it does, what it never touches, flags and exit codes, which files it picks up, duplicate report, limits, manual fallback.

## What it does

A conservative whitespace pass for files that get loaded into model context again and again, where bloat costs tokens every session:

- Collapses runs of blank lines (two or more) into one blank line.
- Strips trailing spaces and tabs.
- Trims trailing blank lines at the end of the file to a single final newline.

It is plain text processing. It cannot summarise, reword or reorder anything, which is the reason to prefer it over "rewrite this file but tidier": the content stays exactly as written, and the run is deterministic.

It cleans files on disk. It does not compress a live conversation. For proxy-level compression of requests as they are sent, look at 9Router or OmniRoute.

## What it never touches, and why

| Left alone | Why |
| --- | --- |
| Content inside fenced code (backtick or tilde fences, 4+ markers, indented fences) | Whitespace in code is often significant and always the author's. A fence closes only on a marker run of the same character and at least the opener's length. |
| A leading YAML frontmatter block (`---` ... `---`) | Block scalars make whitespace significant. |
| Line endings | CRLF stays CRLF, LF stays LF, line by line, so the diff contains only the cleanup. |
| Exactly two trailing spaces on a non-empty line in `.md`, `.mdx`, `.mdc`, `.markdown` | That is a Markdown hard line break; stripping it changes how the text renders. Use `--strip-hard-breaks` to remove them anyway. Three or more trailing spaces are not a hard break and are stripped. |
| Files with an unterminated fence | Code cannot be told from prose, so the whole file is left untouched and the report says so. |
| Binary files (NUL byte), files that are not valid UTF-8, symbolic links | Safety. A lossy rewrite would corrupt the file, and following a link could write outside the paths you gave. |
| A file whose cleaned result would be empty | The script never empties a file. |

A byte order mark at the start of a file is kept.

## Flags and exit codes

```
node lite-cleanup.mjs [options] <file-or-dir>...
  --write               apply the changes
  --check               exit 1 if any file would change (writes nothing; for CI)
  --strip-hard-breaks   in Markdown, also strip the two-space hard line break
  --dupes               also list exact duplicate paragraphs (report only)
  --min-dupe-length N   minimum paragraph length for --dupes (default 80)
```

Default is a dry run. `--write` and `--check` cannot be combined. A second run changes nothing (idempotent).

Exit codes: `0` ok, `1` with `--check` when a file would change, `2` for a usage error or a path that does not exist.

Per file the report shows bytes before, bytes after and bytes saved. The summary adds a token figure labelled as a rough estimate (bytes divided by 4). That figure is not a measurement, and no percentage saving is promised: it depends entirely on how messy the files were.

## Which files it picks up

- Given a directory, it walks it and processes files ending in `.md`, `.mdx`, `.mdc`, `.markdown`, `.txt`, `.prompt`, `.prompty`, `.tmpl`, `.tpl`, skipping `node_modules` and `.git`.
- A file you name explicitly is processed whatever its extension (still skipping binary files, symlinks and anything under `node_modules` or `.git`).
- With no paths it exits with a usage error rather than guessing what to clean.
- It only writes to the files it was pointed at. It never creates or deletes files.

## Duplicate paragraph report (`--dupes`)

Lists exact duplicate paragraphs (runs of non-blank lines) of at least 80 characters, outside fenced code and frontmatter, within a file and across all files given, with `file:line` for each occurrence. Trailing whitespace and line-ending style are ignored when comparing.

It never deletes anything. Show the list and let the human decide, because a repeated paragraph is sometimes deliberate (a safety warning repeated where it matters, an instruction restated for emphasis). When the user does want one removed, make that edit yourself and keep the remaining occurrence where it is most useful.

Files with an unterminated fence are not scanned for duplicates, and the report says so.

## Limits

- Indented (four-space) code blocks and `<pre>` blocks are not recognised as code. Blank-line runs and trailing spaces inside them are cleaned like prose. Review the diff if a file has these.
- Fence detection is line based. A line that looks like a fence opener (three or more backticks or tildes at the start of a line, at any indentation) is treated as one. This only ever protects more text, at the price of leaving an odd file untouched.
- Only whitespace is changed. Repeated or low-value content is a human judgement: use `--dupes` and decide.
- Nothing here measures token usage. The estimate is bytes divided by 4.
- Closed output pipe (applies to `lite-cleanup.mjs` and `ui-audit.mjs`): if the reader closes early, as with `| head`, the script stops writing to stdout quietly, prints no stack trace, and still runs to completion. The exit code therefore still reflects what the run found (`1` for `--check` with changes or `ui-audit` with candidates), and a `--write` run is never left half applied. The shell may still report the exit status of the last command in the pipeline instead, for example `head`'s.

## If Node is not available

Say so in your report. On a small file you may apply the same rules by hand: collapse two or more blank lines into one, strip trailing spaces and tabs outside code fences and frontmatter, keep exactly-two-space hard breaks in Markdown, keep line endings, end with a single newline. Do not do this on large files, and state that the script could not be run.
