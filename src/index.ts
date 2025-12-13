import { registerExportCommands, unregisterExportCommands, ExtensionAPI } from './commands/export-commands';

let initialized = false;

interface OnloadArgs {
  extensionAPI?: ExtensionAPI;
}

function onload(args: OnloadArgs = {}): void {
  if (initialized) {
    return;
  }

  try {
    registerExportCommands(args.extensionAPI);
    initialized = true;
  } catch (error) {
    console.error('Plugin initialization failed:', error);
  }
}

function onunload(): void {
  unregisterExportCommands();
  initialized = false;
}

const extension = {
  onload,
  onunload
};

export default extension;

// Remove auto-bootstrap - let Roam handle it via onload