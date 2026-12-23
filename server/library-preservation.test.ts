import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Library preservation guard.
 *
 * Every corpus version listed in client/src/lib/library/MANIFEST.json is
 * hash-locked. If a listed file changes, this test fails until the same
 * pull request updates the manifest hash. That update is allowed only as
 * part of an approved change (WORK_PROTOCOL.md; library README).
 *
 * This test reads files only. It never starts, advances, or imports the
 * runtime, so it has no effect on the local engine.
 */

const root = path.resolve(__dirname, "..");
const manifestPath = path.join(root, "client/src/lib/library/MANIFEST.json");

type ListedFile = { label: string; file: string; sha256: string; sections?: Record<string, string> };
type Manifest = { live: ListedFile; versions: ListedFile[] };

async function loadManifest(): Promise<Manifest> {
  return JSON.parse(await readFile(manifestPath, "utf8")) as Manifest;
}

function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

describe("library preservation", () => {
  it("every listed library file matches its recorded hash", async () => {
    const manifest = await loadManifest();
    const listed = [manifest.live, ...manifest.versions];
    for (const entry of listed) {
      const bytes = await readFile(path.join(root, entry.file));
      expect(sha256(bytes), `${entry.label}: ${entry.file} changed without updating MANIFEST.json`).toBe(entry.sha256);
    }
  });

  it("archived versions are intact corpora: sections with sentences and word lists", async () => {
    const manifest = await loadManifest();
    const archived = manifest.versions.filter(entry => entry.file.includes("/archive/"));
    expect(archived.length).toBeGreaterThanOrEqual(2);
    for (const entry of archived) {
      const data = JSON.parse(await readFile(path.join(root, entry.file), "utf8"));
      const names = Object.keys(data);
      expect(names.length).toBe(3);
      for (const name of names) {
        const section = data[name];
        for (const field of ["nouns", "verbs", "adjectives", "sentences"]) {
          expect(Array.isArray(section[field]), `${entry.label} ${name}.${field}`).toBe(true);
        }
        expect(section.sentences.length).toBe(500);
        expect(section.sentences.every((s: unknown) => typeof s === "string" && s.length > 0)).toBe(true);
      }
    }
  });

  it("the live library is listed as live and as its own version, and only once in each role", async () => {
    const manifest = await loadManifest();
    const paths = [manifest.live, ...manifest.versions].map(entry => entry.file);
    expect(paths.filter(p => p === "client/src/lib/dna_final.json").length).toBe(2); // once as live, once as the Oracle Final version
    expect(manifest.live.file).toBe("client/src/lib/dna_final.json");
  });
});
