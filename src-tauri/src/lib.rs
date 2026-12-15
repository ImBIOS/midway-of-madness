mod capture;
mod config_installer;
mod gsi;

use capture::CaptureResult;
use config_installer::{install_gsi_config_file, is_gsi_config_installed, InstallGsiResult};
use gsi::{start_gsi_listener, GsiServerState, DEFAULT_GSI_PORT};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tauri::{Emitter, LogicalSize, Manager, Size, State};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

struct OverlayRuntimeState {
    gsi: GsiServerState,
    click_through: Arc<AtomicBool>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GsiStatusDto {
    running: bool,
    port: u16,
    config_installed: bool,
    dota_dir: Option<String>,
    last_payload_at: Option<u64>,
}

#[tauri::command]
fn capture_dota_screen() -> Result<CaptureResult, String> {
    capture::capture_dota_or_primary_screen()
}

#[tauri::command]
fn install_gsi_config(port: Option<u16>) -> Result<InstallGsiResult, String> {
    install_gsi_config_file(port.unwrap_or(DEFAULT_GSI_PORT))
}

#[tauri::command]
fn get_gsi_status(state: State<'_, OverlayRuntimeState>) -> GsiStatusDto {
    let (config_installed, dota_dir) = is_gsi_config_installed();
    GsiStatusDto {
        running: state.gsi.running.load(Ordering::Relaxed),
        port: state.gsi.port,
        config_installed,
        dota_dir,
        last_payload_at: state.gsi.last_payload_timestamp(),
    }
}

#[tauri::command]
fn set_click_through(
    app: tauri::AppHandle,
    state: State<'_, OverlayRuntimeState>,
    enabled: bool,
) -> Result<(), String> {
    state.click_through.store(enabled, Ordering::Relaxed);
    if let Some(win) = app.get_webview_window("main") {
        win.set_ignore_cursor_events(enabled)
            .map_err(|e| format!("Failed toggling click-through: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
fn set_overlay_compact(app: tauri::AppHandle, compact: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let size = if compact {
            LogicalSize::new(416.0, 790.0)
        } else {
            LogicalSize::new(1180.0, 820.0)
        };
        win.set_size(Size::Logical(size))
            .map_err(|e| format!("Failed resizing overlay: {e}"))?;
        let _ = win.set_always_on_top(compact);
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let gsi_state = GsiServerState::new(DEFAULT_GSI_PORT);
    let click_through = Arc::new(AtomicBool::new(false));
    let runtime_state = OverlayRuntimeState {
        gsi: gsi_state.clone(),
        click_through: Arc::clone(&click_through),
    };

    tauri::Builder::default()
        .manage(runtime_state)
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler({
                    let click_through_ref = Arc::clone(&click_through);
                    move |app, shortcut, event| {
                        if event.state() != ShortcutState::Pressed {
                            return;
                        }
                        if shortcut.key == Code::F8 {
                            if let Some(win) = app.get_webview_window("main") {
                                if win.is_visible().unwrap_or(true) {
                                    let _ = win.hide();
                                } else {
                                    let _ = win.show();
                                    let _ = win.set_focus();
                                }
                            }
                        } else if shortcut.key == Code::F9 {
                            let _ = app.emit("midway:trigger-ocr-scan", ());
                        } else if shortcut.key == Code::F10 {
                            let next = !click_through_ref.load(Ordering::Relaxed);
                            click_through_ref.store(next, Ordering::Relaxed);
                            if let Some(win) = app.get_webview_window("main") {
                                let _ = win.set_ignore_cursor_events(next);
                            }
                            let _ = app.emit("midway:click-through-changed", next);
                        }
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let app_handle = app.handle().clone();
            start_gsi_listener(gsi_state.clone(), move |payload| {
                let _ = app_handle.emit("midway:gsi-payload", payload);
            });

            for code in [Code::F8, Code::F9, Code::F10] {
                let _ = app.global_shortcut().register(Shortcut::new(None, code));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            capture_dota_screen,
            install_gsi_config,
            get_gsi_status,
            set_click_through,
            set_overlay_compact
        ])
        .run(tauri::generate_context!())
        .expect("error running Midway Oracle desktop overlay");
}
