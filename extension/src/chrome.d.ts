/**
 * Minimal typings for the few chrome.* extension APIs this extension uses,
 * so the project's `tsc --noEmit` passes without adding @types/chrome.
 */
declare namespace chrome {
  namespace runtime {
    interface MessageSender {
      tab?: { id?: number; url?: string };
      frameId?: number;
      url?: string;
    }
    function sendMessage<T = any>(message: unknown): Promise<T>;
    const onMessage: {
      addListener(
        callback: (message: any, sender: MessageSender, sendResponse: (response?: unknown) => void) => boolean | void
      ): void;
    };
    function openOptionsPage(): Promise<void>;
    function getManifest(): { version: string };
  }

  namespace storage {
    interface StorageArea {
      get(keys?: string | string[] | object | null): Promise<Record<string, any>>;
      set(items: object): Promise<void>;
    }
    const sync: StorageArea;
    const session: StorageArea;

    interface StorageChange {
      oldValue?: any;
      newValue?: any;
    }
    /** Fires in every extension context (content scripts included) when any storage area changes. */
    const onChanged: {
      addListener(callback: (changes: Record<string, StorageChange>, areaName: string) => void): void;
      removeListener(callback: (changes: Record<string, StorageChange>, areaName: string) => void): void;
    };
  }
}
