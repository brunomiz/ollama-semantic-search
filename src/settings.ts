import { App, PluginSettingTab, Setting } from "obsidian";
import type OllamaSearchPlugin from "./main";

export interface OllamaSearchSettings {
  ollamaModel: string;
  debounceDelay: number;
  topN: number;
  minSimilarity: number;
  searchMinSimilarity: number;
}

export const DEFAULT_SETTINGS: OllamaSearchSettings = {
  ollamaModel: "nomic-embed-text",
  debounceDelay: 5,
  topN: 10,
  minSimilarity: 0,
  searchMinSimilarity: 0,
};

export class OllamaSearchSettingTab extends PluginSettingTab {
  plugin: OllamaSearchPlugin;

  constructor(app: App, plugin: OllamaSearchPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Ollama embedding model")
      .setDesc("Model name as it appears in Ollama (e.g. nomic-embed-text, mxbai-embed-large).")
      .addText((text) =>
        text
          .setPlaceholder("nomic-embed-text")
          .setValue(this.plugin.settings.ollamaModel)
          .onChange(async (value) => {
            this.plugin.settings.ollamaModel = value.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Results to show")
      .setDesc("Maximum number of similar notes to display in both the active-note panel and manual search.")
      .addText((text) =>
        text
          .setPlaceholder("10")
          .setValue(String(this.plugin.settings.topN))
          .onChange(async (value) => {
            const n = parseInt(value, 10);
            if (!isNaN(n) && n >= 1 && n <= 50) {
              this.plugin.settings.topN = n;
              await this.plugin.saveSettings();
            }
          })
      );

    let minSimSpan: HTMLSpanElement;
    new Setting(containerEl)
      .setName("Similar notes — minimum similarity")
      .setDesc("Notes below this score are hidden in the active-note panel (0 = show all).")
      .addSlider((slider) => {
        slider
          .setLimits(0, 1, 0.05)
          .setValue(this.plugin.settings.minSimilarity)
          .onChange(async (value) => {
            this.plugin.settings.minSimilarity = value;
            minSimSpan.textContent = value.toFixed(2);
            await this.plugin.saveSettings();
          });
        minSimSpan = slider.sliderEl.insertAdjacentElement(
          "afterend",
          createEl("span", {
            text: this.plugin.settings.minSimilarity.toFixed(2),
            cls: "ollama-slider-value",
          })
        ) as HTMLSpanElement;
      });

    let searchMinSimSpan: HTMLSpanElement;
    new Setting(containerEl)
      .setName("Search — minimum similarity")
      .setDesc("Results below this score are hidden in manual search (0 = show all).")
      .addSlider((slider) => {
        slider
          .setLimits(0, 1, 0.05)
          .setValue(this.plugin.settings.searchMinSimilarity)
          .onChange(async (value) => {
            this.plugin.settings.searchMinSimilarity = value;
            searchMinSimSpan.textContent = value.toFixed(2);
            await this.plugin.saveSettings();
          });
        searchMinSimSpan = slider.sliderEl.insertAdjacentElement(
          "afterend",
          createEl("span", {
            text: this.plugin.settings.searchMinSimilarity.toFixed(2),
            cls: "ollama-slider-value",
          })
        ) as HTMLSpanElement;
      });

    let debounceSpan: HTMLSpanElement;
    new Setting(containerEl)
      .setName("Auto-reindex delay (seconds)")
      .setDesc("How long to wait after a file is created or modified before re-embedding it.")
      .addSlider((slider) => {
        slider
          .setLimits(1, 60, 1)
          .setValue(this.plugin.settings.debounceDelay)
          .onChange(async (value) => {
            this.plugin.settings.debounceDelay = value;
            debounceSpan.textContent = String(value);
            await this.plugin.saveSettings();
          });
        debounceSpan = slider.sliderEl.insertAdjacentElement(
          "afterend",
          createEl("span", {
            text: String(this.plugin.settings.debounceDelay),
            cls: "ollama-slider-value",
          })
        ) as HTMLSpanElement;
      });
  }
}
