# Changelog

All notable changes to this project are documented in this file.

## 0.0.10 - 2026-12-08

- Keep generated CLI response handlers on one line for interactive shell compatibility.

## 0.0.9 - 2026-12-08

- Downloads only changed files and verifies downloaded checksums.

## 0.0.8 - 2026-12-08

- Added a confirmed folder deploy command with remote-change conflict reporting.

## 0.0.7 - 2026-12-08

- Updated generated commands for Dynamicweb CLI 2.x.
- Added per-profile `host` and OAuth/API-key authentication settings.
- Added structured JSON response handling for clear success and error messages.

## 0.0.1 - 2026-07-13

- Added Explorer commands to upload and download selected files.
- Added support for selecting and processing multiple files.
- Added folder upload and download support with --asDirectory.
- Added profile switching support from Explorer context menu.

## 0.0.2 - 2026-07-28

- Enhance upload and download commands with verification and createEmpty option

## 0.0.3 - 2026-07-28

- Fix download folder command and streamline local destination path logic in extension.js

## 0.0.4 - 2026-08-25

- Fix folder upload destination so selected folders are created at their own remote path instead of uploading contents to the parent/root path.
- Add recursive post-upload folder verification to check that the uploaded folder and all local subfolders exist on the server.

## 0.0.5 - 2026-11-16

- Fix folder uploads to use the selected folder's remote path and verify the uploaded folder and its subfolders.
- Add the `--asFile` option to file downloads.

## 0.0.6 - 2026-11-16

- Rename the extension to Truvio Files and update its description and marketplace keywords.
