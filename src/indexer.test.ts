import { describe, it, expect, vi, beforeEach } from "vitest";
import { Vault, TFile } from "obsidian";
import {
  cosineSimilarity,
  search,
  chunkText,
  CHUNK_SIZE,
  CHUNK_OVERLAP,
  averageVectors,
  type NoteIndex,
} from "./indexer";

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

describe("chunkText", () => {
  it("returns whole text as single chunk when short enough", () => {
    const text = "hello world";
    expect(chunkText(text)).toEqual(["hello world"]);
  });

  it("splits at paragraph boundary when available", () => {
    const para1 = "a".repeat(2000);
    const para2 = "b".repeat(2000);
    const text = para1 + "\n\n" + para2;
    const chunks = chunkText(text, 3000, 300);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]).toBe(para1);
  });

  it("each chunk is at most CHUNK_SIZE characters", () => {
    const text = "word ".repeat(2000);
    const chunks = chunkText(text);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(CHUNK_SIZE);
    }
  });

  it("adjacent chunks share overlap content", () => {
    const text = "x ".repeat(3000);
    const chunks = chunkText(text, 1000, 100);
    expect(chunks.length).toBeGreaterThan(1);
    // With overlap, the sum of first two chunks exceeds one chunkSize
    expect(chunks[0].length + chunks[1].length).toBeGreaterThan(1000);
  });

  it("hard-cuts long text with no whitespace", () => {
    const text = "a".repeat(CHUNK_SIZE * 2);
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(CHUNK_SIZE);
    }
  });

  it("filters out empty chunks", () => {
    const text = "a".repeat(CHUNK_SIZE) + "\n\n\n\n" + "b".repeat(CHUNK_SIZE);
    const chunks = chunkText(text);
    for (const chunk of chunks) {
      expect(chunk.length).toBeGreaterThan(0);
    }
  });
});

describe("averageVectors", () => {
  it("returns the single vector unchanged when given one", () => {
    expect(averageVectors([[1, 2, 3]])).toEqual([1, 2, 3]);
  });

  it("averages element-wise across multiple vectors", () => {
    const result = averageVectors([[0, 1], [1, 0]]);
    expect(result[0]).toBeCloseTo(0.5);
    expect(result[1]).toBeCloseTo(0.5);
  });
});

describe("search", () => {
  const index: NoteIndex = {
    "notes/a.md": { mtime: 1, vecs: [[1, 0, 0]] },
    "notes/b.md": { mtime: 2, vecs: [[0, 1, 0]] },
    "notes/c.md": { mtime: 3, vecs: [[0.9, 0.44, 0]] },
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
      "high.md": { mtime: 1, vecs: [[1, 0, 0]] },
      "low.md": { mtime: 2, vecs: [[0, 1, 0]] },
    };
    const results = search([1, 0, 0], sparseIndex, 5, { minSimilarity: 0.5 });
    expect(results.map((r) => r.path)).toContain("high.md");
    expect(results.map((r) => r.path)).not.toContain("low.md");
  });

  it("scores by best matching chunk across multiple vecs", () => {
    const multiChunkIndex: NoteIndex = {
      "multi.md": { mtime: 1, vecs: [[0, 1, 0], [1, 0, 0]] },
      "single.md": { mtime: 2, vecs: [[0, 1, 0]] },
    };
    const results = search([1, 0, 0], multiChunkIndex, 2);
    expect(results[0].path).toBe("multi.md");
    expect(results[0].score).toBeCloseTo(1);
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
    const stored: NoteIndex = { "a.md": { mtime: 1, vecs: [[0.1, 0.2]] } };
    vault._setFile(INDEX_PATH, JSON.stringify(stored));
    const index = await loadIndex(vault.adapter);
    expect(index).toEqual(stored);
  });

  it("migrates old vec format to vecs on load", async () => {
    const vault = new Vault();
    const old = { "a.md": { mtime: 1, vec: [0.1, 0.2] } };
    vault._setFile(INDEX_PATH, JSON.stringify(old));
    const index = await loadIndex(vault.adapter);
    expect(index["a.md"]).toEqual({ mtime: 1, vecs: [[0.1, 0.2]] });
  });
});

describe("saveIndex", () => {
  it("writes JSON to the adapter at INDEX_PATH", async () => {
    const vault = new Vault();
    const index: NoteIndex = { "b.md": { mtime: 42, vecs: [[0.5]] } };
    await saveIndex(vault.adapter, index);
    expect(vault.adapter.write).toHaveBeenCalledWith(INDEX_PATH, JSON.stringify(index));
  });
});

describe("indexSingleFile", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("embeds chunks and stores vecs in the index entry", async () => {
    const vault = new Vault();
    const file = new TFile("notes/test.md", 1234);
    vault.cachedRead = vi.fn().mockResolvedValue("hello world");
    vault._setFile(INDEX_PATH, "{}");

    const mockEmbed = vi.fn().mockResolvedValue([0.1, 0.2, 0.3]);

    await indexSingleFile(file, "nomic-embed-text", vault, mockEmbed);

    expect(mockEmbed).toHaveBeenCalledWith("hello world", "nomic-embed-text");
    const saved = JSON.parse((vault.adapter.write as ReturnType<typeof vi.fn>).mock.calls[0][1]);
    expect(saved["notes/test.md"]).toEqual({ mtime: 1234, vecs: [[0.1, 0.2, 0.3]] });
  });

  it("embeds each chunk separately for long content", async () => {
    const vault = new Vault();
    const file = new TFile("notes/long.md", 9999);
    const longText = "word ".repeat(2000);
    vault.cachedRead = vi.fn().mockResolvedValue(longText);
    vault._setFile(INDEX_PATH, "{}");

    const mockEmbed = vi.fn().mockResolvedValue([0.1]);

    await indexSingleFile(file, "nomic-embed-text", vault, mockEmbed);

    expect(mockEmbed.mock.calls.length).toBeGreaterThan(1);
    const saved = JSON.parse((vault.adapter.write as ReturnType<typeof vi.fn>).mock.calls[0][1]);
    expect(saved["notes/long.md"].vecs.length).toBe(mockEmbed.mock.calls.length);
  });

  it("does not call embed for non-md files", async () => {
    const vault = new Vault();
    const file = new TFile("notes/image.png", 100);
    const mockEmbed = vi.fn();

    await indexSingleFile(file, "nomic-embed-text", vault, mockEmbed);

    expect(mockEmbed).not.toHaveBeenCalled();
  });
});
