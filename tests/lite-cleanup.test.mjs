import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { cleanText, findDuplicateParagraphs, main } from "../skills/antislop-lite/scripts/lite-cleanup.mjs";
import { runWithReaderClosingEarly } from "./helpers.mjs";

const SCRIPT = fileURLToPath(new URL("../skills/antislop-lite/scripts/lite-cleanup.mjs", import.meta.url));
const md = { markdown: true };
const clean = (text, options) => cleanText(text, options).text;

describe("cleanText: whitespace", () => {
  it("collapses 3+ newlines to one blank line and strips trailing spaces and tabs", () => {
    assert.equal(clean("a  \n\n\n\nb\t\nc"), "a\n\nb\nc");
  });

  it("keeps a single blank line and returns the same string when nothing changes", () => {
    const s = "a\n\nb\n";
    assert.equal(cleanText(s).text, s);
    assert.equal(cleanText(s).skipped, null);
  });

  it("turns a whitespace-only line into a blank line", () => {
    assert.equal(clean("a\n   \n\t\nb"), "a\n\nb");
  });

  it("is idempotent", () => {
    const messy = "---\ntitle: x  \n---\n\n\n# T  \n\n\n\ntext  \nmore\n\n```js\nx   \n\n\n\ny\n```\n\n\nend  \n\n\n";
    for (const options of [{}, md, { markdown: true, stripHardBreaks: true }]) {
      const once = clean(messy, options);
      assert.equal(clean(once, options), once);
    }
  });
});

describe("cleanText: line endings", () => {
  it("keeps CRLF as CRLF (built in the test, independent of checkout settings)", () => {
    assert.equal(clean("a \r\n\r\n\r\n\r\nb"), "a\r\n\r\nb");
    assert.equal(clean("a \r\nb\t\r\n"), "a\r\nb\r\n");
  });

  it("never introduces CR into an LF file and never removes it from a CRLF file", () => {
    const lf = clean("a  \n\n\n\nb\n");
    assert.ok(!lf.includes("\r"));
    const crlf = clean("a  \r\n\r\n\r\n\r\nb\r\n");
    assert.equal(crlf, "a\r\n\r\nb\r\n");
  });

  it("preserves mixed endings line by line", () => {
    assert.equal(clean("a \r\nb \nc\r\n"), "a\r\nb\nc\r\n");
  });
});

describe("cleanText: end of file", () => {
  it("collapses trailing blank lines to a single final newline", () => {
    assert.equal(clean("a\n\n\n\n"), "a\n");
    assert.equal(clean("a\r\n\r\n\r\n"), "a\r\n");
    assert.equal(clean("a\n\n  "), "a\n");
  });

  it("does not add a final newline to a file that had none", () => {
    assert.equal(clean("a  "), "a");
    assert.equal(clean("a\n\nb  "), "a\n\nb");
    assert.equal(cleanText("a").text, "a");
  });

  it("never empties a file", () => {
    const blank = "   \n\n\n  ";
    assert.deepEqual(cleanText(blank), { text: blank, skipped: "would-empty" });
    assert.equal(cleanText("").text, "");
  });

  it("keeps a byte order mark", () => {
    assert.equal(clean("﻿a  \n\n\n\nb"), "﻿a\n\nb");
  });
});

describe("cleanText: fenced code is left byte for byte", () => {
  const body = "x = 1   \n\n\n\ny = 2  ";

  it("backtick fences", () => {
    const s = `intro  \n\n\n\n\`\`\`py\n${body}\n\`\`\`\n\n\n\nend  `;
    assert.equal(clean(s), `intro\n\n\`\`\`py\n${body}\n\`\`\`\n\nend`);
  });

  it("tilde fences", () => {
    const s = `intro  \n\n\n\n~~~\n${body}\n~~~\n\n\n\nend`;
    assert.equal(clean(s), `intro\n\n~~~\n${body}\n~~~\n\nend`);
  });

  it("a 4-backtick fence is not closed by a 3-backtick line inside it", () => {
    const inner = "```\nstill code   \n\n\n\n```";
    const s = `a  \n\n\n\n\`\`\`\`md\n${inner}\n\`\`\`\`\n\n\n\nb  `;
    assert.equal(clean(s), `a\n\n\`\`\`\`md\n${inner}\n\`\`\`\`\n\nb`);
  });

  it("a longer closer closes the fence", () => {
    const s = "```\ncode  \n`````\n\n\n\nafter  ";
    assert.equal(clean(s), "```\ncode  \n`````\n\nafter");
  });

  it("a backtick line does not close a tilde fence, and the other way round", () => {
    const tilde = "~~~\ncode  \n```\nmore  \n~~~\n\n\n\nz";
    assert.equal(clean(tilde), "~~~\ncode  \n```\nmore  \n~~~\n\nz");
    const tick = "```\ncode  \n~~~\nmore  \n```\n\n\n\nz";
    assert.equal(clean(tick), "```\ncode  \n~~~\nmore  \n```\n\nz");
  });

  it("fences indented up to 3 spaces, and fences nested in list items", () => {
    assert.equal(clean("a\n\n\n\n   ```\n   x  \n   ```\n\n\n\nb"), "a\n\n   ```\n   x  \n   ```\n\nb");
    assert.equal(clean("1. step\n\n\n\n    ```sh\n    x  \n\n\n\n    y\n    ```\n"), "1. step\n\n    ```sh\n    x  \n\n\n\n    y\n    ```\n");
  });

  it("a fence marker inside inline code is not a fence", () => {
    assert.equal(clean("use ```x``` here  \n\n\n\nok"), "use ```x``` here\n\nok");
  });

  it("an unterminated fence leaves the whole file untouched and says so", () => {
    for (const marker of ["```", "~~~", "````"]) {
      const s = `a  \n\n\n\n${marker}py\nx`;
      assert.deepEqual(cleanText(s), { text: s, skipped: "unterminated-fence" });
    }
    const shortCloser = "````\ncode\n```\n";
    assert.equal(cleanText(shortCloser).skipped, "unterminated-fence");
  });
});

describe("cleanText: YAML frontmatter", () => {
  it("leaves the frontmatter block byte for byte and cleans the body", () => {
    const front = "---\nname: x  \nnotes: |\n  keep   \n\n\n\n  this\n---\n";
    assert.equal(clean(`${front}\n\n\n# Title   \n`, md), `${front}\n# Title\n`);
  });

  it("accepts a closing ... line and keeps CRLF frontmatter", () => {
    const front = "---\r\na: 1  \r\n...\r\n";
    assert.equal(clean(`${front}body   \r\n`, md), `${front}body\r\n`);
  });

  it("a lone --- with no closing line is just a rule, not frontmatter", () => {
    assert.equal(clean("---\nfoo  \n"), "---\nfoo\n");
  });

  it("only a block at the very start counts", () => {
    assert.equal(clean("\n---\na  \n---\n"), "\n---\na\n---\n");
  });
});

describe("cleanText: Markdown hard line breaks", () => {
  it("keeps exactly two trailing spaces in Markdown files", () => {
    assert.equal(clean("one  \ntwo   \nthree \nfour\t\n", md), "one  \ntwo\nthree\nfour\n");
  });

  it("strips them in non-Markdown files", () => {
    assert.equal(clean("one  \ntwo\n"), "one\ntwo\n");
  });

  it("strips them in Markdown when asked", () => {
    assert.equal(clean("one  \ntwo\n", { markdown: true, stripHardBreaks: true }), "one\ntwo\n");
  });

  it("a whitespace-only line is blank, not a hard break", () => {
    assert.equal(clean("a\n  \nb\n", md), "a\n\nb\n");
  });
});

describe("findDuplicateParagraphs", () => {
  const para = "This paragraph is intentionally long enough to pass the minimum length threshold of eighty chars.";

  it("finds duplicates within a file and across files with line numbers", () => {
    const a = `# A\n\n${para}\n\nother\n\n${para}\n`;
    const b = `${para}\n`;
    const { groups } = findDuplicateParagraphs([{ path: "a.md", text: a }, { path: "b.md", text: b }]);
    assert.equal(groups.length, 1);
    assert.deepEqual(groups[0].occurrences, [
      { file: "a.md", line: 3 },
      { file: "a.md", line: 7 },
      { file: "b.md", line: 1 },
    ]);
  });

  it("ignores short paragraphs, fenced code and frontmatter", () => {
    const text = `---\nnote: ${para}\n---\n\n\`\`\`\n${para}\n\`\`\`\n\nshort\n\nshort\n\n${para}\n`;
    const { groups } = findDuplicateParagraphs([{ path: "a.md", text }]);
    assert.deepEqual(groups, []);
  });

  it("honours minLength and is not fooled by trailing spaces or CRLF", () => {
    const { groups } = findDuplicateParagraphs(
      [{ path: "a", text: "same text here\n\nsame text here  \r\n" }],
      { minLength: 5 },
    );
    assert.equal(groups.length, 1);
  });

  it("skips files with an unterminated fence instead of guessing", () => {
    const { groups, skipped } = findDuplicateParagraphs([{ path: "a.md", text: `${para}\n\n${para}\n\n\`\`\`\nx` }]);
    assert.deepEqual(groups, []);
    assert.deepEqual(skipped, [{ file: "a.md", reason: "unterminated-fence" }]);
  });
});

describe("main (CLI)", () => {
  const dirs = [];
  const sandbox = () => {
    const dir = mkdtempSync(path.join(tmpdir(), "lite-cleanup-"));
    dirs.push(dir);
    return dir;
  };
  after(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });
  const run = (args, cwd) => {
    let out = "";
    let err = "";
    const code = main(args, { cwd, stdout: (s) => (out += s), stderr: (s) => (err += s) });
    return { code, out, err };
  };
  // Three trailing spaces: in a .md file exactly two would be a hard line break and be kept.
  const messy = "a   \n\n\n\nb\n";

  it("dry run reports and writes nothing", () => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "x.md"), messy);
    const { code, out } = run(["x.md"], dir);
    assert.equal(code, 0);
    assert.match(out, /would change\s+x\.md\s+10 -> 5 bytes \(saved 5\)/);
    assert.equal(readFileSync(path.join(dir, "x.md"), "utf8"), messy);
  });

  it("--write applies the change and a second run changes nothing", () => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "x.md"), messy);
    assert.equal(run(["--write", "x.md"], dir).code, 0);
    assert.equal(readFileSync(path.join(dir, "x.md"), "utf8"), "a\n\nb\n");
    const second = run(["--check", "x.md"], dir);
    assert.equal(second.code, 0);
    assert.match(second.out, /unchanged\s+x\.md/);
  });

  it("--check exits 1 when a file would change and 0 when none would", () => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "bad.md"), messy);
    writeFileSync(path.join(dir, "good.md"), "a\n");
    assert.equal(run(["--check", "bad.md"], dir).code, 1);
    assert.equal(readFileSync(path.join(dir, "bad.md"), "utf8"), messy);
    assert.equal(run(["--check", "good.md"], dir).code, 0);
  });

  it("round-trips CRLF bytes", () => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "w.md"), "a   \r\n\r\n\r\n\r\nb\r\n");
    run(["--write", "w.md"], dir);
    assert.equal(readFileSync(path.join(dir, "w.md")).toString("latin1"), "a\r\n\r\nb\r\n");
  });

  it("walks directories with the allow-list, skipping node_modules and .git", () => {
    const dir = sandbox();
    for (const sub of ["docs", "node_modules/pkg", ".git/info"]) mkdirSync(path.join(dir, sub), { recursive: true });
    writeFileSync(path.join(dir, "docs", "a.md"), messy);
    writeFileSync(path.join(dir, "docs", "b.js"), messy);
    writeFileSync(path.join(dir, "node_modules/pkg", "c.md"), messy);
    writeFileSync(path.join(dir, ".git/info", "d.md"), messy);
    const { code, out } = run(["--check", "."], dir);
    assert.equal(code, 1);
    assert.match(out, /docs\/a\.md/);
    assert.doesNotMatch(out, /b\.js|node_modules|\.git/);
  });

  it("processes an explicitly named file whatever its extension", () => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "notes.cfg"), messy);
    assert.equal(run(["--check", "notes.cfg"], dir).code, 1);
  });

  it("skips binary files and invalid UTF-8", () => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "bin.txt"), Buffer.from([0x61, 0x20, 0x0a, 0x00, 0x0a, 0x0a, 0x0a]));
    writeFileSync(path.join(dir, "bad.txt"), Buffer.from([0x61, 0x20, 0xff, 0xfe, 0x0a, 0x0a, 0x0a]));
    const { code, out } = run(["--write", "bin.txt", "bad.txt"], dir);
    assert.equal(code, 0);
    assert.match(out, /skipped\s+bin\.txt\s+binary/);
    assert.match(out, /skipped\s+bad\.txt\s+not valid UTF-8/);
    assert.deepEqual([...readFileSync(path.join(dir, "bin.txt"))], [0x61, 0x20, 0x0a, 0x00, 0x0a, 0x0a, 0x0a]);
  });

  it("reports an unterminated fence and leaves the file alone", () => {
    const dir = sandbox();
    const text = "a  \n\n\n\n```\nx\n";
    writeFileSync(path.join(dir, "f.md"), text);
    const { code, out } = run(["--write", "f.md"], dir);
    assert.equal(code, 0);
    assert.match(out, /skipped\s+f\.md\s+unterminated code fence/);
    assert.equal(readFileSync(path.join(dir, "f.md"), "utf8"), text);
  });

  it("does not follow symbolic links", (t) => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "real.md"), messy);
    try {
      symlinkSync(path.join(dir, "real.md"), path.join(dir, "link.md"));
    } catch {
      t.skip("symlinks not permitted on this machine");
      return;
    }
    const { out } = run(["--write", "link.md"], dir);
    assert.match(out, /skipped\s+link\.md\s+symbolic link/);
    assert.equal(readFileSync(path.join(dir, "real.md"), "utf8"), messy);
  });

  it("--dupes lists duplicates and still writes nothing extra", () => {
    const dir = sandbox();
    const para = "A paragraph that is long enough to count as a duplicate candidate when repeated twice over.";
    writeFileSync(path.join(dir, "d.md"), `${para}\n\nmid\n\n${para}\n`);
    const { code, out } = run(["--dupes", "d.md"], dir);
    assert.equal(code, 0);
    assert.match(out, /2 occurrences/);
    assert.match(out, /d\.md:1/);
    assert.match(out, /d\.md:5/);
    assert.equal(readFileSync(path.join(dir, "d.md"), "utf8"), `${para}\n\nmid\n\n${para}\n`);
  });

  it("labels the token figure as a rough estimate and promises no percentage", () => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "x.md"), messy);
    const { out } = run(["x.md"], dir);
    assert.match(out, /rough estimate = bytes \/ 4/);
    assert.doesNotMatch(out, /%/);
  });

  it("usage errors exit 2", () => {
    const dir = sandbox();
    assert.equal(run([], dir).code, 2);
    assert.equal(run(["--bogus", "x"], dir).code, 2);
    assert.equal(run(["--write", "--check", "x"], dir).code, 2);
    assert.equal(run(["--min-dupe-length", "abc", "x"], dir).code, 2);
    assert.equal(run(["missing.md"], dir).code, 2);
  });

  it("runs as a script and --help exits 0", () => {
    const result = spawnSync(process.execPath, [SCRIPT, "--help"], { encoding: "utf8" });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /Usage: node lite-cleanup\.mjs/);
  });
});

describe("closed stdout (piped to a reader that exits early)", () => {
  it("exits quietly, with no stack trace, and keeps the exit code of the run", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "lite-cleanup-pipe-"));
    try {
      // About 600 KB of --dupes output, far more than a pipe buffer, plus one change so --check must exit 1.
      let text = "";
      for (let i = 0; i < 4000; i++) {
        const paragraph = `Duplicated paragraph number ${i} with enough padding text to pass the eighty character minimum.`;
        text += `${paragraph}\n\n${paragraph}\n\n`;
      }
      writeFileSync(path.join(dir, "big.md"), `${text}tail   \n`);
      const result = await runWithReaderClosingEarly(SCRIPT, ["--check", "--dupes", path.join(dir, "big.md")]);
      assert.ok(result.stdoutBytes > 0, "the reader should have received some output before closing");
      assert.equal(result.stderr, "");
      assert.equal(result.code, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
