import { App, Keymap, MarkdownView, Modal, Notice, Platform, setIcon, type TFolder } from "obsidian";
import type UnifiedSearchPlugin from "./main";
import { type Hit, matchRanges, parseQuery, search } from "./search";

// Rendering more rows than anyone scrolls through only costs DOM time.
const RESULT_LIMIT = 100;
const SNIPPET_RADIUS = 60;
// A one-letter query can hit a long note thousands of times; past this the rest stays plain text.
const MAX_MARKS = 500;
const PREVIEW_CHARS = 12000;

export class SearchModal extends Modal {
  private inputEl!: HTMLInputElement;
  private statusEl!: HTMLElement;
  private resultsEl!: HTMLElement;
  private previewEl!: HTMLElement;
  private terms: string[] = [];
  private hits: Hit[] = [];
  private selected = 0;

  constructor(app: App, private plugin: UnifiedSearchPlugin) {
    super(app);
  }

  onOpen() {
    this.modalEl.addClass("us-modal");
    if (Platform.isMobile) this.modalEl.addClass("us-mobile");
    this.inputEl = this.contentEl.createEl("input", {
      cls: "us-input",
      attr: { type: "text", placeholder: "Search path, file name or content…" },
    });
    this.statusEl = this.contentEl.createDiv("us-status");
    const body = this.contentEl.createDiv("us-body");
    this.resultsEl = body.createDiv("us-results");
    this.previewEl = body.createDiv("us-preview");

    this.inputEl.addEventListener("input", () => this.runSearch());
    this.inputEl.addEventListener("keydown", (evt) => this.onKey(evt));
    this.inputEl.focus();
    this.runSearch();
  }

  onClose() {
    this.contentEl.empty();
  }

  private runSearch() {
    this.terms = parseQuery(this.inputEl.value);
    const indexing = this.plugin.ready ? "" : ` (indexing, ${this.plugin.entries.size} items so far)`;
    if (this.terms.length === 0) {
      this.hits = [];
      this.statusEl.setText(`Type to search${indexing}`);
    } else {
      const { hits, total } = search(this.plugin.entries.values(), this.terms, RESULT_LIMIT);
      this.hits = hits;
      const shown = total > hits.length ? `, showing ${hits.length}` : "";
      this.statusEl.setText(`${total} results${shown}${indexing}`);
    }
    this.renderResults();
    // Leave the first row unselected on mobile so its first tap also previews.
    this.select(Platform.isMobile ? -1 : 0);
  }

  private renderResults() {
    this.resultsEl.empty();
    this.hits.forEach((hit, i) => {
      const { entry } = hit;
      const item = this.resultsEl.createDiv("us-item");
      const slash = entry.path.lastIndexOf("/");
      const name = entry.path.slice(slash + 1);
      const nameEl = item.createDiv("us-name");
      if (entry.isFolder) setIcon(nameEl.createSpan("us-folder-icon"), "folder");
      appendHighlighted(nameEl, entry.isFolder ? name : name.replace(/\.md$/, ""), this.terms);
      if (slash > 0) appendHighlighted(item.createDiv("us-folder"), entry.path.slice(0, slash), this.terms);
      const at = firstContentMatch(hit, this.terms);
      if (at !== -1) {
        const start = Math.max(0, at - SNIPPET_RADIUS);
        const text = entry.content.slice(start, at + SNIPPET_RADIUS).replace(/\s+/g, " ");
        appendHighlighted(item.createDiv("us-snippet"), (start > 0 ? "…" : "") + text, this.terms);
      }
      if (!Platform.isMobile) {
        item.addEventListener("mousemove", (evt) => {
          if (evt.buttons === 0 && this.selected !== i) this.select(i);
        });
      }
      item.addEventListener("click", (evt) => {
        if (Platform.isMobile && this.selected !== i) this.select(i);
        else void this.openHit(hit, evt);
      });
    });
  }

  private select(index: number) {
    const items = this.resultsEl.children;
    items[this.selected]?.removeClass("is-selected");
    this.selected = index;
    items[index]?.addClass("is-selected");
    items[index]?.scrollIntoView({ block: "nearest" });
    this.renderPreview();
  }

  private renderPreview() {
    this.previewEl.empty();
    const hit = this.hits[this.selected];
    if (!hit) {
      if (this.hits.length) this.previewEl.setText("Tap a result to preview it. Tap again to open.");
      return;
    }
    const header = this.previewEl.createDiv("us-preview-header");
    header.createDiv({ cls: "us-preview-path", text: hit.entry.path });
    if (!hit.entry.isFolder && hit.entry.path.endsWith(".md")) {
      const edit = header.createEl("button", { text: "Edit" });
      edit.addEventListener("click", (evt) => void this.openHit(hit, evt));
    }
    const body = this.previewEl.createDiv("us-preview-text");
    if (hit.entry.isFolder) {
      const folder = this.app.vault.getFolderByPath(hit.entry.path);
      body.setText(folder ? `Items in this folder: ${folder.children.length}` : "Folder not found.");
      return;
    }
    if (hit.entry.content === "") {
      body.setText("No text preview.");
      return;
    }
    // Only a window around the first hit: laying out a huge note on every arrow key is what would feel slow.
    const at = Math.max(0, firstContentMatch(hit, this.terms));
    const start = Math.max(0, at - PREVIEW_CHARS / 4);
    const end = start + PREVIEW_CHARS;
    const text = hit.entry.content.slice(start, end);
    appendHighlighted(body, (start > 0 ? "…" : "") + text + (end < hit.entry.content.length ? "…" : ""), this.terms);
    body.querySelector("mark")?.scrollIntoView({ block: "center" });
  }

  private onKey(evt: KeyboardEvent) {
    if (evt.key === "ArrowDown" || evt.key === "ArrowUp") {
      evt.preventDefault();
      if (this.hits.length === 0) return;
      const step = evt.key === "ArrowDown" ? 1 : -1;
      if (this.selected === -1) this.select(step === 1 ? 0 : this.hits.length - 1);
      else this.select((this.selected + step + this.hits.length) % this.hits.length);
    } else if (evt.key === "Enter" && !evt.isComposing) {
      evt.preventDefault();
      const hit = this.hits[Math.max(0, this.selected)];
      if (hit) void this.openHit(hit, evt);
    }
  }

  /** Reveals a folder or opens a file in a new tab (Mod+Alt = split, Mod+Alt+Shift = window) and selects the first body match. */
  private async openHit(hit: Hit, evt: KeyboardEvent | MouseEvent) {
    if (hit.entry.isFolder) {
      this.close();
      return revealFolder(this.app, hit.entry.path);
    }
    const file = this.app.vault.getFileByPath(hit.entry.path);
    if (!file) return;
    this.close();
    const leaf = this.app.workspace.getLeaf(Keymap.isModEvent(evt) || "tab");
    await leaf.openFile(file);
    const at = firstContentMatch(hit, this.terms);
    if (at === -1 || !(leaf.view instanceof MarkdownView)) return;
    const term = this.terms.find((t) => hit.entry.lower.startsWith(t, at))!;
    const editor = leaf.view.editor;
    const from = editor.offsetToPos(at);
    const to = editor.offsetToPos(at + term.length);
    editor.setSelection(from, to);
    editor.scrollIntoView({ from, to }, true);
  }
}

async function revealFolder(app: App, path: string) {
  const folder = app.vault.getFolderByPath(path);
  const [leaf] = app.workspace.getLeavesOfType("file-explorer");
  if (!folder || !leaf) {
    new Notice(folder ? "File explorer is unavailable." : "Folder not found.");
    return;
  }
  await app.workspace.revealLeaf(leaf);
  // The file explorer's reveal and expand methods are undocumented Obsidian APIs.
  const view = leaf.view as typeof leaf.view & {
    revealInFolder?: (folder: TFolder) => void;
    fileItems?: Record<string, { setCollapsed?: (collapsed: boolean) => Promise<void> }>;
  };
  if (typeof view?.revealInFolder !== "function") {
    new Notice("File explorer cannot reveal this folder.");
    return;
  }
  view.revealInFolder(folder);
  const item = view.fileItems?.[path];
  if (typeof item?.setCollapsed !== "function") {
    new Notice("File explorer cannot expand this folder.");
    return;
  }
  await item.setCollapsed(false);
}

/** Offset of the earliest body occurrence of any term, or -1 when all terms matched the path only. */
function firstContentMatch(hit: Hit, terms: string[]): number {
  let first = -1;
  for (const term of terms) {
    const i = hit.entry.lower.indexOf(term);
    if (i !== -1 && (first === -1 || i < first)) first = i;
  }
  return first;
}

function appendHighlighted(el: HTMLElement, text: string, terms: string[]) {
  let pos = 0;
  for (const [start, end] of matchRanges(text.toLowerCase(), terms, MAX_MARKS)) {
    el.appendText(text.slice(pos, start));
    el.createEl("mark", { text: text.slice(start, end) });
    pos = end;
  }
  el.appendText(text.slice(pos));
}
