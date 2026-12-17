# Unified Search

One search box for Obsidian that matches **file path, file name and note content together**, using plain
case-insensitive substring matching: `10002` finds `xxxx10002xxxx`, and Chinese text needs no word segmentation.

## Usage

- Click the search icon in the left ribbon, or run **Unified Search: Open search** (assign a hotkey in Settings → Hotkeys).
- Type one or more terms. Every term must appear somewhere in the path, file name or content.
  Use `"quoted text"` to search a phrase that contains spaces.
- Ranking: file-name hits first, then folder-path hits, then content hits; ties go to the most recently modified file.
- `↑` / `↓` select (the right pane previews the note with matches highlighted), `Enter` opens it in a new tab with the
  first match selected, `Esc` closes.
- Select and copy text in the read-only preview. Click **Edit** to open the original note in a new tab.
- Right-click an image in a note, the image viewer, or the file explorer and choose **Copy image**.
  This also works on image search results and their previews. The clipboard receives a still image.

Folders are results too: opening one reveals and expands it in the file explorer.
Non-Markdown files (PDF, images, …) are matched by path only.

On mobile, tap a result to show its preview below the list. Tap the same result again to open it,
or tap the down arrow to collapse the preview.

## Install with BRAT

1. Install and enable **BRAT** from Community plugins.
2. BRAT → **Add beta plugin** → paste this repository's GitHub URL → enable **Unified Search**.

## Release

Bump `version` in `manifest.json` and `package.json`, commit, then push a tag with the same version (no `v` prefix).
The `Release` workflow builds and attaches `main.js`, `manifest.json` and `styles.css`:

```bash
git tag 0.1.0
git push origin 0.1.0
```

## Develop

`npm run dev` rebuilds `main.js` on change. Symlink or copy `main.js`, `manifest.json` and `styles.css` into
`<vault>/.obsidian/plugins/unified-search/` and reload Obsidian.
