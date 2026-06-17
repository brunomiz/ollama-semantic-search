import type { TFile } from "obsidian";

const OLLAMA_BASE = "http://localhost:11434";

export const INDEX_PATH = ".ollama-index.json";

export interface VaultAdapter {
  read(path: string): Promise<string>;
  write(path: string, content: string): Promise<void>;
}

export const CHUNK_SIZE = 3000;
export const CHUNK_OVERLAP = 300;

export function chunkText(text: string, chunkSize = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] {
  if (text.length <= chunkSize) return [text];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + chunkSize, text.length);
    if (end < text.length) {
      // boundary must be beyond start+overlap so next start still advances forward
      const minEnd = start + overlap + 1;
      const paraBreak = text.lastIndexOf("\n\n", end);
      if (paraBreak >= minEnd) {
        end = paraBreak;
      } else {
        const sentBreak = text.lastIndexOf(". ", end);
        if (sentBreak + 2 >= minEnd) {
          end = sentBreak + 2;
        } else {
          const wordBreak = text.lastIndexOf(" ", end);
          if (wordBreak + 1 >= minEnd) end = wordBreak + 1;
        }
      }
    }
    const chunk = text.slice(start, end).trim();
    if (chunk.length > 0) chunks.push(chunk);
    if (end >= text.length) break;
    start = end - overlap;
  }
  return chunks;
}

export function averageVectors(vecs: number[][]): number[] {
  const dim = vecs[0].length;
  const sum = new Array<number>(dim).fill(0);
  for (const v of vecs) {
    for (let i = 0; i < dim; i++) sum[i] += v[i];
  }
  return sum.map((s) => s / vecs.length);
}

export interface NoteEntry {
  mtime: number;
  vecs: number[][];
}

export type NoteIndex = Record<string, NoteEntry>;

export async function loadIndex(adapter: VaultAdapter): Promise<NoteIndex> {
  try {
    const raw = await adapter.read(INDEX_PATH);
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const index: NoteIndex = {};
    for (const [path, entry] of Object.entries(parsed)) {
      const e = entry as Record<string, unknown>;
      if (Array.isArray(e.vecs)) {
        index[path] = { mtime: e.mtime as number, vecs: e.vecs as number[][] };
      } else if (Array.isArray(e.vec)) {
        index[path] = { mtime: e.mtime as number, vecs: [e.vec as number[]] };
      }
    }
    return index;
  } catch {
    return {};
  }
}

export async function saveIndex(adapter: VaultAdapter, index: NoteIndex): Promise<void> {
  await adapter.write(INDEX_PATH, JSON.stringify(index));
}

export type EmbedFn = (text: string, model: string) => Promise<number[]>;

export async function indexSingleFile(
  file: TFile,
  model: string,
  vault: { cachedRead(file: TFile): Promise<string>; adapter: VaultAdapter },
  embedFn: EmbedFn = embed,
): Promise<void> {
  if (file.extension !== "md") return;
  const index = await loadIndex(vault.adapter);
  const text = await vault.cachedRead(file);
  const chunks = chunkText(text);
  const vecs = await Promise.all(chunks.map((chunk) => embedFn(chunk, model)));
  index[file.path] = { mtime: file.stat.mtime, vecs };
  await saveIndex(vault.adapter, index);
}

export async function embed(text: string, model: string): Promise<number[]> {
  const res = await fetch(`${OLLAMA_BASE}/api/embeddings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt: text }),
  });
  if (!res.ok) throw new Error(`Ollama error ${res.status}: ${await res.text()}`);
  const data = await res.json() as { embedding: number[] };
  return data.embedding;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export interface SearchResult {
  path: string;
  score: number;
}

export interface SearchOptions {
  minSimilarity?: number;
  excludePath?: string;
}

export function search(
  queryVec: number[],
  index: NoteIndex,
  topN: number,
  options?: SearchOptions,
): SearchResult[] {
  const minScore = options?.minSimilarity ?? -Infinity;
  return Object.entries(index)
    .filter(([path]) => path !== options?.excludePath)
    .map(([path, entry]) => ({
      path,
      score: Math.max(...entry.vecs.map((v) => cosineSimilarity(queryVec, v))),
    }))
    .filter((r) => r.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topN);
}
