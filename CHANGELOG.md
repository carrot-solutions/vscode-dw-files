# Changelog

All notable changes to this project are documented in this file.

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