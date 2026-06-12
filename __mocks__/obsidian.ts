import { vi } from "vitest";

export class TAbstractFile {
  path: string = "";
}

export class TFile extends TAbstractFile {
  basename: string;
  extension: string;
  stat: { mtime: number; ctime: number; size: number };

  constructor(path: string, mtime = 0) {
    super();
    this.path = path;
    this.extension = path.split(".").pop() ?? "";
    this.basename = path.split("/").pop()?.replace(/\.[^.]+$/, "") ?? path;
    this.stat = { mtime, ctime: 0, size: 0 };
  }
}

export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
  constructor(path: string) {
    super();
    this.path = path;
  }
}

export class Vault {
  private store: Map<string, string> = new Map();

  getMarkdownFiles = vi.fn((): TFile[] => []);
  cachedRead = vi.fn(async (file: TFile): Promise<string> => this.store.get(file.path) ?? "");

  adapter = {
    read: vi.fn(async (path: string): Promise<string> => {
      const val = this.store.get(path);
      if (val === undefined) throw new Error("file not found");
      return val;
    }),
    write: vi.fn(async (path: string, content: string): Promise<void> => {
      this.store.set(path, content);
    }),
  };

  _setFile(path: string, content: string): void {
    this.store.set(path, content);
  }
}

export class App {
  vault = new Vault();
}

export class Plugin {}

export class Notice {
  constructor(public message: string) {}
}
