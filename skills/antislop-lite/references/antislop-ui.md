# Antislop UI: detailed rules

Read this before non-trivial UI work, before reviewing UI, and whenever the level is `ultra`. The short version lives in `SKILL.md`.

Contents: precedence, defaults and why they are a problem, positive direction, the purpose test, states and people rules, honest content, verification, review mode, level table.

## Precedence

The rules here filter defaults, not choices. Order of authority, highest first:

1. What the user explicitly asked for in this conversation.
2. The project's existing design system, tokens and components.
3. A brand guide or reference the user supplied.
4. This skill.

If the user wants a gradient hero, a glass card or a bento grid, build it well and do not comment on it. If an existing component library already uses pill buttons everywhere, follow it. The skill matters when nobody has decided yet.

## Defaults to catch, and why each one hurts

These are the patterns models reach for when nothing in the brief pushes back. Each is acceptable when it is a decision. It is a problem when it is a reflex.

| Default | Why it is a problem | When it is fine |
| --- | --- | --- |
| Blue-purple gradient wash on hero, background or buttons | Instantly reads as generic, and says nothing about the product. | The gradient encodes something (a data scale, a brand mark) or the brand already owns it. |
| Glass (blur plus translucent fill) on every surface | Lowers contrast and legibility, and flattens hierarchy because everything floats. | One or two elements that really sit over changing content, such as a sticky header over imagery. |
| Glow on every element | Glow means "look here". When everything glows, nothing is singled out. | One or two focus accents. |
| Large soft shadow on every component | Removes the signal that distinguishes raised from flat. | Elevation that maps to real layering: menus, dialogs, drag handles. |
| Pill radius everywhere | A radius is a system. Mixing sizes at random looks accidental. | A single deliberate radius scale applied by component size. |
| Palette sprawl | Many hues compete, so the accent stops working. | Data visualisation that needs categorical colours. |
| Template composition: hero plus three identical cards, bento mosaic, fake terminal hero, "Trusted by" logo bar, three pricing columns | The structure came from habit, not from what this page has to say. | The content really is a three-tier price list, or the logos are real and the customers agreed. |

## Positive direction

Avoiding defaults is half the job. Without a positive direction the result is bland, so do these as well:

- **Content first.** List what the person must find, decide or do on this screen, in order. Lay out from that list.
- **Reuse the project's tokens and components.** Look for design tokens, a theme file, an existing component library and brand material before inventing values.
- **Fix scales before decoration.** Choose a type scale (a handful of sizes with a clear ratio) and a spacing scale (for example multiples of 4 or 8). Most hierarchy should come from these two.
- **One accent, on purpose.** Pick it, name where it is used (primary action, current state, a key figure) and keep it out of everything else.
- **Contrast of weight and size beats contrast of effect.** Try a heavier weight or a bigger size before adding a shadow.

## The purpose test

For each non-trivial visual technique you used, state in your reply which purpose it serves:

- **Hierarchy:** it tells the eye what matters first.
- **Identity:** it makes this product recognisably itself.
- **Readability:** it makes content easier to read or scan.

A technique that serves none of these is removed. Techniques that count: gradients, shadows, blur, glow, animation, unusual radii, decorative illustration, ornamental borders, custom fonts.

Example reply fragment: "Purpose check: 1px dividers and larger numerals give the totals row hierarchy. The teal accent appears only on the primary action (identity). Body text is 16px at 1.6 line height (readability). I removed the background gradient because it served none of the three."

Put this in the reply and not in code comments. Comments go stale and nobody reads them. One sentence per technique is the cheapest way to notice a technique that has no sentence.

## States and people rules (`full` and `ultra`)

For everything you build:

- **Interactive states:** hover, active, focus-visible, disabled, loading. Loading also blocks double submits. Never remove the focus outline without replacing it with something equally visible.
- **Data states:** empty (say what to do next), error (say what went wrong and how to recover) and loading, for every list, form and async region.
- **Keyboard:** every control reachable with Tab in a sensible order and operable with Enter or Space. Use real `button` and `a` elements, not clickable `div`s.
- **Contrast:** WCAG 2.x AA. Normal text 4.5:1. Large text (about 24px, or about 19px bold) 3:1. Borders of inputs and meaningful icons 3:1.
- **Narrow screens:** reflows to a 320px-wide viewport without horizontal scrolling. Touch targets at least 24 by 24 CSS pixels (bigger is better).
- **Motion:** honour `prefers-reduced-motion` for anything that moves a lot.

These are the checks people notice only when they fail, which is why they are on the list.

## Honest content (`full` and `ultra`)

- No invented statistics, testimonials, customer names or logos, ratings, security or compliance claims (SOC 2, "bank-grade", "99.99% uptime"), or award badges.
- Placeholder content is visibly labelled so nobody ships it by accident: "Sample data", "Placeholder: replace with a real quote".
- If the real number is not available, leave the section out rather than filling it with something plausible.

Why: a fabricated claim in a mock-up tends to survive into production, and some of these claims carry legal weight.

## Verification before "done"

Every shipped control does something or is removed. That includes navbar entries with no destination, buttons with no handler, tabs with no panel, and "learn more" links to nowhere.

1. Run the scanner: `node "<skill-dir>/scripts/ui-audit.mjs" <files or dirs>`. It lists candidates with `file:line`. It is a heuristic: it misses handlers wired to functions that do nothing and attributes split over several lines, and it flags legitimate code such as a deliberate `#` link. Check each hit and keep the ones that are real. Piping its output through `head` is safe: it stops writing quietly when the reader closes and keeps its exit code.
2. Use the UI. Click every control, Tab through the page, narrow the window. If you cannot run it (no browser, no dev server), say so and claim only what you checked by reading.

## Review mode

When asked to review existing UI:

- Report findings ranked by severity, each with a location (`file:line`, or component and screen when there is no file). Do not edit anything unless asked.
- Severity guide:
  - **High:** a control that does nothing; a fabricated claim, statistic or logo; text or controls that fail contrast or cannot be used from the keyboard.
  - **Medium:** a missing state (loading, empty, error, disabled, focus); a template layout or default effect used with no purpose; a palette or radius system that drifts.
  - **Low:** polish, inconsistency, or a technique with a weak purpose.
- One line per finding: location, what is wrong, why it matters, a suggested fix.
- Finish with what you did not check (for example "did not run the app").

Respect precedence: a default the user asked for, or that the project's design system dictates, is not a finding.

## Levels

| Level | What you do |
| --- | --- |
| `lite` | Purpose test; no gradient wash, no glass or glow everywhere, no template layout; every control works or is removed. |
| `full` (default) | Everything on this page: positive direction, purpose test, states and people rules, honest content, verification, review mode. |
| `ultra` | `full`, and these are hard limits: glass on at most 1-2 elements; glow on at most 1-2 focus accents; 2-3 core colours plus 1 accent; one radius system. Exceeding any limit needs its own justification in your reply, stated individually. |

The level comes from the user's words or from the argument the skill was invoked with. Default `full`.
