import { ItemView, Notice, TFile, WorkspaceLeaf } from "obsidian";
import type OllamaSearchPlugin from "./main";
import { embed, search, loadIndex, saveIndex, averageVectors, chunkText, INDEX_PATH, type NoteIndex, type SearchResult } from "./indexer";
import { createDebouncer } from "./auto-reindex";

export const VIEW_TYPE = "ollama-search";

export class OllamaSearchView extends ItemView {
  private plugin: OllamaSearchPlugin;
  private activeSectionEl!: HTMLElement;
  private activeResultsEl!: HTMLElement;
  private resultsEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private searchInput!: HTMLInputElement;

  constructor(leaf: WorkspaceLeaf, plugin: OllamaSearchPlugin) {
    super(leaf);
    this.plugin = plugin;
  }

  getViewType(): string { return VIEW_TYPE; }
  getDisplayText(): string { return "Semantic Search"; }
  getIcon(): string { return "search"; }

  async onOpen(): Promise<void> {
    const container = this.contentEl.createDiv({ cls: "ollama-search-container" });

    this.activeSectionEl = container.createDiv({ cls: "ollama-active-section" });
    this.activeSectionEl.createEl("h6", { text: "Similar notes", cls: "ollama-active-header" });
    this.activeResultsEl = this.activeSectionEl.createDiv({ cls: "ollama-results" });
    container.createEl("hr");

    const inputRow = container.createDiv({ cls: "ollama-search-input-row" });
    this.searchInput = inputRow.createEl("input", {
      type: "text",
      placeholder: "Search your notes…",
      attr: { "aria-label": "Semantic search query" },
    });
    const searchBtn = inputRow.createEl("button", { text: "Search" });

    const reindexBtn = container.createEl("button", {
      text: "Reindex All",
      cls: "ollama-reindex-btn",
    });

    this.statusEl = container.createDiv({ cls: "ollama-status" });
    this.resultsEl = container.createDiv({ cls: "ollama-results" });

    searchBtn.addEventListener("click", () => this.runSearch());
    this.searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this.runSearch();
    });
    reindexBtn.addEventListener("click", () => this.reindexAll());

    const editorDebounce = createDebouncer(
      this.plugin.settings.debounceDelay * 1000,
      (file: TFile) => this.showSimilarToActive(file),
    );

    this.registerEvent(
      this.app.workspace.on("file-open", (file) => this.showSimilarToActive(file ?? null)),
    );
    this.registerEvent(
      this.app.workspace.on("editor-change", (_editor, info) => {
        if (info.file instanceof TFile) editorDebounce(info.file);
      }),
    );

    const active = this.app.workspace.getActiveFile();
    if (active) this.showSimilarToActive(active);
  }

  async onClose(): Promise<void> {}

  private async showSimilarToActive(file: TFile | null): Promise<void> {
    this.activeResultsEl.empty();
    if (file === null || file.extension !== "md") {
      this.activeSectionEl.style.display = "none";
      return;
    }
    this.activeSectionEl.style.display = "";

    const model = this.plugin.settings.ollamaModel;
    const { topN, minSimilarity } = this.plugin.settings;

    let vec: number[];
    try {
      const index = await loadIndex(this.app.vault.adapter);
      if (index[file.path]) {
        vec = averageVectors(index[file.path].vecs);
      } else {
        const text = await this.app.vault.cachedRead(file);
        vec = await embed(text, model);
      }
      const results = search(vec, index, topN, { excludePath: file.path, minSimilarity });
      this.renderResultsInto(this.activeResultsEl, results);
    } catch (err) {
      this.activeResultsEl.createDiv({ text: `Error: ${err}`, cls: "ollama-status" });
    }
  }

  private async reindexAll(): Promise<void> {
    const model = this.plugin.settings.ollamaModel;
    const files = this.app.vault.getMarkdownFiles();
    const index = await loadIndex(this.app.vault.adapter);
    let updated = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const existing = index[file.path];
      if (existing && existing.mtime === file.stat.mtime) continue;

      this.setStatus(`Indexing ${i + 1}/${files.length}: ${file.basename}`);
      try {
        const text = await this.app.vault.cachedRead(file);
        const chunks = chunkText(text);
        const vecs = await Promise.all(chunks.map((chunk) => embed(chunk, model)));
        index[file.path] = { mtime: file.stat.mtime, vecs };
        updated++;
      } catch (err) {
        new Notice(`Failed to embed ${file.path}: ${err}`);
      }
    }

    await saveIndex(this.app.vault.adapter, index);
    this.setStatus(
      updated === 0
        ? `Index up to date (${files.length} notes).`
        : `Indexed ${updated} note(s). Total: ${files.length}.`
    );
    new Notice(`Reindex complete. ${updated} note(s) updated.`);
  }

  private async runSearch(): Promise<void> {
    const query = this.searchInput.value.trim();
    if (!query) return;

    const model = this.plugin.settings.ollamaModel;
    const { topN, searchMinSimilarity } = this.plugin.settings;
    this.setStatus("Embedding query…");
    this.resultsEl.empty();

    let queryVec: number[];
    try {
      queryVec = await embed(query, model);
    } catch (err) {
      this.setStatus(`Ollama error: ${err}`);
      return;
    }

    const index = await loadIndex(this.app.vault.adapter);
    if (Object.keys(index).length === 0) {
      this.setStatus("Index is empty. Click Reindex All first.");
      return;
    }

    const results = search(queryVec, index, topN, { minSimilarity: searchMinSimilarity });
    this.setStatus("");
    this.renderResultsInto(this.resultsEl, results);
  }

  private renderResultsInto(container: HTMLElement, results: SearchResult[]): void {
    container.empty();
    if (results.length === 0) {
      container.createDiv({ text: "No results.", cls: "ollama-status" });
      return;
    }

    for (const result of results) {
      const item = container.createDiv({ cls: "ollama-result-item" });
      item.createSpan({ cls: "ollama-result-score", text: result.score.toFixed(3) });

      const parts = result.path.split("/");
      const title = parts[parts.length - 1]?.replace(/\.md$/, "") ?? result.path;
      const dir = parts.slice(0, -1).join("/");

      item.createSpan({ cls: "ollama-result-title", text: title });
      if (dir) item.createSpan({ cls: "ollama-result-path", text: dir });

      item.addEventListener("click", () => {
        this.app.workspace.openLinkText(result.path, "", false);
      });
    }
  }

  private setStatus(msg: string): void {
    this.statusEl.textContent = msg;
  }
}
