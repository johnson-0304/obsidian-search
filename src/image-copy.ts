import { MarkdownView, Menu, Notice, type Plugin, requestUrl, TFile } from "obsidian";

export const IMAGE_PATH = /\.(avif|bmp|gif|jpe?g|png|svg|webp)$/i;

export function registerImageCopy(plugin: Plugin) {
  const { workspace, vault } = plugin.app;
  plugin.registerEvent(workspace.on("file-menu", (menu, file, source) => {
    if (source === "file-explorer-context-menu" && file instanceof TFile && IMAGE_PATH.test(file.path)) {
      addCopyImage(menu, vault.getResourcePath(file));
    }
  }));
  plugin.registerEvent(workspace.on("editor-menu", (menu, _editor, info) => {
    if (!(info instanceof MarkdownView)) return;
    const image = info.containerEl.querySelector<HTMLImageElement>(".markdown-source-view img[src]:hover");
    if (image) addCopyImage(menu, image.currentSrc || image.src);
  }));
  plugin.registerDomEvent(document, "contextmenu", (evt) => {
    const image = evt.target;
    if (evt.defaultPrevented || !(image instanceof HTMLImageElement)) return;
    if (!image.closest(".markdown-preview-view, .image-container, .lightbox-media, .us-preview")) return;
    showImageMenu(evt, image.currentSrc || image.src);
  }, { capture: true });
}

export function showImageMenu(evt: MouseEvent, src: string) {
  evt.preventDefault();
  const menu = new Menu();
  addCopyImage(menu, src);
  menu.showAtMouseEvent(evt);
}

function addCopyImage(menu: Menu, src: string) {
  menu.addItem((item) => item.setTitle("Copy image").setIcon("copy").onClick(async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": imagePng(src) })]);
      new Notice("Image copied.");
    } catch (error) {
      console.error("Could not copy image", error);
      new Notice("Could not copy image.");
    }
  }));
}

async function imagePng(src: string): Promise<Blob> {
  let blob: Blob;
  if (/^https?:/i.test(src)) {
    const response = await requestUrl(src);
    blob = new Blob([response.arrayBuffer], { type: response.headers["content-type"] });
  } else {
    const response = await fetch(src);
    if (!response.ok) throw new Error(`Image request failed: ${response.status}`);
    blob = await response.blob();
  }
  if (blob.type === "image/png") return blob;

  const image = new Image();
  image.src = URL.createObjectURL(blob);
  try {
    await image.decode();
    const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    return await canvas.convertToBlob();
  } finally {
    URL.revokeObjectURL(image.src);
  }
}
