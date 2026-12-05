# antislop-lite

One agent skill for Claude Code and OpenAI Codex CLI, with two parts:

- **Antislop UI.** A short procedure the agent follows while building, restyling or reviewing UI, so it does not fall back to the generic "AI-made" look (blue-purple gradient washes, glass and glow on everything, template hero plus card grid, dead buttons, invented stats). It filters defaults, not choices: an explicit request, an existing design system or a brand guide always wins. Includes `ui-audit.mjs`, a heuristic scanner for controls that look dead.
- **Lite cleanup.** `lite-cleanup.mjs` removes blank-line and trailing-space bloat from files that get loaded into model context over and over (`CLAUDE.md`, `AGENTS.md`, `SKILL.md`, prompt templates, docs), and can list duplicate paragraphs for a human to review. Safe by default: dry run, fenced code and frontmatter untouched, line endings preserved.

Zero dependencies. The scripts are plain Node.js (18 or newer) using only the standard library.

## What this is not

A skill cannot intercept API requests. The lite cleanup here cleans **files on disk**; it does not compress a live conversation or the requests your tool sends. If you want compression at the proxy level, look at [9Router](https://github.com/decolua/9router) or [OmniRoute](https://github.com/cheaper-inference/OmniRoute), which do that inside a router.

No savings figure is promised. The script reports bytes before and after for each file, plus a token figure clearly labelled as a rough estimate (bytes divided by 4). How much it saves depends entirely on how messy your files are.

## Install

The skill lives in `skills/antislop-lite/`. That folder is self-contained, so copying just it into a skills directory works.

### Claude Code

Plugin marketplace (the repo is both a plugin and a one-plugin marketplace):

```bash
claude plugin marketplace add WindowsHyun/antislop-lite
claude plugin install antislop-lite@antislop-lite
```

Inside a session the same steps are `/plugin marketplace add WindowsHyun/antislop-lite` and `/plugin install antislop-lite@antislop-lite`. A plugin skill is namespaced, so you invoke it as `/antislop-lite:antislop-lite`.

Or copy the folder as a standalone skill:

```bash
# personal, all your projects
cp -r skills/antislop-lite ~/.claude/skills/antislop-lite

# one project, commit it so your team gets it too
cp -r skills/antislop-lite <your-project>/.claude/skills/antislop-lite
```

A standalone skill is invoked as `/antislop-lite`. Claude Code also loads it on its own when the task matches the description.

### Codex CLI

Copy the folder into one of the directories Codex scans:

```bash
# user level, all repositories
cp -r skills/antislop-lite ~/.agents/skills/antislop-lite

# repository level
cp -r skills/antislop-lite <your-repo>/.agents/skills/antislop-lite
```

Codex picks up changes automatically; restart it if the skill does not appear. Invoke it explicitly with `/skills` or by typing `$antislop-lite`, or let Codex choose it from the description.

### Either agent, with the `skills` CLI

```bash
npx skills add WindowsHyun/antislop-lite --skill antislop-lite
```

This is the cross-agent installer from [vercel-labs/skills](https://github.com/vercel-labs/skills). It asks which agents to install to (Claude Code and Codex are both supported), installs into the current project by default, and takes `-g` for a user-level install. It requires Node.js 22.20 or newer and collects anonymous usage data; set `DISABLE_TELEMETRY=1` to turn that off.

## Use

Ask for UI work as usual, or name the skill. Pick a level by saying it (`ultra`, `keep it lite`) or by passing it as the argument when you invoke the skill. Default is `full`.

| Level | Behaviour |
| --- | --- |
| `lite` | Purpose test, the three most common defaults (gradient wash, glass or glow on every surface, template layout), and working controls. |
| `full` | Everything: positive direction, purpose test, states and accessibility, honest content, verification. |
| `ultra` | `full`, with numeric caps as hard limits: glass on at most 1-2 elements, glow on at most 1-2 focus accents, 2-3 core colours plus 1 accent, one radius system. Exceeding one needs its own written justification. |

Ask the agent to review a UI and it reports findings ranked by severity with locations, without rewriting anything.

## The scripts

Both work without the agent. Paths below are from the repository root; quote paths that contain spaces.

```bash
# Lite cleanup: dry run by default
node skills/antislop-lite/scripts/lite-cleanup.mjs CLAUDE.md docs/
node skills/antislop-lite/scripts/lite-cleanup.mjs --write CLAUDE.md
node skills/antislop-lite/scripts/lite-cleanup.mjs --check docs/        # exit 1 if anything would change, for CI
node skills/antislop-lite/scripts/lite-cleanup.mjs --dupes CLAUDE.md docs/   # report only, deletes nothing

# UI audit: heuristic, read-only
node skills/antislop-lite/scripts/ui-audit.mjs src/
```

What `lite-cleanup` does and leaves alone:

- Collapses blank-line runs, strips trailing spaces and tabs, trims trailing blank lines to one final newline.
- Leaves fenced code byte for byte (backtick and tilde fences, 4+ markers, indented fences). A fence closes only on a marker run of the same character and at least the opener's length. If a fence never closes, the file is left untouched and the report says so.
- Leaves a leading YAML frontmatter block untouched.
- Keeps CRLF as CRLF and LF as LF. Never adds a final newline to a file that had none.
- Keeps exactly two trailing spaces (a Markdown hard line break) in `.md` and `.mdx` files; `--strip-hard-breaks` removes them anyway.
- Skips binary files, files that are not valid UTF-8, symbolic links, and anything under `node_modules` or `.git`. Never empties a file. Never deletes anything. A second run changes nothing.

`ui-audit` reports `file:line` candidates for `href="#"`, empty `href`, `javascript:void`, empty click handlers and `lorem ipsum`. It is a heuristic with false positives and misses. It supplements actually using the UI and does not replace it. Exit code 0 means nothing found, 1 candidates found, 2 usage error.

## Development

```bash
node --test
```

Tests use the built-in `node:test` runner; there is nothing to install.

## Credits

- The `full` Antislop UI rule text derives from upstream 9Router pull request [#4506](https://github.com/decolua/9router/pull/4506), "feat: antislop UI filter in Token Saver", by `@royhanmh` (MIT).
- The lite/ultra split follows the `antislop-ui` output style of [OmniRoute](https://github.com/cheaper-inference/OmniRoute) (MIT).
- The lite cleanup idea follows OmniRoute's Lite compression mode; the script here is an independent implementation.

Full attribution and the upstream licence notices are in [`NOTICE.md`](NOTICE.md).

## 한국어 요약

**antislop-lite**는 Claude Code와 Codex CLI에서 함께 쓰는 에이전트 스킬입니다.

- **Antislop UI:** UI를 만들거나 고치거나 검토할 때 "AI가 만든 티가 나는" 기본값(보라-파랑 그라데이션, 모든 곳의 유리/글로우 효과, 템플릿 같은 히어로+카드 그리드, 동작하지 않는 버튼, 지어낸 통계)으로 돌아가지 않게 하는 절차입니다. 사용자의 명시적 요청, 기존 디자인 시스템, 브랜드 가이드가 항상 우선합니다. `lite`/`full`/`ultra` 단계를 지원하고 기본은 `full`입니다.
- **Lite cleanup:** `CLAUDE.md`, `AGENTS.md`, `SKILL.md`, 프롬프트 템플릿처럼 반복해서 컨텍스트에 로드되는 파일의 불필요한 빈 줄과 줄 끝 공백을 정리합니다. 기본은 dry run이고, 코드 펜스와 frontmatter는 건드리지 않습니다. 디스크의 파일만 정리하며, 진행 중인 대화를 압축하지는 않습니다. 프록시 수준 압축은 9Router나 OmniRoute를 참고하세요.

설치:

```bash
# Claude Code (플러그인 마켓플레이스)
claude plugin marketplace add WindowsHyun/antislop-lite
claude plugin install antislop-lite@antislop-lite

# Claude Code (개인 스킬로 복사) / Codex (사용자 수준으로 복사)
cp -r skills/antislop-lite ~/.claude/skills/antislop-lite
cp -r skills/antislop-lite ~/.agents/skills/antislop-lite

# 두 에이전트 공통 (Node.js 22.20 이상)
npx skills add WindowsHyun/antislop-lite --skill antislop-lite
```

## License

MIT, see [`LICENSE`](LICENSE).
