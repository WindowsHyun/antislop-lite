import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { main, scanText } from "../skills/antislop-lite/scripts/ui-audit.mjs";
import { runWithReaderClosingEarly } from "./helpers.mjs";

const SCRIPT = fileURLToPath(new URL("../skills/antislop-lite/scripts/ui-audit.mjs", import.meta.url));
const FIXTURES = fileURLToPath(new URL("./fixtures/ui", import.meta.url));
const rules = (text) => scanText(text).map((f) => f.rule);

describe("scanText", () => {
  it("flags href=# in any quoting style", () => {
    assert.deepEqual(rules('<a href="#">x</a>'), ["href-hash"]);
    assert.deepEqual(rules("<a href='#'>x</a>"), ["href-hash"]);
    assert.deepEqual(rules('<a href={"#"}>x</a>'), ["href-hash"]);
  });

  it("does not flag real anchors", () => {
    assert.deepEqual(rules('<a href="#pricing">x</a>'), []);
    assert.deepEqual(rules('<a href="/docs">x</a>'), []);
  });

  it("flags empty href and javascript: pseudo links", () => {
    assert.deepEqual(rules('<a href="">x</a>'), ["href-empty"]);
    assert.deepEqual(rules("<a href={''}>x</a>"), ["href-empty"]);
    assert.deepEqual(rules('<a href="javascript:void(0)">x</a>'), ["js-void"]);
    assert.deepEqual(rules('<a href="javascript:;">x</a>'), ["js-void"]);
  });

  it("flags empty click handlers", () => {
    assert.deepEqual(rules("<button onClick={() => {}}>x</button>"), ["click-empty"]);
    assert.deepEqual(rules("<button onClick={(e) => {}}>x</button>"), ["click-empty"]);
    assert.deepEqual(rules("<button onClick={e => null}>x</button>"), ["click-empty"]);
    assert.deepEqual(rules("<button onClick={() => {/* later */}}>x</button>"), ["click-empty"]);
    assert.deepEqual(rules("<button onClick={noop}>x</button>"), ["click-empty"]);
    assert.deepEqual(rules('<button onclick="">x</button>'), ["click-empty"]);
    assert.deepEqual(rules("<button onclick=''>x</button>"), ["click-empty"]);
  });

  it("flags empty framework click bindings", () => {
    assert.deepEqual(rules('<button @click="">x</button>'), ["click-empty-framework"]);
    assert.deepEqual(rules('<button (click)="">x</button>'), ["click-empty-framework"]);
  });

  it("does not flag handlers that do something", () => {
    assert.deepEqual(rules("<button onClick={() => save()}>x</button>"), []);
    assert.deepEqual(rules("<button onClick={handleSave}>x</button>"), []);
    assert.deepEqual(rules('<button onclick="save()">x</button>'), []);
  });

  it("flags lorem ipsum case-insensitively", () => {
    assert.deepEqual(rules("<p>Lorem   Ipsum dolor</p>"), ["lorem-ipsum"]);
  });

  it("reports 1-based line, column and a trimmed snippet", () => {
    const [finding] = scanText('<ul>\n    <li><a href="#">Home</a></li>\n</ul>');
    assert.equal(finding.line, 2);
    assert.equal(finding.column, 12);
    assert.equal(finding.snippet, '<li><a href="#">Home</a></li>');
  });

  it("counts lines the same for CRLF input", () => {
    const [finding] = scanText('a\r\nb\r\n<a href="#">x</a>');
    assert.equal(finding.line, 3);
  });
});

describe("main (CLI)", () => {
  const dirs = [];
  const sandbox = () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ui-audit-"));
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

  it("exits 1 and reports file:line for the fixture, labelled as heuristics", () => {
    const { code, out } = run(["."], FIXTURES);
    assert.equal(code, 1);
    assert.match(out, /HEURISTIC/);
    assert.match(out, /false positives/);
    assert.match(out, /does not replace using the UI/);
    assert.match(out, /dead\.html:\d+:\d+  \[href-hash\]/);
    assert.match(out, /Dead\.jsx:\d+:\d+  \[click-empty\]/);
    assert.match(out, /lorem-ipsum/);
    assert.doesNotMatch(out, /clean\.html:/);
  });

  it("exits 0 when nothing is found", () => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "ok.html"), '<a href="/x">x</a><button onclick="go()">go</button>');
    const { code, out } = run(["ok.html"], dir);
    assert.equal(code, 0);
    assert.match(out, /No candidates in 1 file/);
  });

  it("skips node_modules, build output, minified files and binary files", () => {
    const dir = sandbox();
    for (const sub of ["node_modules/x", "dist", ".git"]) mkdirSync(path.join(dir, sub), { recursive: true });
    const dead = '<a href="#">x</a>';
    for (const file of ["node_modules/x/a.html", "dist/b.html", ".git/c.html", "app.min.js"]) writeFileSync(path.join(dir, file), dead);
    writeFileSync(path.join(dir, "bin.html"), Buffer.concat([Buffer.from(dead), Buffer.from([0]), Buffer.from(dead)]));
    const { code, out } = run(["."], dir);
    assert.equal(code, 0);
    assert.match(out, /1 skipped as binary/);
  });

  it("scans an explicitly named file of any extension", () => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "page.tpl"), '<a href="#">x</a>');
    assert.equal(run(["page.tpl"], dir).code, 1);
  });

  it("does not follow symbolic links", (t) => {
    const dir = sandbox();
    writeFileSync(path.join(dir, "real.html"), '<a href="#">x</a>');
    try {
      symlinkSync(path.join(dir, "real.html"), path.join(dir, "link.html"));
    } catch {
      t.skip("symlinks not permitted on this machine");
      return;
    }
    const { code, err } = run(["link.html"], dir);
    assert.equal(code, 0);
    assert.match(err, /skipped link\.html/);
  });

  it("usage errors exit 2", () => {
    const dir = sandbox();
    assert.equal(run([], dir).code, 2);
    assert.equal(run(["--bogus", "x"], dir).code, 2);
    assert.equal(run(["missing.html"], dir).code, 2);
  });

  it("never writes: file contents are unchanged after a run", () => {
    const dir = sandbox();
    const file = path.join(dir, "p.html");
    writeFileSync(file, '<a href="#">x</a>\n');
    run(["p.html"], dir);
    assert.equal(readFileSync(file, "utf8"), '<a href="#">x</a>\n');
  });

  it("runs as a script with the documented exit codes", () => {
    assert.equal(spawnSync(process.execPath, [SCRIPT, "--help"]).status, 0);
    assert.equal(spawnSync(process.execPath, [SCRIPT]).status, 2);
    assert.equal(spawnSync(process.execPath, [SCRIPT, FIXTURES]).status, 1);
    assert.equal(spawnSync(process.execPath, [SCRIPT, path.join(FIXTURES, "clean.html")]).status, 0);
  });
});

describe("closed stdout (piped to a reader that exits early)", () => {
  it("exits quietly, with no stack trace, and keeps the exit code of the run", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ui-audit-pipe-"));
    try {
      // 4000 findings: several hundred KB of output, far more than a pipe buffer.
      writeFileSync(path.join(dir, "many.html"), '<a href="#">Link number</a>\n'.repeat(4000));
      const result = await runWithReaderClosingEarly(SCRIPT, [path.join(dir, "many.html")]);
      assert.ok(result.stdoutBytes > 0, "the reader should have received some output before closing");
      assert.equal(result.stderr, "");
      assert.equal(result.code, 1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
