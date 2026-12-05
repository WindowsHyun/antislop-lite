# Notice and attribution

antislop-lite is MIT licensed (see `LICENSE`). Parts of it build on the work of others, credited here.

## Antislop UI rules

The `full` level rule text derives from the upstream 9Router pull request #4506, "feat: antislop UI filter in Token Saver", by `@royhanmh`:

- https://github.com/decolua/9router/pull/4506
- Repository license: MIT, `Copyright (c) 2024-2026 decolua and contributors`

The `lite` and `ultra` level split follows the `antislop-ui` output style of OmniRoute:

- https://github.com/cheaper-inference/OmniRoute
- Repository license: MIT, `Copyright (c) 2026 Cheaper Inference - Created by Diego Souza https://github.com/diegosouzapw`
- OmniRoute's own source notes that it ported its text from the 9Router antislop work.

In this repository the rules were restructured from a list of prohibitions into a working procedure, and extended (precedence rule, positive direction, concrete purpose test, states and accessibility rules, honest-content rules, verification script, review mode). Those additions are original to this repository.

## Lite cleanup

The idea follows OmniRoute's Lite compression mode (`collapseWhitespace`). `scripts/lite-cleanup.mjs` is an independent implementation, written for files on disk rather than request bodies, with its own fence, frontmatter, line-ending and Markdown hard-break handling. The duplicate paragraph report is the report-only counterpart of OmniRoute Lite's `dedupSystemPrompt` and `removeRedundantContent` ideas.

The original idea of both features came from a 9Router fork's Token Saver, which applies them to API request bodies inside a router. This skill cannot do that: a skill cannot intercept requests. For proxy-level compression use 9Router or OmniRoute.

## MIT license text of the upstream projects

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
