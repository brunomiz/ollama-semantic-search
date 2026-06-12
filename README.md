# Ollama Semantic Search

A personal Obsidian plugin that uses a locally running [Ollama](https://ollama.com) server to index your vault and find notes by meaning, not keywords.

All processing is local — no API keys, no cloud, no data leaves your machine.

---

## Requirements

- [Obsidian](https://obsidian.md) desktop (plugin is `isDesktopOnly: true`)
- [Ollama](https://ollama.com) running locally on `http://localhost:11434`
- An embedding model pulled in Ollama, e.g.:
  ```sh
  ollama pull nomic-embed-text
  ```

---

## Setup

### 1. Build the plugin

```sh
cd .obsidian/plugins/ollama-semantic-search
npm install
npm run build
```

### 2. Enable in Obsidian

Settings → Community Plugins → disable Restricted Mode → enable **Ollama Semantic Search**.

### 3. Configure the plugin

Settings → Ollama Semantic Search:

- **Ollama embedding model** — model name as it appears in Ollama (default: `nomic-embed-text`)
- **Results to show** — maximum number of similar notes to display (1–50, default: 10)
- **Minimum similarity threshold** — notes scoring below this cosine similarity value are hidden (slider 0.00–1.00, default: 0 = show all)
- **Auto-reindex delay** — seconds to wait after a file is created or modified before re-embedding it (slider 1–60s, default: 5s; value shown inline)

### 4. Index your vault

Click the **search icon** in the ribbon to open the sidebar, then click **Reindex All**. Progress is shown inline and via notices. The index is saved to `.ollama-index.json` at the vault root.

Reindexing is incremental — only notes modified since the last run are re-embedded.

### 5. Active-note panel

When you open or edit a note the sidebar automatically shows the most similar notes at the top, sorted by score. The active note itself is excluded from its own results. While editing, the panel refreshes after the configured auto-reindex delay.

### 6. Search

Type a query in the search field and press Enter or click **Search**. Results are ranked by cosine similarity. Click any result to open the note.

---

## Architecture

```
src/
├── main.ts            Plugin entrypoint — wires everything together
├── settings.ts        Settings tab — persists user configuration
├── search-view.ts     Sidebar UI — search input, reindex button, results list
├── indexer.ts         Core logic — Ollama calls, index I/O, cosine similarity, search
├── auto-reindex.ts    Debounce helper — pure, framework-free
├── indexer.test.ts    Tests for indexer functions
└── auto-reindex.test.ts  Tests for debounce behaviour
```

The plugin deliberately separates pure logic (`indexer.ts`, `auto-reindex.ts`) from Obsidian lifecycle (`main.ts`) and UI (`search-view.ts`). The pure modules have no Obsidian imports and are fully unit-tested.

### `src/main.ts`

Extends Obsidian's `Plugin` class. Responsibilities:

- Registers the `OllamaSearchView` view type with the workspace
- Adds the ribbon icon and the `open` command as alternative entry points
- Registers the settings tab
- Registers vault `create` and `modify` event listeners for auto-reindexing
- Owns `loadSettings` / `saveSettings` (thin wrappers over `loadData` / `saveData`)

What it is not: it contains no UI rendering, no Ollama calls, and no index I/O.

### `src/settings.ts`

Extends `PluginSettingTab`. Responsibilities:

- Defines the `OllamaSearchSettings` interface (`ollamaModel`, `debounceDelay`, `topN`, `minSimilarity`) and its defaults
- Renders: text field for the Ollama model name; number input for `topN` (1–50); slider for `minSimilarity` (0.00–1.00); slider for auto-reindex delay (1–60s) — both sliders show their current value inline next to the control
- Persists changes immediately via `plugin.saveSettings()`

What it is not: it does not validate the model name against what Ollama has available — that failure surfaces naturally when the first embed call fails.

### `src/search-view.ts`

Extends `ItemView` (Obsidian's sidebar panel API). Responsibilities:

- Builds and owns the DOM: active-note "Similar notes" panel (top), search input row, reindex button, status line, manual search results
- **Active-note panel** — listens to `file-open` and (debounced) `editor-change` workspace events; uses the pre-computed index vector when available, falls back to a live `embed` call when the note is not yet indexed; filters results by `minSimilarity` and `topN` from settings, excludes the active note from its own results
- **Reindex All** — iterates all vault `.md` files, skips those whose `mtime` matches the cached entry, embeds the rest via `indexer.embed`, writes the updated index
- **Search** — embeds the query, runs `indexer.search` with `topN` and `minSimilarity` from settings, renders clickable result rows
- Opens notes on click via `app.workspace.openLinkText`

What it is not: it contains no similarity math, no Ollama HTTP logic, and no index I/O — all of those live in `indexer.ts`. It does not watch for vault file changes; that responsibility belongs to `main.ts`.

### `src/indexer.ts`

Pure TypeScript — the only dependency is the `obsidian` type for `TFile`. Responsibilities:

- `embed(text, model)` — POSTs to `http://localhost:11434/api/embeddings` and returns the float array
- `cosineSimilarity(a, b)` — computes dot product over L2 norms
- `search(queryVec, index, topN)` — scores every entry in the index and returns the top N sorted by descending similarity
- `loadIndex(adapter)` / `saveIndex(adapter, index)` — read and write `.ollama-index.json` via the vault adapter
- `indexSingleFile(file, model, vault, embedFn?)` — loads the index, embeds a single file, and writes back; `embedFn` is injectable for testing

What it is not: it contains no UI, no event listeners, and no Obsidian workspace access. The `embedFn` parameter defaults to `embed` but is injectable so tests can run without a real Ollama server.

### `src/auto-reindex.ts`

A single pure function with no dependencies. Responsibilities:

- `createDebouncer(delayMs, fn)` — returns a debounced wrapper that resets the timer on every call and only invokes `fn` once the delay has elapsed without a new call

What it is not: it has no knowledge of Obsidian, files, or the index. It is a general-purpose debounce utility extracted specifically to be unit-testable with fake timers.

---

## Index file

`.ollama-index.json` at the vault root stores a JSON object:

```json
{
  "path/to/note.md": {
    "mtime": 1718000000000,
    "vec": [0.012, -0.034, ...]
  }
}
```

You can add it to your vault's `.gitignore` (or equivalent) if you do not want to commit it — it will be regenerated by Reindex All.

---

## Development

```sh
npm run dev        # watch mode, rebuilds on save
npm run build      # type-check + production build
npm test           # run test suite once
npm run test:watch # run tests in watch mode
```

The build output is `main.js` at the plugin root (gitignored). Obsidian loads it directly.

Tests live alongside source files (`*.test.ts`) and are excluded from the production `tsconfig.json`. The test suite uses [Vitest](https://vitest.dev) with a minimal hand-written mock for the `obsidian` module (`__mocks__/obsidian.ts`).
