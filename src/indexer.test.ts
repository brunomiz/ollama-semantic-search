import { describe, it, expect, vi, beforeEach } from "vitest";
import { Vault, TFile } from "obsidian";
import { cosineSimilarity, search, type NoteIndex } from "./indexer";

// These imports will fail until the functions are added to indexer.ts
import { INDEX_PATH, loadIndex, saveIndex, indexSingleFile } from "./indexer";

describe("cosineSimilarity", () => {
  it("returns 1 for identical vectors", () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1);
  });

  it("returns 0 for orthogonal vectors", () => {
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
  });

  it("returns -1 for opposite vectors", () => {
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1);
  });

  it("returns 0 for zero vectors", () => {
    expect(cosineSimilarity([0, 0], [0, 0])).toBe(0);
  });
});

describe("search", () => {
  const index: NoteIndex = {
    "notes/a.md": { mtime: 1, vec: [1, 0, 0] },
    "notes/b.md": { mtime: 2, vec: [0, 1, 0] },
    "notes/c.md": { mtime: 3, vec: [0.9, 0.44, 0] },
  };

  it("returns results sorted by descending score", () => {
    const results = search([1, 0, 0], index, 3);
    expect(results[0].path).toBe("notes/a.md");
    expect(results[0].score).toBeGreaterThan(results[1].score);
  });

  it("respects topN limit", () => {
    expect(search([1, 0, 0], index, 2)).toHaveLength(2);
  });

  it("returns empty array for empty index", () => {
    expect(search([1, 0, 0], {}, 5)).toHaveLength(0);
  });

  it("filters out the excludePath entry", () => {
    const results = search([1, 0, 0], index, 3, { excludePath: "notes/a.md" });
    expect(results.map((r) => r.path)).not.toContain("notes/a.md");
    expect(results).toHaveLength(2);
  });

  it("filters results below minSimilarity", () => {
    const sparseIndex: NoteIndex = {
      "high.md": { mtime: 1, vec: [1, 0, 0] },
      "low.md": { mtime: 2, vec: [0, 1, 0] },
    };
    const results = search([1, 0, 0], sparseIndex, 5, { minSimilarity: 0.5 });
    expect(results.map((r) => r.path)).toContain("high.md");
    expect(results.map((r) => r.path)).not.toContain("low.md");
  });
});

describe("loadIndex", () => {
  it("returns empty object when file does not exist", async () => {
    const vault = new Vault();
    const index = await loadIndex(vault.adapter);
    expect(index).toEqual({});
  });

  it("parses stored JSON and returns it", async () => {
    const vault = new Vault();
    const stored: NoteIndex = { "a.md": { mtime: 1, vec: [0.1, 0.2] } };
    vault._setFile(INDEX_PATH, JSON.stringify(stored));
    const index = await loadIndex(vault.adapter);
    expect(index).toEqual(stored);
  });
});

describe("saveIndex", () => {
  it("writes JSON to the adapter at INDEX_PATH", async () => {
    const vault = new Vault();
    const index: NoteIndex = { "b.md": { mtime: 42, vec: [0.5] } };
    await saveIndex(vault.adapter, index);
    expect(vault.adapter.write).toHaveBeenCalledWith(INDEX_PATH, JSON.stringify(index));
  });
});

describe("indexSingleFile", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("embeds the file content and updates the index entry", async () => {
    const vault = new Vault();
    const file = new TFile("notes/test.md", 1234);
    vault.cachedRead = vi.fn().mockResolvedValue("hello world");
    vault._setFile(INDEX_PATH, "{}");

    const mockEmbed = vi.fn().mockResolvedValue([0.1, 0.2, 0.3]);

    await indexSingleFile(file, "nomic-embed-text", vault, mockEmbed);

    expect(mockEmbed).toHaveBeenCalledWith("hello world", "nomic-embed-text");
    const saved = JSON.parse((vault.adapter.write as ReturnType<typeof vi.fn>).mock.calls[0][1]);
    expect(saved["notes/test.md"]).toEqual({ mtime: 1234, vec: [0.1, 0.2, 0.3] });
  });

  it("does not call embed for non-md files", async () => {
    const vault = new Vault();
    const file = new TFile("notes/image.png", 100);
    const mockEmbed = vi.fn();

    await indexSingleFile(file, "nomic-embed-text", vault, mockEmbed);

    expect(mockEmbed).not.toHaveBeenCalled();
  });
});
