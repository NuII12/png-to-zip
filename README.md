# PNG ZIP Hider

A browser-only utility that appends a standard ZIP archive to the end of a PNG file. The PNG bytes are preserved exactly, so the image continues to display normally.

## Run locally

Open `index.html` in a modern browser, or serve this folder with any static web server.

## Deploy to GitHub Pages

1. Create a GitHub repository and upload `index.html`, `style.css`, `app.js`, and this README.
2. Open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select your branch and `/ (root)`, then save.

No build step or backend is required. JSZip is loaded from jsDelivr, so an internet connection is needed to load the library.

## How it works

- Validates the PNG signature and walks its chunks to ensure a complete IEND chunk.
- Builds a ZIP in the browser with JSZip.
- Appends the ZIP bytes after the complete PNG.
- Checks that the PNG prefix is byte-for-byte identical and that JSZip can parse the resulting file.
- Extraction finds the PNG IEND boundary and ZIP End of Central Directory record, then validates and offers the recovered ZIP.

All file processing happens locally in the browser. Files are not sent to a server.

## Compatibility notes

A PNG with trailing ZIP data is still displayable by image viewers that ignore bytes after IEND. ZIP tools vary: some recognize appended/self-extracting ZIP archives when renamed to `.zip`, while others require an archive with a ZIP prefix or do not support prepended data. The dedicated **Extract archive** mode in this app is the reliable way to recover the archive.

The current extractor handles standard single-disk ZIP archives with classic End of Central Directory records. ZIP64 and multi-volume archives are not supported. Very large files are limited by browser memory because this version assembles the output in memory.

## Privacy

The app has no backend, analytics, or file upload endpoint. The JSZip library is downloaded from jsDelivr; user-selected files remain in the browser.
