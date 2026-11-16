## Publish packaging

One-time setup:

```sh
npm install -g @vscode/vsce
```

Login to VS Marketplace publisher:

```sh
vsce login carrot-solutions-pty-ltd
```

When prompted, paste your Azure DevOps Personal Access Token (PAT).

Create the extension package (`.vsix`):

```sh
vsce package
```

Optional publish command:

```sh
vsce publish
```
