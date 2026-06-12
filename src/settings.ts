import { App, PluginSettingTab, Setting } from "obsidian";
import type OllamaSearchPlugin from "./main";

export interface OllamaSearchSettings {
  ollamaModel: string;
  debounceDelay: number;
}

export const DEFAULT_SETTINGS: OllamaSearchSettings = {
  ollamaModel: "nomic-embed-text",
  debounceDelay: 5,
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
      .setName("Auto-reindex delay (seconds)")
      .setDesc("How long to wait after a file is created or modified before re-embedding it.")
      .addSlider((slider) =>
        slider
          .setLimits(1, 60, 1)
          .setValue(this.plugin.settings.debounceDelay)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.debounceDelay = value;
            await this.plugin.saveSettings();
          })
      );
  }
}
