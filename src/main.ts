import { addIcon, Plugin, removeIcon, TAbstractFile, TFile, TFolder } from "obsidian";
import { registerImageCopy } from "./image-copy";
import type { Entry } from "./search";
import { SearchModal } from "./modal";

const READ_BATCH = 64;
const SEARCH_ICON = `
  <g fill="none" stroke="currentColor" stroke-width="8" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="42" cy="42" r="33"/>
    <path d="M65.5 65.5 92 92" stroke-width="10"/>
    <path d="M26 35 42 27 58 35 42 43Z M26 49 42 57 58 49" stroke-width="6.5"/>
  </g>`;

export default class UnifiedSearchPlugin extends Plugin {
  /** Keyed by vault path. Kept fully in memory: a substring scan over it is a few ms per keystroke. */
  entries = new Map<string, Entry>();
  ready = false;

  async onload() {
    registerImageCopy(this);
    addIcon(this.manifest.id, SEARCH_ICON);
    this.register(() => removeIcon(this.manifest.id));
    this.addRibbonIcon(this.manifest.id, "Unified search", () => this.openSearch());
    this.addCommand({ id: "open", name: "Open search", callback: () => this.openSearch() });

    this.app.workspace.onLayoutReady(async () => {
      // Registered before the initial scan so edits made while it runs are not lost.
      this.registerEvent(this.app.vault.on("create", (file) => this.indexTree(file)));
      this.registerEvent(this.app.vault.on("modify", (file) => this.indexTree(file)));
      this.registerEvent(this.app.vault.on("delete", (file) => this.remove(file.path)));
      this.registerEvent(
        this.app.vault.on("rename", (file, oldPath) => {
          this.remove(oldPath);
          this.indexTree(file);
        }),
      );
      // Batched so thousands of notes do not open thousands of file handles at once.
      const files = this.app.vault.getAllLoadedFiles();
      for (let i = 0; i < files.length; i += READ_BATCH) {
        await Promise.all(files.slice(i, i + READ_BATCH).map((file) => this.indexFile(file)));
      }
      this.ready = true;
    });
  }

  private openSearch() {
    new SearchModal(this.app, this).open();
  }

  private indexTree(file: TAbstractFile) {
    void this.indexFile(file);
    if (file instanceof TFolder) {
      for (const child of file.children) this.indexTree(child);
    }
  }

  private async indexFile(file: TAbstractFile) {
    if (file instanceof TFolder && file.isRoot()) return;
    const isNote = file instanceof TFile && file.extension === "md";
    const content = isNote ? await this.app.vault.cachedRead(file) : "";
    this.entries.set(file.path, {
      path: file.path,
      isFolder: file instanceof TFolder,
      lowerPath: (isNote ? file.path.slice(0, -".md".length) : file.path).toLowerCase(),
      lowerName: (isNote ? file.basename : file.name).toLowerCase(),
      content,
      lower: content.toLowerCase(),
      mtime: file instanceof TFile ? file.stat.mtime : 0,
    });
  }

  /** Removes a file, or a folder together with everything indexed under it. */
  private remove(path: string) {
    this.entries.delete(path);
    const prefix = path + "/";
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) this.entries.delete(key);
    }
  }
}
