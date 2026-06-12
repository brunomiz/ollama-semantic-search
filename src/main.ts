import { Plugin, TAbstractFile, TFile } from "obsidian";
import { OllamaSearchView, VIEW_TYPE } from "./search-view";
import { OllamaSearchSettingTab, DEFAULT_SETTINGS, type OllamaSearchSettings } from "./settings";
import { indexSingleFile } from "./indexer";
import { createDebouncer } from "./auto-reindex";

export default class OllamaSearchPlugin extends Plugin {
  settings!: OllamaSearchSettings;
  private scheduleReindex!: (file: TAbstractFile) => void;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.scheduleReindex = createDebouncer(
      this.settings.debounceDelay * 1000,
      (file: TAbstractFile) => {
        if (!(file instanceof TFile) || file.extension !== "md") return;
        indexSingleFile(file, this.settings.ollamaModel, this.app.vault).catch(console.error);
      },
    );

    this.registerView(VIEW_TYPE, (leaf) => new OllamaSearchView(leaf, this));

    this.addRibbonIcon("search", "Ollama Semantic Search", () => this.activateView());

    this.addCommand({
      id: "open",
      name: "Open semantic search",
      callback: () => this.activateView(),
    });

    this.addSettingTab(new OllamaSearchSettingTab(this.app, this));

    this.registerEvent(this.app.vault.on("create", (file) => this.scheduleReindex(file)));
    this.registerEvent(this.app.vault.on("modify", (file) => this.scheduleReindex(file)));
  }

  onunload(): void {
    this.app.workspace.detachLeavesOfType(VIEW_TYPE);
  }

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  private async activateView(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE);
    if (existing.length > 0) {
      this.app.workspace.revealLeaf(existing[0]);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }
}
