import { App, PluginSettingTab, Setting } from "obsidian";
import type OllamaSearchPlugin from "./main";

export interface OllamaSearchSettings {
  ollamaModel: string;
}

export const DEFAULT_SETTINGS: OllamaSearchSettings = {
  ollamaModel: "nomic-embed-text",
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
  }
}
