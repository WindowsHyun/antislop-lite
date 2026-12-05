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

Codex picks up changes automatically; restart it if the skill does not appear. Invoke it explicitly with `/skills` or by typing `$antislop-lite` in your prompt.

Codex can also choose a skill on its own from its description. With many skills installed, though, the description the model sees can be cut down to a few words, and then it will not pick this one unprompted. To have it used without typing `$antislop-lite`, add a line to the repository's `AGENTS.md`:

```markdown
For any UI work (building, restyling or reviewing pages and components) and when tidying context files such as CLAUDE.md or AGENTS.md, use the `antislop-lite` skill.
```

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

Example prompts:

```text
Build a pricing section in pricing.html. Use the ultra level.
Review the UI in index.html.                      (reports only, changes nothing)
Clean up the whitespace in CLAUDE.md.             (dry run first, then --write)
Slim down AGENTS.md, it is loaded every session.  (cleanup plus a duplicate-paragraph report)
```

To invoke it by name: `/antislop-lite:antislop-lite ultra` (Claude Code plugin), `/antislop-lite ultra` (Claude Code standalone skill) or `$antislop-lite` (Codex).

## How it was checked

Beyond the unit tests, the skill was run in real headless sessions on Windows (Claude Code 2.1.336 with Sonnet, Codex CLI 0.172.0). These are small samples, not a benchmark.

- **Claude Code, automatic loading.** With this plugin loaded through `--plugin-dir` and no user-level plugins, six prompts that should load the skill did (build a pricing section, review a page, restyle a landing page, add a login form, clean up `CLAUDE.md`, slim down `CLAUDE.md`), and two that should not (a JavaScript bug fix, an SQL query) did not. An earlier wording of the description loaded for the cleanup prompt only and missed the UI prompts, which is why the description now leads with when to use it. In a second setup with 15 plugins and 107 skills installed, three of those prompts (build, review, cleanup) were run and all three loaded the skill.
- **Claude Code, behaviour.**
  - Review: it read the reference, ran `ui-audit.mjs`, reported findings by severity with `file:line`, and left the file untouched.
  - Build at `ultra`: the page had no gradients, glass or shadows, it had focus-visible and narrow-screen rules and labelled its placeholder prices, and the reply listed the purpose of each technique and the tally against the limits.
  - Cleanup: dry run, then `--write`. Fenced code and the Markdown hard break survived.
- **Codex.** The skill is discovered from `.agents/skills`. Invoked with `$antislop-lite`, and again with only the `AGENTS.md` line shown above, it ran the scripts and gave the same cleanup result. With neither, in a setup with many other skills installed, Codex did not choose it, and its hand edit of the same file changed the contents of a code block.
- **Not checked:** macOS and Linux sessions, other models, installing through the marketplace commands (the plugin was loaded with `--plugin-dir`), and symbolic-link handling on Windows (those two tests are skipped there).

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

사용:

- UI 작업은 평소처럼 요청하면 됩니다. 단계는 "ultra 레벨로", "lite로"처럼 말하면 되고 기본은 `full`입니다.
- "index.html UI 리뷰해줘"라고 하면 고치지 않고 심각도순으로 위치(`file:line`)와 함께 지적만 합니다.
- "CLAUDE.md 공백 정리해줘"라고 하면 미리보기(dry run)를 먼저 보여 주고, 요청한 경우에만 `--write`로 적용한 뒤 중복 문단을 한 번 확인합니다.
- 이름으로 직접 부르려면 Claude Code 플러그인은 `/antislop-lite:antislop-lite ultra`, Claude Code 단독 스킬은 `/antislop-lite ultra`, Codex는 `$antislop-lite`입니다.

Codex에서 자동으로 쓰게 하려면: 스킬이 많이 설치된 환경에서는 Codex가 모델에게 보여 주는 설명문이 몇 단어로 잘려서 이 스킬을 스스로 고르지 못할 수 있습니다. `$antislop-lite`로 직접 부르거나, 저장소의 `AGENTS.md`에 아래 한 줄을 넣으세요.

```markdown
UI 작업(페이지·컴포넌트 제작, 수정, 리뷰)과 CLAUDE.md·AGENTS.md 같은 컨텍스트 파일 정리에는 `antislop-lite` 스킬을 사용한다.
```

스크립트만 따로 쓰기:

```bash
node skills/antislop-lite/scripts/lite-cleanup.mjs CLAUDE.md            # 미리보기, 아무것도 쓰지 않음
node skills/antislop-lite/scripts/lite-cleanup.mjs --write CLAUDE.md    # 적용
node skills/antislop-lite/scripts/lite-cleanup.mjs --dupes CLAUDE.md    # 중복 문단 보고(삭제하지 않음)
node skills/antislop-lite/scripts/ui-audit.mjs src/                     # 죽은 링크·빈 핸들러 후보 찾기(휴리스틱)
```

검증 범위와 한계는 위의 "How it was checked" 절에 있습니다.

## License

MIT, see [`LICENSE`](LICENSE).
