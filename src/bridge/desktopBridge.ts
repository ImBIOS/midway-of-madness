export interface DesktopCaptureResult {
  dataUrl: string;
  width: number;
  height: number;
  sourceTitle: string;
}

export interface DesktopHotkeyStatus {
  toggleOverlay: boolean;
  scanScreen: boolean;
  toggleClickThrough: boolean;
}

export interface DesktopGsiStatus {
  running: boolean;
  port: number;
  bindError: string | null;
  configInstalled: boolean;
  dotaDir: string | null;
  lastPayloadAt: number | null;
  hotkeys: DesktopHotkeyStatus;
  trayAvailable: boolean;
}

export interface DesktopInstallGsiResult {
  installedPath: string;
  dotaDir: string;
}

export function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function captureGameScreen(): Promise<DesktopCaptureResult> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<DesktopCaptureResult>('capture_dota_screen');
}

export async function installDesktopGsiConfig(): Promise<DesktopInstallGsiResult> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<DesktopInstallGsiResult>('install_gsi_config');
}

export async function getDesktopGsiStatus(): Promise<DesktopGsiStatus> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<DesktopGsiStatus>('get_gsi_status');
}

export async function setDesktopClickThrough(enabled: boolean): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('set_click_through', { enabled });
}

export async function setDesktopOverlayCompact(compact: boolean): Promise<void> {
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('set_overlay_compact', { compact });
}

export async function minimizeDesktopWindow(): Promise<void> {
  if (!isTauriDesktop()) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().minimize();
}

export async function closeDesktopWindow(): Promise<void> {
  if (!isTauriDesktop()) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  await getCurrentWindow().close();
}

export async function listenDesktopGsi(onPayload: (payload: unknown) => void): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen<unknown>('midway:gsi-payload', (ev) => onPayload(ev.payload));
}

export async function listenDesktopScanHotkey(onScan: () => void): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen('midway:trigger-ocr-scan', () => onScan());
}

export async function listenDesktopClickThrough(onChange: (enabled: boolean) => void): Promise<() => void> {
  if (!isTauriDesktop()) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen<boolean>('midway:click-through-changed', (ev) => onChange(Boolean(ev.payload)));
}
