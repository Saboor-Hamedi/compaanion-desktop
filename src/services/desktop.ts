export type DesktopPlatform = 'macos' | 'windows' | 'linux' | 'web';

export interface DesktopEnvironmentInfo {
  platform: DesktopPlatform;
  arch: string;
  modifierKey: '⌘' | 'Ctrl';
  tauriVersion: string | null;
  appVersion: string;
  isDesktop: boolean;
}

export interface PendingDesktopUpdate {
  version: string;
  currentVersion: string;
  notes: string;
  pubDate: string;
  filePath: string;
  fileName: string;
}

export interface DesktopUpdateCheckResult {
  status: 'up-to-date' | 'downloading' | 'ready' | 'error';
  currentVersion: string;
  latestVersion: string | null;
  notes: string | null;
  pending: PendingDesktopUpdate | null;
  error: string | null;
}

export const APP_VERSION = '1.0.0';

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window;
}

export function detectPlatformSync(): DesktopPlatform {
  if (typeof navigator === 'undefined') return 'web';
  const nav = navigator as Navigator & {
    userAgentData?: { platform?: string };
  };
  const raw = (nav.userAgentData?.platform || navigator.platform || navigator.userAgent || '').toLowerCase();
  if (raw.includes('mac') || raw.includes('darwin')) return 'macos';
  if (raw.includes('win')) return 'windows';
  if (raw.includes('linux') || raw.includes('x11')) return 'linux';
  return 'web';
}

export function getModifierKeyLabel(platform?: DesktopPlatform): '⌘' | 'Ctrl' {
  const target = platform ?? detectPlatformSync();
  return target === 'macos' ? '⌘' : 'Ctrl';
}

export function resolveApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) {
    return configured;
  }

  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    // Packaged Tauri 2.0 desktop webviews run on tauri://localhost (macOS/Linux)
    // or http(s)://tauri.localhost (Windows WebView2). Use 127.0.0.1 directly
    // to avoid IPv6 ::1 vs IPv4 localhost resolution stalls.
    if (protocol === 'tauri:' || hostname === 'tauri.localhost') {
      return 'http://127.0.0.1:3000';
    }
  }

  return '';
}

export async function getDesktopEnvironment(): Promise<DesktopEnvironmentInfo> {
  const fallbackPlatform = detectPlatformSync();
  const fallback: DesktopEnvironmentInfo = {
    platform: fallbackPlatform,
    arch: 'browser',
    modifierKey: getModifierKeyLabel(fallbackPlatform),
    tauriVersion: null,
    appVersion: APP_VERSION,
    isDesktop: false,
  };

  if (!isTauriRuntime()) {
    return fallback;
  }

  try {
    const [{ invoke }, osPlugin] = await Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/plugin-os'),
    ]);

    try {
      const env = await invoke<{
        platform: string;
        arch: string;
        modifierKey: string;
        tauriVersion: string;
        appVersion?: string;
        isDesktop: boolean;
      }>('get_desktop_environment');
      const normalized: DesktopPlatform =
        env.platform === 'macos' || env.platform === 'windows' || env.platform === 'linux'
          ? env.platform
          : fallbackPlatform;
      return {
        platform: normalized,
        arch: env.arch || 'unknown',
        modifierKey: normalized === 'macos' ? '⌘' : 'Ctrl',
        tauriVersion: env.tauriVersion || '2.0',
        appVersion: env.appVersion || APP_VERSION,
        isDesktop: true,
      };
    } catch {
      const osType = osPlugin.platform();
      const normalized: DesktopPlatform =
        osType === 'macos' || osType === 'windows' || osType === 'linux'
          ? osType
          : fallbackPlatform;
      return {
        platform: normalized,
        arch: osPlugin.arch() || 'unknown',
        modifierKey: normalized === 'macos' ? '⌘' : 'Ctrl',
        tauriVersion: '2.0',
        appVersion: APP_VERSION,
        isDesktop: true,
      };
    }
  } catch {
    return fallback;
  }
}

export async function getPendingDesktopUpdate(): Promise<PendingDesktopUpdate | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<PendingDesktopUpdate | null>('get_pending_update');
  } catch {
    return null;
  }
}

export async function checkForDesktopUpdates(): Promise<DesktopUpdateCheckResult> {
  if (!isTauriRuntime()) {
    return {
      status: 'up-to-date',
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      notes: null,
      pending: null,
      error: null,
    };
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return await invoke<DesktopUpdateCheckResult>('check_for_updates');
}

export async function installDownloadedDesktopUpdate(filePath: string): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const { invoke } = await import('@tauri-apps/api/core');
  return await invoke<boolean>('install_downloaded_update', { filePath });
}

export async function setDesktopWindowTitle(title: string): Promise<void> {
  if (typeof document !== 'undefined') {
    document.title = title;
  }
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setTitle(title);
  } catch {
    // Ignore when window API is unavailable
  }
}

export async function toggleMaximizeDesktopWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().toggleMaximize();
  } catch {
    // Ignore
  }
}

export async function minimizeDesktopWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().minimize();
  } catch {
    // Ignore
  }
}

export async function closeDesktopWindow(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().close();
  } catch {
    // Ignore
  }
}

export async function openExternalLink(url: string): Promise<boolean> {
  const trimmed = url.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }

  if (isTauriRuntime()) {
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener');
      await openUrl(parsed.toString());
      return true;
    } catch {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('open_external_url', { url: parsed.toString() });
        return true;
      } catch {
        return false;
      }
    }
  }

  if (typeof document !== 'undefined') {
    const anchor = document.createElement('a');
    anchor.href = parsed.toString();
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    return true;
  }

  return false;
}

export interface DesktopMenuHandlers {
  onNavigate: (route: string) => void;
  onOpenCommandPalette: () => void;
  onNewArticle: () => void;
  onToggleTheme: () => void;
  onCheckUpdates?: () => void;
  onUpdateReady?: (update: PendingDesktopUpdate) => void;
}

export async function subscribeDesktopMenuEvents(
  handlers: DesktopMenuHandlers
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }

  try {
    const { listen } = await import('@tauri-apps/api/event');
    const unlisteners = await Promise.all([
      listen<string>('companion://navigate', (event) => {
        if (typeof event.payload === 'string') {
          handlers.onNavigate(event.payload);
        }
      }),
      listen('companion://command-palette', () => {
        handlers.onOpenCommandPalette();
      }),
      listen('companion://new-article', () => {
        handlers.onNewArticle();
      }),
      listen('companion://toggle-theme', () => {
        handlers.onToggleTheme();
      }),
      listen('companion://check-updates', () => {
        handlers.onCheckUpdates?.();
      }),
      listen<PendingDesktopUpdate>('companion://update-ready', (event) => {
        if (event.payload && event.payload.filePath) {
          handlers.onUpdateReady?.(event.payload);
        }
      }),
    ]);

    return () => {
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  } catch {
    return () => {};
  }
}

export interface SaveFileDialogResult {
  saved: boolean;
  cancelled: boolean;
  path?: string;
}

/**
 * Opens a native OS "Save As" dialog so the user can choose their preferred
 * folder & filename, writes the file bytes, and reports whether it was saved
 * or cancelled. Works across Windows, macOS, Linux (Tauri) and modern browsers.
 */
export async function saveFileWithDialog(
  blob: Blob,
  suggestedFileName: string,
  mimeType = 'application/octet-stream'
): Promise<SaveFileDialogResult> {
  const safeName = suggestedFileName.trim() || 'companion-download';

  // 1. Prefer File System Access API (instant native dialog on Windows WebView2 & Chromium browsers)
  const win = typeof window !== 'undefined'
    ? (window as Window & {
        showSaveFilePicker?: (opts: {
          suggestedName?: string;
          types?: Array<{ description?: string; accept: Record<string, string[]> }>;
        }) => Promise<{
          name?: string;
          createWritable: () => Promise<{
            write: (data: Blob) => Promise<void>;
            close: () => Promise<void>;
          }>;
        }>;
      })
    : null;

  if (win?.showSaveFilePicker) {
    try {
      const extMatch = safeName.match(/(\.[a-zA-Z0-9]+)$/);
      const ext = extMatch ? extMatch[1].toLowerCase() : '';
      const cleanMime = mimeType.split(';')[0].trim() || 'application/octet-stream';
      const handle = await win.showSaveFilePicker({
        suggestedName: safeName,
        ...(ext ? { types: [{ description: 'Download File', accept: { [cleanMime]: [ext] } }] } : {}),
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { saved: true, cancelled: false, path: handle.name || safeName };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { saved: false, cancelled: true };
      }
      // Fall through to Tauri Rust command or anchor fallback if picker is restricted
    }
  }

  // 2. Native Tauri Rust Save As dialog (macOS osascript, Linux zenity/kdialog, Windows fallback)
  if (isTauriRuntime()) {
    const { invoke } = await import('@tauri-apps/api/core');
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
    const res = await invoke<{ saved: boolean; cancelled: boolean; path?: string | null }>(
      'save_file_with_dialog',
      { fileName: safeName, bytes }
    );
    return {
      saved: Boolean(res.saved),
      cancelled: Boolean(res.cancelled),
      path: res.path || undefined,
    };
  }

  // 3. Browser fallback for engines without showSaveFilePicker (Firefox / Safari web)
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
  return { saved: true, cancelled: false, path: safeName };
}
