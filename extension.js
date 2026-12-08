const path = require('path');
const fs = require('fs');
const vscode = require('vscode');

const SETTINGS_RELATIVE_PATH = '.vscode/dw-files.json';
const DEFAULT_COMMON_SETTINGS = {
  context: 'DWProject.Files/Files',
  ignore: []
};
const DEFAULT_PROFILE = {
  name: 'default',
  env: 'dw-staging',
  host: '',
  auth: 'oauth',
  clientIdEnv: 'DW_CLIENT_ID',
  clientSecretEnv: 'DW_CLIENT_SECRET',
  apiKeyEnv: 'DW_API_KEY',
  uploadOnSave: false
};
const DEFAULT_SETTINGS = {
  ...DEFAULT_COMMON_SETTINGS,
  profiles: [DEFAULT_PROFILE],
  activeProfile: DEFAULT_PROFILE.name
};

let uploadTerminal;

function isValidConfigObject(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    return false;
  }

  if (Array.isArray(parsed.profiles)) {
    return parsed.profiles.some((profile) => isValidProfileObject(profile));
  }

  // Backward compatibility for legacy single-profile config.
  return isValidProfileObject(parsed);
}

function isValidProfileObject(profile) {
  return Boolean(
    profile &&
    (
      (typeof profile.host === 'string' && profile.host.trim()) ||
      (typeof profile.env === 'string' && profile.env.trim())
    )
  );
}

function normalizeProfile(profile, index) {
  const fallbackName = `profile-${index + 1}`;
  const normalizedName = typeof profile.name === 'string' && profile.name.trim()
    ? profile.name.trim()
    : fallbackName;
  const normalizedHost = typeof profile.host === 'string' && profile.host.trim()
    ? profile.host.trim()
    : '';
  const normalizedEnv = typeof profile.env === 'string' && profile.env.trim()
    ? profile.env.trim()
    : '';

  return {
    name: normalizedName,
    env: normalizedEnv,
    host: normalizedHost,
    auth: typeof profile.auth === 'string' && ['oauth', 'apiKey'].includes(profile.auth)
      ? profile.auth
      : DEFAULT_PROFILE.auth,
    clientIdEnv: typeof profile.clientIdEnv === 'string' && /^[A-Z_][A-Z0-9_]*$/i.test(profile.clientIdEnv)
      ? profile.clientIdEnv
      : DEFAULT_PROFILE.clientIdEnv,
    clientSecretEnv: typeof profile.clientSecretEnv === 'string' && /^[A-Z_][A-Z0-9_]*$/i.test(profile.clientSecretEnv)
      ? profile.clientSecretEnv
      : DEFAULT_PROFILE.clientSecretEnv,
    apiKeyEnv: typeof profile.apiKeyEnv === 'string' && /^[A-Z_][A-Z0-9_]*$/i.test(profile.apiKeyEnv)
      ? profile.apiKeyEnv
      : DEFAULT_PROFILE.apiKeyEnv,
    uploadOnSave: Boolean(profile.uploadOnSave)
  };
}

function normalizeCommonSettings(parsed) {
  return {
    context: typeof parsed.context === 'string' && parsed.context.trim()
      ? normalizeRelPath(parsed.context)
      : DEFAULT_COMMON_SETTINGS.context,
    ignore: Array.isArray(parsed.ignore) ? parsed.ignore : DEFAULT_COMMON_SETTINGS.ignore
  };
}

function getActiveProfile(settings) {
  const byName = settings.profiles.find((profile) => profile.name === settings.activeProfile);
  return byName || settings.profiles[0];
}

function getProfileByName(settings, profileName) {
  return settings.profiles.find((profile) => profile.name === profileName);
}

function hasValidConfig(workspaceRoot) {
  const settingsPath = path.join(workspaceRoot, SETTINGS_RELATIVE_PATH);
  if (!fs.existsSync(settingsPath)) {
    return false;
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    return isValidConfigObject(parsed);
  } catch {
    return false;
  }
}

async function updateUploadMenuVisibility() {
  const folders = vscode.workspace.workspaceFolders || [];
  const isAnyWorkspaceConfigured = folders.some((folder) => hasValidConfig(folder.uri.fsPath));
  await vscode.commands.executeCommand('setContext', 'dwUpload.configValid', isAnyWorkspaceConfigured);
}

function shellQuote(text) {
  return `'${String(text).replace(/'/g, `'\\''`)}'`;
}

function buildCliV2AuthArgs(profile) {
  if (!profile.host) {
    return '';
  }

  const hostArgs = `--host ${shellQuote(profile.host)}`;
  if (profile.auth === 'apiKey') {
    return `${hostArgs} --apiKey "$${profile.apiKeyEnv}"`;
  }
  if (profile.auth === 'oauth') {
    return `${hostArgs} --auth oauth --clientIdEnv ${shellQuote(profile.clientIdEnv)} --clientSecretEnv ${shellQuote(profile.clientSecretEnv)}`;
  }
  return hostArgs;
}

function buildCliV2ResponseHandler(successMessage, showRemoteConflicts = false) {
  const script = [
    "let response = '';",
    "process.stdin.setEncoding('utf8');",
    "process.stdin.on('data', (chunk) => { response += chunk; });",
    "process.stdin.on('end', () => {",
    '  try {',
    '    const result = JSON.parse(response);',
    `    if (result.ok) { console.log(${JSON.stringify(successMessage)}); return; }`,
    "    const messages = Array.isArray(result.errors) ? result.errors.map((error) => error && error.message).filter(Boolean) : [];",
    `    const remoteChanges = ${showRemoteConflicts} && Array.isArray(result.errors) ? result.errors.flatMap((error) => error && error.details && Array.isArray(error.details.conflicts) ? error.details.conflicts : []) : [];`,
    "    console.error(messages.join('\\n') || `Dynamicweb CLI operation failed (status ${result.status ?? 'unknown'}).`);",
    "    if (remoteChanges.length > 0) {",
    "      console.error('Remote files changed since the last sync:');",
    "      remoteChanges.forEach((file) => console.error(' - ' + (file.path || 'unknown path') + (file.conflict ? ' (' + file.conflict + ')' : '')));",
    '    }',
    '    process.exitCode = 1;',
    '  } catch {',
    "    console.error('Dynamicweb CLI returned an invalid JSON response.');",
    '    process.exitCode = 1;',
    '  }',
    '});'
  ].join('\n');

  return `| node -e ${shellQuote(script)}`;
}

function toPosixPath(text) {
  return String(text).split(path.sep).join('/');
}

function normalizeRelPath(text) {
  return toPosixPath(text).replace(/^\/+/, '');
}

function escapeRegExp(text) {
  return text.replace(/[|\\{}()[\]^$+?.]/g, '\\$&');
}

function globToRegExp(pattern) {
  const normalized = normalizeRelPath(pattern);
  const escaped = escapeRegExp(normalized)
    .replace(/\*\*/g, '<<DOUBLE_STAR>>')
    .replace(/\*/g, '[^/]*')
    .replace(/<<DOUBLE_STAR>>/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

function isIgnored(workspaceRelativePath, contextRelativePath, ignorePatterns) {
  if (!Array.isArray(ignorePatterns) || ignorePatterns.length === 0) {
    return false;
  }

  const wsPath = normalizeRelPath(workspaceRelativePath);
  const ctxPath = normalizeRelPath(contextRelativePath);

  return ignorePatterns.some((pattern) => {
    const raw = String(pattern || '').trim();
    if (!raw) {
      return false;
    }

    const anchoredToRoot = raw.startsWith('/');
    const regExp = globToRegExp(raw);

    if (anchoredToRoot) {
      return regExp.test(wsPath);
    }

    return regExp.test(ctxPath) || ctxPath.startsWith(`${normalizeRelPath(raw)}/`);
  });
}

function readSettings(workspaceRoot) {
  const settingsPath = path.join(workspaceRoot, SETTINGS_RELATIVE_PATH);

  if (!fs.existsSync(settingsPath)) {
    return {
      ...DEFAULT_COMMON_SETTINGS,
      profiles: [{ ...DEFAULT_PROFILE }],
      activeProfile: DEFAULT_SETTINGS.activeProfile
    };
  }

  try {
    const parsed = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));

    if (Array.isArray(parsed.profiles)) {
      const common = normalizeCommonSettings(parsed);
      const validProfiles = parsed.profiles
        .filter((profile) => isValidProfileObject(profile))
        .map((profile, index) => normalizeProfile(profile, index));

      if (validProfiles.length === 0) {
        throw new Error('No valid profiles.');
      }

      const activeProfile = typeof parsed.activeProfile === 'string' && parsed.activeProfile.trim()
        ? parsed.activeProfile.trim()
        : validProfiles[0].name;

      return {
        ...common,
        profiles: validProfiles,
        activeProfile
      };
    }

    // Backward compatibility for legacy single-profile config.
    if (isValidProfileObject(parsed)) {
      const common = normalizeCommonSettings(parsed);
      const legacyProfile = normalizeProfile(parsed, 0);
      return {
        ...common,
        profiles: [legacyProfile],
        activeProfile: legacyProfile.name
      };
    }

    throw new Error('Invalid configuration format.');
  } catch {
    vscode.window.showErrorMessage('DW files extension: invalid .vscode/dw-files.json, using defaults.');
    return {
      ...DEFAULT_COMMON_SETTINGS,
      profiles: [{ ...DEFAULT_PROFILE }],
      activeProfile: DEFAULT_SETTINGS.activeProfile
    };
  }
}

function writeActiveProfile(workspaceRoot, profileName) {
  const settingsPath = path.join(workspaceRoot, SETTINGS_RELATIVE_PATH);
  const settings = readSettings(workspaceRoot);

  settings.activeProfile = profileName;

  const nextConfig = {
    context: settings.context,
    ignore: settings.ignore,
    profiles: settings.profiles,
    activeProfile: settings.activeProfile
  };

  fs.writeFileSync(settingsPath, `${JSON.stringify(nextConfig, null, 2)}\n`, 'utf8');
}

function getUploadTerminal() {
  if (uploadTerminal && uploadTerminal.exitStatus === undefined) {
    return uploadTerminal;
  }

  uploadTerminal = vscode.window.createTerminal({
    name: 'DW Files'
  });

  return uploadTerminal;
}

function resolveUploadPaths(fileUri, options = {}) {
  if (!fileUri || fileUri.scheme !== 'file') {
    return { error: 'Select a file or folder in Explorer first.' };
  }

  const workspaceFolder = vscode.workspace.getWorkspaceFolder(fileUri);
  if (!workspaceFolder) {
    return { error: 'The selected path is not inside an open workspace folder.' };
  }

  const workspaceRoot = workspaceFolder.uri.fsPath;
  if (!hasValidConfig(workspaceRoot)) {
      return { error: 'Missing or invalid .vscode/dw-files.json. Set a non-empty "env" value.' };
  }

  const workspaceRelativePath = normalizeRelPath(path.relative(workspaceRoot, fileUri.fsPath));
  const settings = readSettings(workspaceRoot);
  const selectedProfile = options.profileName
    ? getProfileByName(settings, options.profileName)
    : getActiveProfile(settings);

  let stat;
  try {
    stat = fs.statSync(fileUri.fsPath);
  } catch {
    return { error: 'Selected path does not exist on disk.' };
  }

  if (!stat.isFile() && !stat.isDirectory()) {
    return { error: 'Selected path must be a file or folder.' };
  }

  if (!selectedProfile) {
    return { error: 'No valid profile found in .vscode/dw-files.json.' };
  }

  const contextRoot = normalizeRelPath(settings.context);

  if (!workspaceRelativePath || workspaceRelativePath.startsWith('..')) {
    return { error: 'Could not compute a workspace-relative path for the selected file.' };
  }

  if (!workspaceRelativePath.startsWith(`${contextRoot}/`)) {
    if (workspaceRelativePath === contextRoot) {
      // Allow selecting the context root folder itself.
    } else {
    return {
        error: `Selected path must be under ${contextRoot}/.`
    };
    }
  }

  const isContextRoot = workspaceRelativePath === contextRoot;
  const contextRelativePath = isContextRoot
    ? ''
    : workspaceRelativePath.slice(contextRoot.length + 1);

  if (!contextRelativePath && !stat.isDirectory()) {
    return { error: 'Please select a file inside the configured context folder.' };
  }

  if (contextRelativePath && isIgnored(workspaceRelativePath, contextRelativePath, settings.ignore)) {
    return { error: 'Selected file is ignored by extension settings.' };
  }

  const remoteFolder = path.posix.dirname(contextRelativePath || '.');
  const remotePath = remoteFolder === '.' ? '/' : `/${remoteFolder}`;
  const remoteDirectoryPath = contextRelativePath ? `/${normalizeRelPath(contextRelativePath)}` : '/';
  return {
    workspaceRoot,
    workspaceRelativePath,
    contextRelativePath,
    remotePath,
    remoteDirectoryPath,
    isDirectory: stat.isDirectory(),
    profile: selectedProfile,
    settings
  };
}

function runUpload(paths) {
  runDwFilesBatch(paths, 'import');
}

function runDownload(paths) {
  runDwFilesBatch(paths, 'export');
}

async function runDeploy(paths) {
  const selection = paths.length === 1
    ? paths[0].contextRelativePath || paths[0].workspaceRelativePath
    : `${paths.length} folders`;
  const confirmation = await vscode.window.showWarningMessage(
    `Deploy ${selection}? This replaces the remote folder contents and removes files that are not in the local folder.`,
    { modal: true },
    'Deploy'
  );

  if (confirmation !== 'Deploy') {
    return;
  }

  runDwFilesBatch(paths, 'deploy');
}

function runDwFilesBatch(pathsInput, mode) {
  const pathsList = Array.isArray(pathsInput) ? pathsInput : [pathsInput];
  if (pathsList.length === 0) {
    return;
  }

  const grouped = new Map();
  pathsList.forEach((paths) => {
    const key = `${paths.workspaceRoot}::${paths.profile.env}`;
    if (!grouped.has(key)) {
      grouped.set(key, []);
    }

    grouped.get(key).push(paths);
  });

  const terminal = getUploadTerminal();
  terminal.show(true);

  grouped.forEach((groupPaths) => {
    const [first] = groupPaths;
    const commands = [
      'set -o pipefail',
      `cd ${shellQuote(first.workspaceRoot)}`,
      ...groupPaths.map((paths) => {
        const asDirectoryFlag = paths.isDirectory ? ' --asDirectory' : '';
        const authArgs = buildCliV2AuthArgs(paths.profile);
        let transferCommand;

        if (mode === 'import') {
          // Import expects: local source path, then remote destination path.
          const remoteDestinationPath = paths.isDirectory
            ? paths.remoteDirectoryPath
            : paths.remotePath;
          transferCommand = `dw files ${shellQuote(paths.workspaceRelativePath)} ${shellQuote(remoteDestinationPath)} --import --overwrite --createEmpty${asDirectoryFlag} ${authArgs} --output json`;
        } else if (mode === 'export') {
          // Export expects: remote source path, then local destination path.
          const remoteSourcePath = paths.contextRelativePath
            ? `/${paths.contextRelativePath}`
            : '/';
          const localDestinationPath = shellQuote(path.posix.dirname(paths.workspaceRelativePath));

          transferCommand = `dw files ${shellQuote(remoteSourcePath)} ${localDestinationPath} --export --overwrite --changed-only --verify${paths.isDirectory ? asDirectoryFlag : ' --asFile'} ${authArgs} --output json`;
        } else {
          transferCommand = `dw files deploy ${shellQuote(paths.workspaceRelativePath)} ${shellQuote(paths.remoteDirectoryPath)} --fail-on-remote-change ${authArgs} --output json`;
        }

        const action = mode === 'import' ? 'Uploaded' : mode === 'export' ? 'Downloaded' : 'Deployed';
        const successMessage = `DW Files: ${action} ${paths.contextRelativePath || paths.workspaceRelativePath} successfully.`;
        const environmentCommand = !paths.profile.host && paths.profile.env
          ? `dw env ${shellQuote(paths.profile.env)} --output json ${buildCliV2ResponseHandler(`Using Dynamicweb environment "${paths.profile.env}".`)} && `
          : '';
        return `${environmentCommand}${transferCommand} ${buildCliV2ResponseHandler(successMessage, mode === 'deploy')}`;
      })
    ];

    terminal.sendText(commands.join(' && '), true);
  });
}

function getSelectedUris(resource, selectedResources) {
  const uris = Array.isArray(selectedResources) && selectedResources.length > 0
    ? selectedResources
    : (resource ? [resource] : []);

  if (uris.length > 0) {
    return uris;
  }

  const activeUri = vscode.window.activeTextEditor && vscode.window.activeTextEditor.document.uri;
  return activeUri ? [activeUri] : [];
}

function formatUriDisplayPath(uri, workspaceFolder) {
  if (!uri || uri.scheme !== 'file') {
    return '(non-file resource)';
  }

  const relative = path.relative(workspaceFolder.uri.fsPath, uri.fsPath);
  return normalizeRelPath(relative || path.basename(uri.fsPath));
}

function processSelectedFiles(resource, selectedResources, runAction, options = {}) {
  const selectedUris = getSelectedUris(resource, selectedResources);
  if (selectedUris.length === 0) {
    vscode.window.showErrorMessage('Select one or more files or folders in Explorer first.');
    return;
  }

  let successCount = 0;
  const successfulPaths = [];
  const failures = [];

  selectedUris.forEach((uri) => {
    const paths = resolveUploadPaths(uri);
    if (paths.error) {
      const workspaceFolder = uri && uri.scheme === 'file' && vscode.workspace.getWorkspaceFolder(uri);
      const fileLabel = workspaceFolder
        ? formatUriDisplayPath(uri, workspaceFolder)
        : (uri && uri.scheme === 'file' ? path.basename(uri.fsPath) : '(selection)');
      failures.push(`${fileLabel}: ${paths.error}`);
      return;
    }

    if (options.directoriesOnly && !paths.isDirectory) {
      failures.push(`${formatUriDisplayPath(uri, vscode.workspace.getWorkspaceFolder(uri))}: Select a folder to deploy.`);
      return;
    }

    successfulPaths.push(paths);
    successCount += 1;
  });

  if (successCount === 0) {
    vscode.window.showErrorMessage(`DW Files: nothing processed. ${failures[0] || 'No valid files selected.'}`);
    return;
  }

  if (failures.length > 0) {
    vscode.window.showWarningMessage(`DW Files: processed ${successCount} file(s), skipped ${failures.length}. First issue: ${failures[0]}`);
  }

  runAction(successfulPaths);
}

function activate(context) {
  updateUploadMenuVisibility();

  const disposable = vscode.commands.registerCommand('dw.uploadSelectedFile', async (resource, selectedResources) => {
    processSelectedFiles(resource, selectedResources, runUpload);
  });

  const downloadDisposable = vscode.commands.registerCommand('dw.downloadSelectedFile', async (resource, selectedResources) => {
    processSelectedFiles(resource, selectedResources, runDownload);
  });

  const uploadFolderDisposable = vscode.commands.registerCommand('dw.uploadSelectedFolder', async (resource, selectedResources) => {
    processSelectedFiles(resource, selectedResources, runUpload);
  });

  const downloadFolderDisposable = vscode.commands.registerCommand('dw.downloadSelectedFolder', async (resource, selectedResources) => {
    processSelectedFiles(resource, selectedResources, runDownload);
  });

  const deployFolderDisposable = vscode.commands.registerCommand('dw.deploySelectedFolder', async (resource, selectedResources) => {
    processSelectedFiles(resource, selectedResources, runDeploy, { directoriesOnly: true });
  });

  const uploadWithProfileDisposable = vscode.commands.registerCommand('dw.uploadSelectedFileWithProfile', async (resource, selectedResources) => {
    const [uri] = getSelectedUris(resource, selectedResources);
    const workspaceFolder = uri && vscode.workspace.getWorkspaceFolder(uri);

    if (!workspaceFolder) {
      vscode.window.showErrorMessage('The selected path is not inside an open workspace folder.');
      return;
    }

    const settings = readSettings(workspaceFolder.uri.fsPath);
    const currentProfile = getActiveProfile(settings);
    const picks = settings.profiles.map((profile) => ({
      label: profile.name,
      description: profile.env,
      detail: `context: ${settings.context}`,
      profileName: profile.name
    }));

    const selected = await vscode.window.showQuickPick(picks, {
      title: `DW Files: Switch profile (current: ${currentProfile.name})`,
      placeHolder: 'Select the active profile'
    });

    if (!selected) {
      return;
    }

    if (selected.profileName === currentProfile.name) {
      vscode.window.showInformationMessage(`DW Files: Active profile is already "${currentProfile.name}".`);
      return;
    }

    writeActiveProfile(workspaceFolder.uri.fsPath, selected.profileName);
    vscode.window.showInformationMessage(`DW Files: Active profile switched to "${selected.profileName}".`);
  });

  context.subscriptions.push(disposable);
  context.subscriptions.push(downloadDisposable);
  context.subscriptions.push(uploadFolderDisposable);
  context.subscriptions.push(downloadFolderDisposable);
  context.subscriptions.push(deployFolderDisposable);
  context.subscriptions.push(uploadWithProfileDisposable);

  const settingsWatcher = vscode.workspace.createFileSystemWatcher('**/.vscode/dw-files.json');
  const onCreateSettingsDisposable = settingsWatcher.onDidCreate(updateUploadMenuVisibility);
  const onChangeSettingsDisposable = settingsWatcher.onDidChange(updateUploadMenuVisibility);
  const onDeleteSettingsDisposable = settingsWatcher.onDidDelete(updateUploadMenuVisibility);
  const onWorkspaceFoldersDisposable = vscode.workspace.onDidChangeWorkspaceFolders(updateUploadMenuVisibility);

  context.subscriptions.push(settingsWatcher);
  context.subscriptions.push(onCreateSettingsDisposable);
  context.subscriptions.push(onChangeSettingsDisposable);
  context.subscriptions.push(onDeleteSettingsDisposable);
  context.subscriptions.push(onWorkspaceFoldersDisposable);

  const onCloseTerminalDisposable = vscode.window.onDidCloseTerminal((terminal) => {
    if (terminal === uploadTerminal) {
      uploadTerminal = undefined;
    }
  });

  context.subscriptions.push(onCloseTerminalDisposable);

  const onSaveDisposable = vscode.workspace.onDidSaveTextDocument((document) => {
    const paths = resolveUploadPaths(document.uri);
    if (paths.error) {
      return;
    }

    if (!paths.profile.uploadOnSave) {
      return;
    }

    runUpload(paths);
  });

  context.subscriptions.push(onSaveDisposable);
}

function deactivate() {}

module.exports = {
  activate,
  deactivate
};
