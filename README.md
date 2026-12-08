# DW Upload Selected File Extension

Adds Explorer context actions:

- `DW: Upload Selected File`
- `DW: Download Selected File`
- `DW: Upload Selected Folder`
- `DW: Download Selected Folder`
- `DW: Deploy Selected Folder`

## What it runs

Upload:

```sh
dw files ./DWProject.Files/Files/path/to/file.ext /path/to --import --overwrite --createEmpty --host staging.example.com --auth oauth --clientIdEnv DW_CLIENT_ID --clientSecretEnv DW_CLIENT_SECRET --output json
```

Upload folder:

```sh
dw files ./DWProject.Files/Files/path/to/folder /path/to --import --overwrite --createEmpty --asDirectory --host staging.example.com --auth oauth --clientIdEnv DW_CLIENT_ID --clientSecretEnv DW_CLIENT_SECRET --output json
```

Download:

```sh
dw files /path/to/file.ext ./DWProject.Files/Files/path/to --export --overwrite --changed-only --verify --asFile --host staging.example.com --auth oauth --clientIdEnv DW_CLIENT_ID --clientSecretEnv DW_CLIENT_SECRET --output json
```

Download folder:

```sh
dw files /path/to/folder ./DWProject.Files/Files/path/to --export --overwrite --changed-only --verify --asDirectory --host staging.example.com --auth oauth --clientIdEnv DW_CLIENT_ID --clientSecretEnv DW_CLIENT_SECRET --output json
```

Downloads skip files that already match local content and verify each downloaded file against its server checksum.

Deploy folder:

```sh
dw files deploy ./DWProject.Files/Files/path/to/folder /path/to/folder --fail-on-remote-change --host staging.example.com --auth oauth --clientIdEnv DW_CLIENT_ID --clientSecretEnv DW_CLIENT_SECRET --output json
```

Deploy asks for confirmation because it replaces the remote folder contents and removes files that do not exist locally. If remote files changed since the last sync, deployment stops and the terminal lists every conflicting remote path. CLI 2 deploy requires Dynamicweb 10.29 or later.

The file paths are generated from the selected file.

## Settings

Configure `.vscode/dw-files.json`:

```json
{
	"activeProfile": "staging",
	"context": "DWProject.Files/Files",
	"ignore": [
		"Files/Integration/jobs",
		"System/Log",
		"System/Repositories",
		"System/SmartSearches",
		"System/LiveIntegration",
		"/.vscode",
		"/.git",
		"/.cache",
		"GlobalSettings.*",
		"*.license",
		".DS_Store",
		"*.gz",
		"*.log",
		"_parsed",
		"Cache.net"
	],
	"profiles": [
		{
			"name": "staging",
			"host": "staging.example.com",
			"auth": "oauth",
			"clientIdEnv": "DW_CLIENT_ID",
			"clientSecretEnv": "DW_CLIENT_SECRET",
			"uploadOnSave": true
		},
		{
			"name": "production",
			"host": "www.example.com",
			"auth": "apiKey",
			"apiKeyEnv": "DW_API_KEY",
			"uploadOnSave": false
		}
	]
}
```

- `context`: workspace-relative folder that acts as local root (shared by all profiles).
- `ignore`: glob-like patterns checked against context-relative paths (leading `/` means workspace-root path); shared by all profiles.
- `profiles`: array of upload profiles.
- `profiles[].name`: profile name shown in the profile picker.
- `profiles[].host`: Dynamicweb 10 host name used by CLI 2. Use a bare host name, for example `staging.example.com`.
- `profiles[].auth`: Authentication mode: `oauth` (default) or `apiKey`.
- `profiles[].clientIdEnv` / `profiles[].clientSecretEnv`: Environment variable names for OAuth credentials.
- `profiles[].apiKeyEnv`: Environment variable name containing the API key when `auth` is `apiKey`.
- `profiles[].env`: Legacy saved CLI environment name; its CLI 2 credentials are used when no `host` is set. Prefer `host` for new profiles.
- `profiles[].uploadOnSave`: when `true`, saving an eligible file automatically runs upload using this profile when it is active.
- `activeProfile`: optional default profile used by `DW: Upload Selected File` and auto-upload on save.

Operations request `--output json` and inspect the CLI response. The terminal prints a success message only when the response has `ok: true`; otherwise it displays the CLI's error message (or an invalid-response message if the output is not valid JSON).

Context menu commands:

- `DW: Upload Selected File`: uploads using `activeProfile` (or first profile if not set).
- `DW: Download Selected File`: downloads using `activeProfile` (or first profile if not set).
- `DW: Upload Selected Folder`: uploads folder(s) using `activeProfile` and `--asDirectory`.
- `DW: Download Selected Folder`: downloads folder(s) using `activeProfile` and `--asDirectory`.
- `DW: Deploy Selected Folder`: deploys folder(s) using `activeProfile`, after confirmation, with `--fail-on-remote-change`.
- `DW: Upload Selected File (Choose Profile)`: lets you pick any configured profile at upload time.

## How to use

1. Start the launch profile `VS Code: DW Upload Extension`.
2. In the Extension Development Host window, right-click a file or folder under your configured `context` path.
3. Click the matching upload/download command for file or folder.

The command runs in an integrated terminal named `DW Upload`.
