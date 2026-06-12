import type { TFile } from "obsidian";

const OLLAMA_BASE = "http://localhost:11434";

export const INDEX_PATH = ".ollama-index.json";

export interface VaultAdapter {
  read(path: string): Promise<string>;
  write(path: string, content: string): Promise<void>;
}

export async function loadIndex(adapter: VaultAdapter): Promise<NoteIndex> {
  try {
    const raw = await adapter.read(INDEX_PATH);
    return JSON.parse(raw) as NoteIndex;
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
  const vec = await embedFn(text, model);
  index[file.path] = { mtime: file.stat.mtime, vec };
  await saveIndex(vault.adapter, index);
}

export interface NoteEntry {
  mtime: number;
  vec: number[];
}

export type NoteIndex = Record<string, NoteEntry>;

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
    .map(([path, entry]) => ({ path, score: cosineSimilarity(queryVec, entry.vec) }))
    .filter((r) => r.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topN);
}
