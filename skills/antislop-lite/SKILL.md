---
name: antislop-lite
description: UI work and context-file cleanup. Use whenever you build, restyle, extend or review a user interface (web page, landing page, pricing section, dashboard, form, navigation, component) in HTML/CSS, React/JSX, Vue, Svelte or Tailwind. Load it before writing, editing or critiquing any UI code, including small changes like adding a form or a button, even when design quality is not mentioned, and whenever the user names a level (lite, full, ultra). It gives the procedure that avoids the generic AI-default look (gradient washes, glass and glow everywhere, template hero plus card grid, dead buttons, invented stats) and the format for UI reviews. Also load it before you tidy, clean up, shorten or slim a file that is loaded into model context (CLAUDE.md, AGENTS.md, SKILL.md, prompt templates, docs), or when asked to cut its token cost. It has a safe whitespace cleanup script to run instead of rewriting the file by hand, and a duplicate-paragraph report. Not for backend, data, CLI or other non-UI work.
license: MIT
compatibility: The bundled scripts need Node.js 18 or newer and nothing else.
metadata:
  version: "0.1.1"
---

# antislop-lite

Two small tools in one skill.

- **Part A, UI work:** a short procedure that stops you from shipping the generic look models produce by default, and from shipping controls that do nothing.
- **Part B, file cleanup:** a script that removes whitespace bloat from files that get re-read every session. It cleans files on disk. It does not compress a live conversation.

## Precedence: this filters defaults, not choices

An explicit user request, an existing design system or a brand guide always wins. If the user asks for a gradient hero, build the gradient hero and skip the lecture. The rules below only decide what you do when nobody has decided. Reason: the point is to stop unexamined defaults, not to impose a taste.

This is also not a minimalism mandate. Stripping everything out yields bland grey boxes, which is just a different default. Aim for work whose every visual choice you can explain.

## Pick a level

| Level | Behaviour |
| --- | --- |
| `lite` | Purpose test, the three most common defaults (gradient wash, glass or glow on every surface, template layout) and working controls. |
| `full` (default) | Everything in Part A below, including states, accessibility, honest content and the verification step. |
| `ultra` | `full`, plus these as hard limits: glass on at most 1-2 elements, glow on at most 1-2 focus accents, 2-3 core colours plus 1 accent, one radius system. Going over any limit needs its own written justification in your reply. |

Use the level the user names ("ultra", "keep it lite") or the argument the skill was invoked with. With neither, use `full`. A skill only costs tokens when it loads, so the default can afford to be thorough.

## Part A: UI work

Building or restyling:

1. **Start from what exists.** Read the project's tokens, components and brand material first and reuse them. Without any, derive structure from the content: what the person must see, in what order.
2. **Settle type scale and spacing before decoration.** Hierarchy that comes from size, weight and space survives; hierarchy bolted on with effects does not.
3. **One accent, used on purpose.** Say where it appears and why.
4. **Let composition follow the content.** A three-tier pricing page may really have three columns. The problem is the template applied because it is the default, not the template itself.
5. **Run the purpose test in your reply.** For each non-trivial visual technique (gradient, shadow, blur, glow, animation, unusual radius, decorative illustration), state which purpose it serves: hierarchy, identity or readability. A technique with no purpose gets removed. Write this in the reply, not in code comments: comments rot, and one sentence per technique is what exposes decoration that has no reason.
6. **Build the states and the people rules** (`full` and up): hover, focus-visible, disabled, loading, empty and error states for what you made; keyboard reachable; text contrast at WCAG AA; layout that reflows on a narrow screen.
7. **Keep content honest** (`full` and up): no invented statistics, testimonials, customer logos or security and compliance badges. Placeholder content is visibly labelled as placeholder.
8. **Verify before saying done.** Every control you shipped does something or is removed. Run `ui-audit.mjs` (below) and then actually use the UI where you can. Say plainly what you did not exercise.

Reviewing existing UI: report findings ranked by severity, each with a location (`file:line` or component), and do not rewrite anything unless asked. Format and severity guide are in `references/antislop-ui.md`.

Read `references/antislop-ui.md` before non-trivial UI work, before any review, and whenever the level is `ultra`. It holds the detailed rule list with reasons, the state checklist and the review format.

## Part B: lite cleanup

Use it for `CLAUDE.md`, `AGENTS.md`, `SKILL.md`, prompt templates and docs, when asked to tidy or slim them. Run the script rather than rewriting the file by hand: it is faster, deterministic and cannot change the content.

```bash
node "<skill-dir>/scripts/lite-cleanup.mjs" CLAUDE.md docs/       # dry run, writes nothing
node "<skill-dir>/scripts/lite-cleanup.mjs" --write CLAUDE.md     # apply
node "<skill-dir>/scripts/lite-cleanup.mjs" --check docs/         # exit 1 if anything would change
node "<skill-dir>/scripts/lite-cleanup.mjs" --dupes CLAUDE.md docs/   # list duplicate paragraphs
```

Workflow: dry run, show the per-file byte counts, then `--write` if the user asked for the cleanup. Suggest reviewing `git diff` afterwards. Then run `--dupes` once on the same files and mention any hits, since a repeated paragraph usually costs more tokens than the whitespace did. `--dupes` is report only: show the `file:line` list and let the human decide, because a repeated paragraph is sometimes deliberate emphasis. Read `references/lite-cleanup.md` for what the script leaves alone, the flags and the limits.

It collapses blank-line runs, strips trailing whitespace and trims the end of the file, while leaving fenced code, YAML frontmatter, line endings and Markdown hard breaks (exactly two trailing spaces) exactly as they were.

## Running the scripts

Skill directory (Claude Code fills this in): `${CLAUDE_SKILL_DIR}`

Use that path for `<skill-dir>` in the commands above. If the line above is not a real path, use the folder that contains this `SKILL.md`; Codex lists this file's path next to the skill. Do not assume the working directory is the skill folder, and quote the path, since it may contain spaces.

```bash
node "<skill-dir>/scripts/ui-audit.mjs" src/        # heuristic scan, read-only
```

`ui-audit.mjs` prints `file:line` candidates for `href="#"`, empty `href`, `javascript:void`, empty click handlers and `lorem ipsum`. Its output is heuristic: it has false positives and misses. Treat each line as a lead to check, never as a verdict. Exit code 0 means nothing found, 1 means candidates found, 2 means a usage error.

If Node is not available (`node --version` fails), say so. For `ui-audit`, grep for the same patterns by hand. For cleanup, apply the rules by hand only to small files, never to large ones, and state in your report that the script could not be run.

## Reporting

- UI work: the purpose statements, the level used, what `ui-audit` found and what you fixed or kept on purpose, and what you did not exercise.
- Cleanup: per-file bytes before and after. A token figure is acceptable only labelled as a rough estimate (bytes / 4). Do not promise a percentage saving.
- Be clear that cleanup changes files on disk. For compression of a live conversation at the proxy level, point to 9Router or OmniRoute.
