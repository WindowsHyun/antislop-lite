import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const skillDir = path.join(root, "skills", "antislop-lite");
const skillMd = readFileSync(path.join(skillDir, "SKILL.md"), "utf8");
const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(skillMd)?.[1] ?? "";
const field = (name) => new RegExp(`^${name}:\\s*(.+)$`, "m").exec(frontmatter)?.[1].trim();

describe("skill package", () => {
  it("frontmatter name matches the directory name", () => {
    assert.equal(field("name"), path.basename(skillDir));
  });

  it("has a description within the Agent Skills limit and no angle brackets", () => {
    const description = field("description");
    assert.ok(description && description.length <= 1024, `description length ${description?.length}`);
    assert.doesNotMatch(description, /[<>]/);
  });

  it("uses only frontmatter fields from the Agent Skills spec", () => {
    const keys = [...frontmatter.matchAll(/^([a-z-]+):/gm)].map((m) => m[1]);
    for (const key of keys) assert.ok(["name", "description", "license", "compatibility", "metadata", "allowed-tools"].includes(key), key);
  });

  it("keeps SKILL.md short", () => {
    assert.ok(skillMd.split("\n").length <= 150, `${skillMd.split("\n").length} lines`);
  });

  it("every referenced bundled file exists inside the skill folder", () => {
    for (const rel of skillMd.match(/(?:references|scripts)\/[\w.-]+/g) ?? []) {
      assert.ok(existsSync(path.join(skillDir, rel)), rel);
    }
  });

  it("does not repeat the router-only persistence line", () => {
    for (const file of ["SKILL.md", "references/antislop-ui.md"]) {
      assert.doesNotMatch(readFileSync(path.join(skillDir, file), "utf8"), /ACTIVE EVERY RESPONSE/i);
    }
  });

  it("plugin and marketplace manifests agree on the plugin name", () => {
    const plugin = JSON.parse(readFileSync(path.join(root, ".claude-plugin", "plugin.json"), "utf8"));
    const market = JSON.parse(readFileSync(path.join(root, ".claude-plugin", "marketplace.json"), "utf8"));
    assert.equal(plugin.name, "antislop-lite");
    assert.equal(market.plugins[0].name, plugin.name);
  });
});
