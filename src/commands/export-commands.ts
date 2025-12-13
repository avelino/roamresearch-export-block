import { ExportFormat } from '../core/types';
import { getExporter } from '../exports';
import { showToast } from '../core/notifications';

type RoamAlphaAPI = {
  ui?: {
    commandPalette?: {
      addCommand: (config: { label: string; callback: () => void }) => void;
    };
    blockContextMenu?: {
      addCommand: (config: { label: string; callback: (e?: any) => void }) => void;
      removeCommand: (config: { label: string }) => void;
    };
    getFocusedBlock?: () => { blockUid?: string } | null;
  };
};

export interface ExtensionAPI {
  ui?: {
    commandPalette?: {
      addCommand: (config: { label: string; callback: () => void }) => void;
    };
    blockContextMenu?: {
      addCommand: (config: { label: string; callback: (e?: any) => void }) => void;
      removeCommand: (config: { label: string }) => void;
    };
  };
}

// Store registered context menu labels for cleanup
const registeredContextMenuLabels: string[] = [];
let storedExtensionAPI: ExtensionAPI | undefined;

/**
 * Register export commands with Roam Research
 */
export function registerExportCommands(extensionAPI?: ExtensionAPI): void {
  try {
    storedExtensionAPI = extensionAPI;
    const roamAPI = getRoamAPI();
    const context = {
      commandPalette: extensionAPI?.ui?.commandPalette ?? roamAPI?.ui?.commandPalette,
      blockContextMenu: extensionAPI?.ui?.blockContextMenu ?? roamAPI?.ui?.blockContextMenu
    };

    // Register commands for each format
    registerSimpleCommand('Slack', context);
    registerSimpleCommand('WhatsApp', context);
    registerSimpleCommand('GoogleDocs', context);
    registerSimpleCommand('RichText', context);
  } catch (error) {
    console.error('Error registering export commands:', error);
  }
}

export function unregisterExportCommands(): void {
  // Remove context menu commands (commandPalette commands auto-unload)
  const roamAPI = getRoamAPI();
  const blockContextMenu = storedExtensionAPI?.ui?.blockContextMenu ?? roamAPI?.ui?.blockContextMenu;

  if (blockContextMenu?.removeCommand) {
    for (const label of registeredContextMenuLabels) {
      try {
        blockContextMenu.removeCommand({ label });
      } catch (error) {
        console.error(`Failed to remove context menu command "${label}":`, error);
      }
    }
  }

  // Clear stored references
  registeredContextMenuLabels.length = 0;
  storedExtensionAPI = undefined;
}

/**
 * Simple command registration with minimal validation
 */
function registerSimpleCommand(format: ExportFormat, context: any): void {
  const displayName = format === 'GoogleDocs' ? 'Google Docs' : format;
  const menuLabel = `Export to ${displayName}`;
  const paletteLabel = `Export block to ${displayName}`;

  const callback = async (event?: any): Promise<void> => {
    try {
      const exporter = getExporter(format);
      const blockUid = getBlockUid(event);

      if (!blockUid) {
        // Try alternative methods to get current block
        const altBlockUid = getCurrentBlockAlternative();

        if (altBlockUid) {
          await exporter.exportBlock(altBlockUid);
          showToast(`Block exported to ${displayName} format!`, 'success');
          return;
        }

        showToast('Select a block before exporting.', 'error');
        return;
      }

      await exporter.exportBlock(blockUid);
      showToast(`Block exported to ${displayName} format!`, 'success');
    } catch (error) {
      console.error(`Error exporting to ${format}:`, error);
      showToast(`Error exporting to ${displayName} format`, 'error');
    }
  };

  // Register context menu command
  if (context.blockContextMenu?.addCommand) {
    try {
      context.blockContextMenu.addCommand({
        label: menuLabel,
        callback: callback
      });
      // Store label for cleanup on unload
      registeredContextMenuLabels.push(menuLabel);
    } catch (error) {
      console.error(`Failed to register context menu for ${format}:`, error);
    }
  }

  // Register command palette command
  if (context.commandPalette?.addCommand) {
    try {
      context.commandPalette.addCommand({
        label: paletteLabel,
        callback: () => callback() // No event for palette commands
      });
    } catch (error) {
      console.error(`Failed to register palette command for ${format}:`, error);
    }
  }
}

/**
 * Get block UID from event or focused block
 */
function getBlockUid(event?: any): string | undefined {
  // Try event first (from context menu) - Roam uses kebab-case properties
  if (event?.['block-uid'] || event?.['blockUid'] || event?.uid || event?.id) {
    return event['block-uid'] || event.blockUid || event.uid || event.id;
  }

  // Try focused block from Roam API
  const roamAPI = getRoamAPI();
  const focused = roamAPI?.ui?.getFocusedBlock?.();
  if (focused?.blockUid) {
    return focused.blockUid;
  }

  return undefined;
}

/**
 * Alternative methods to get current block when primary methods fail.
 *
 * NOTE: roamAlphaAPI.ui.getFocusedBlock() should work in most cases.
 * These DOM-based fallbacks exist for edge cases where the API might not
 * return the focused block (e.g., when focus is in a non-standard UI state).
 *
 * Method 1 (DOM traversal) handles the same case as getFocusedBlock but via DOM.
 * Method 2 handles multi-block selection (Roam team noted they may add an API for this).
 * Method 3 is similar to Method 1 but uses text selection instead of active element.
 *
 * TODO: Roam team mentioned they may add an API for getting current selection
 * when multiple blocks are selected - we can simplify Method 2 once that's available.
 */
function getCurrentBlockAlternative(): string | undefined {
  if (typeof document === 'undefined') {
    return undefined;
  }

  // Method 1: Check active element and traverse up to find block
  // This is a DOM-based fallback for getFocusedBlock()
  const activeElement = document.activeElement;
  if (activeElement) {
    let element: Element | null = activeElement;
    let attempts = 0;

    while (element && attempts < 10) {
      const uid = element.getAttribute('data-uid') || element.getAttribute('data-block-uid');
      if (uid) {
        return uid;
      }

      element = element.parentElement;
      attempts++;
    }
  }

  // Method 2: Look for highlighted/selected blocks (multi-block selection case)
  // Roam may add an API for this in the future
  const highlightedBlocks = document.querySelectorAll('[data-uid].block-highlight-blue, [data-uid].rm-block__focus, .rm-block--focused [data-uid]');
  if (highlightedBlocks.length > 0) {
    const uid = highlightedBlocks[0].getAttribute('data-uid');
    if (uid) {
      return uid;
    }
  }

  // Method 3: Try to find block that contains current selection
  // Similar to Method 1 but uses text selection context
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    const container = range.commonAncestorContainer;

    const blockElement = (container.nodeType === Node.TEXT_NODE ? container.parentElement : container as Element)
      ?.closest?.('[data-uid]');

    if (blockElement) {
      const uid = blockElement.getAttribute('data-uid');
      if (uid) {
        return uid;
      }
    }
  }

  return undefined;
}


function getRoamAPI(): RoamAlphaAPI | undefined {
  return (window as any).roamAlphaAPI;
}