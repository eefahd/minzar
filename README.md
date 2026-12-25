# Minzar

Fast cross-platform photo preview & forensics. Tauri 2 + React + TypeScript.

![Minzar showing a photo with its folder tree, filmstrip and metadata inspector](docs/screenshot.webp)

## Features

- **Browse:** single, grid and list views, a folder tree and a filmstrip.
- **Compare:** put two images in a split slider, an overlay, or side by side.
- **Metadata:** EXIF, GPS, colour space, histogram, and MD5 and SHA-256 hashes.
- **Forensics:** error level analysis (ELA), JPEG quality and structure, a hex view, and warnings about edits.
- **Private:** Minzar works 100% offline. Your images never leave your computer.

Minzar opens JPEG, PNG, GIF, WebP, BMP, TIFF, ICO, HEIC and AVIF. HEIC and AVIF are preview only, and need support from your system.

## Install

Download the file for your system from the [latest release](https://github.com/eefahd/minzar/releases/latest):

| System | File | First launch |
|---|---|---|
| macOS | `.dmg` | Drag Minzar to Applications and open it. If macOS blocks it, select **Open Anyway** in **System Settings > Privacy & Security**. |
| Windows | `-setup.exe` | If Windows shows a warning, select **More info > Run anyway**. |
| Linux | `.deb`, `.rpm` or `.AppImage` | Make the `.AppImage` executable before you open it. |

The warnings appear because the app has no paid developer certificate.

## Build from source

Install [Node.js](https://nodejs.org) 20 or later, [Rust](https://rustup.rs) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your system. Then run:

```bash
git clone https://github.com/eefahd/minzar.git
cd minzar
npm install
npm run tauri dev      # run the app
npm run tauri build    # build the installer
```

On macOS, `./scripts/install-and-set-default.sh` installs the built app and makes it your default image viewer.

## License

[MIT](LICENSE)
