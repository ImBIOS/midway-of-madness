mod capture;
mod config_installer;
mod gsi;

use capture::CaptureResult;
use config_installer::{install_gsi_config_file, is_gsi_config_installed, InstallGsiResult};
use gsi::{start_gsi_listener, GsiServerState, DEFAULT_GSI_PORT};
use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, LogicalSize, Manager, Size, State};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct HotkeyStatusDto {
    toggle_overlay: bool,
    scan_screen: bool,
    toggle_click_through: bool,
}

struct OverlayRuntimeState {
    gsi: GsiServerState,
    click_through: Arc<AtomicBool>,
    hotkeys: Arc<std::sync::Mutex<HotkeyStatusDto>>,
    tray_ready: Arc<AtomicBool>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GsiStatusDto {
    running: bool,
    port: u16,
    bind_error: Option<String>,
    config_installed: bool,
    dota_dir: Option<String>,
    last_payload_at: Option<u64>,
    hotkeys: HotkeyStatusDto,
    tray_available: bool,
}

struct HideGuard {
    window: Option<tauri::WebviewWindow>,
}

impl Drop for HideGuard {
    fn drop(&mut self) {
        if let Some(win) = &self.window {
            let _ = win.show();
        }
    }
}

#[tauri::command]
async fn capture_dota_screen(app: tauri::AppHandle) -> Result<CaptureResult, String> {
    #[cfg(not(target_os = "linux"))]
    {
        if let Ok(Some(direct)) = tauri::async_runtime::spawn_blocking(capture::try_capture_dota_window).await {
            return Ok(direct);
        }
    }

    let hidden_win = app.get_webview_window("main").and_then(|w| {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
            Some(w)
        } else {
            None
        }
    });
    let _restore_guard = HideGuard { window: hidden_win };

    let did_hide = _restore_guard.window.is_some();

    #[cfg(not(target_os = "linux"))]
    let res = tauri::async_runtime::spawn_blocking(move || {
        if did_hide {
            std::thread::sleep(Duration::from_millis(120));
        }
        capture::capture_primary_monitor()
    })
    .await
    .map_err(|e| format!("Capture worker failed: {e}"))?;

    #[cfg(target_os = "linux")]
    let res = tauri::async_runtime::spawn_blocking(move || {
        if did_hide {
            std::thread::sleep(Duration::from_millis(120));
        }
        capture::capture_linux_display()
    })
    .await
    .map_err(|e| format!("Capture worker failed: {e}"))?;

    res
}

#[tauri::command]
fn install_gsi_config(state: State<'_, OverlayRuntimeState>) -> Result<InstallGsiResult, String> {
    install_gsi_config_file(state.gsi.current_port())
}

#[tauri::command]
fn get_gsi_status(state: State<'_, OverlayRuntimeState>) -> GsiStatusDto {
    let (config_installed, dota_dir) = is_gsi_config_installed();
    let hotkeys = state
        .hotkeys
        .lock()
        .map(|g| g.clone())
        .unwrap_or(HotkeyStatusDto {
            toggle_overlay: false,
            scan_screen: false,
            toggle_click_through: false,
        });
    GsiStatusDto {
        running: state.gsi.running.load(Ordering::Relaxed),
        port: state.gsi.current_port(),
        bind_error: state.gsi.last_bind_error(),
        config_installed,
        dota_dir,
        last_payload_at: state.gsi.last_payload_timestamp(),
        hotkeys,
        tray_available: state.tray_ready.load(Ordering::Relaxed),
    }
}

#[tauri::command]
fn set_click_through(
    app: tauri::AppHandle,
    state: State<'_, OverlayRuntimeState>,
    enabled: bool,
) -> Result<(), String> {
    if enabled {
        let hotkey_ok = state
            .hotkeys
            .lock()
            .map(|g| g.toggle_click_through)
            .unwrap_or(false);
        let tray_ok = state.tray_ready.load(Ordering::Relaxed);
        if !hotkey_ok && !tray_ok {
            return Err(
                "Click-through lock disabled because neither Alt+F10 nor the system tray is active on this display session."
                    .to_string(),
            );
        }
    }

    if let Some(win) = app.get_webview_window("main") {
        win.set_ignore_cursor_events(enabled)
            .map_err(|e| format!("Failed toggling click-through: {e}"))?;
    }
    state.click_through.store(enabled, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
fn set_overlay_compact(app: tauri::AppHandle, compact: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        let (mut target_w, mut target_h) = if compact {
            (416.0_f64, 790.0_f64)
        } else {
            (1180.0_f64, 820.0_f64)
        };
        if let Ok(Some(mon)) = win.current_monitor() {
            let scale = mon.scale_factor().max(1.0);
            let mon_w = (mon.size().width as f64) / scale;
            let mon_h = (mon.size().height as f64) / scale;
            target_w = target_w.min((mon_w * 0.92).max(360.0));
            target_h = target_h.min((mon_h * 0.88).max(480.0));
        }
        let size = LogicalSize::new(target_w, target_h);
        win.set_size(Size::Logical(size))
            .map_err(|e| format!("Failed resizing overlay: {e}"))?;
        let _ = win.set_always_on_top(compact);
    }
    Ok(())
}

fn toggle_click_through_state(app: &tauri::AppHandle, click_through_ref: &Arc<AtomicBool>, force: Option<bool>) {
    let next = force.unwrap_or_else(|| !click_through_ref.load(Ordering::Relaxed));
    if let Some(win) = app.get_webview_window("main") {
        if win.set_ignore_cursor_events(next).is_ok() {
            click_through_ref.store(next, Ordering::Relaxed);
            let _ = app.emit("midway:click-through-changed", next);
        }
    }
}

fn toggle_window_visibility(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        if win.is_minimized().unwrap_or(false) {
            let _ = win.unminimize();
            let _ = win.show();
            return;
        }
        if win.is_visible().unwrap_or(true) {
            let _ = win.hide();
        } else {
            let _ = win.unminimize();
            let _ = win.show();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let gsi_state = GsiServerState::new(DEFAULT_GSI_PORT);
    let click_through = Arc::new(AtomicBool::new(false));
    let hotkeys = Arc::new(std::sync::Mutex::new(HotkeyStatusDto {
        toggle_overlay: false,
        scan_screen: false,
        toggle_click_through: false,
    }));
    let tray_ready = Arc::new(AtomicBool::new(false));

    let runtime_state = OverlayRuntimeState {
        gsi: gsi_state.clone(),
        click_through: Arc::clone(&click_through),
        hotkeys: Arc::clone(&hotkeys),
        tray_ready: Arc::clone(&tray_ready),
    };

    let click_for_shortcuts = Arc::clone(&click_through);
    let click_for_tray = Arc::clone(&click_through);
    let hotkeys_for_setup = Arc::clone(&hotkeys);
    let tray_for_setup = Arc::clone(&tray_ready);

    tauri::Builder::default()
        .manage(runtime_state)
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut.key == Code::F8 {
                        toggle_window_visibility(app);
                    } else if shortcut.key == Code::F9 {
                        let _ = app.emit("midway:trigger-ocr-scan", ());
                    } else if shortcut.key == Code::F10 {
                        toggle_click_through_state(app, &click_for_shortcuts, None);
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let app_handle = app.handle().clone();
            start_gsi_listener(gsi_state.clone(), move |payload| {
                let _ = app_handle.emit("midway:gsi-payload", payload);
            });

            let sc_toggle = Shortcut::new(Some(Modifiers::ALT), Code::F8);
            let sc_scan = Shortcut::new(Some(Modifiers::ALT), Code::F9);
            let sc_lock = Shortcut::new(Some(Modifiers::ALT), Code::F10);

            let ok_toggle = app.global_shortcut().register(sc_toggle).is_ok();
            let ok_scan = app.global_shortcut().register(sc_scan).is_ok();
            let ok_lock = app.global_shortcut().register(sc_lock).is_ok();

            if let Ok(mut guard) = hotkeys_for_setup.lock() {
                guard.toggle_overlay = ok_toggle;
                guard.scan_screen = ok_scan;
                guard.toggle_click_through = ok_lock;
            }

            if let (Ok(toggle_item), Ok(scan_item), Ok(unlock_item), Ok(quit_item)) = (
                MenuItem::with_id(app, "toggle", "Show / Hide Overlay (Alt+F8)", true, None::<&str>),
                MenuItem::with_id(app, "scan", "Scan Dota 2 Screen (Alt+F9)", true, None::<&str>),
                MenuItem::with_id(app, "unlock", "Unlock Mouse Click-Through (Alt+F10)", true, None::<&str>),
                MenuItem::with_id(app, "quit", "Quit Midway Oracle", true, None::<&str>),
            ) {
                if let Ok(menu) = Menu::with_items(app, &[&toggle_item, &scan_item, &unlock_item, &quit_item]) {
                    let mut builder = TrayIconBuilder::new()
                        .menu(&menu)
                        .tooltip("Midway Oracle Overlay");
                    if let Some(icon) = app.default_window_icon() {
                        builder = builder.icon(icon.clone());
                    }
                    let click_tray = Arc::clone(&click_for_tray);
                    let built = builder
                        .on_menu_event(move |app, ev| match ev.id.as_ref() {
                            "toggle" => toggle_window_visibility(app),
                            "scan" => {
                                let _ = app.emit("midway:trigger-ocr-scan", ());
                            }
                            "unlock" => toggle_click_through_state(app, &click_tray, Some(false)),
                            "quit" => app.exit(0),
                            _ => {}
                        })
                        .build(app);
                    if built.is_ok() {
                        tray_for_setup.store(true, Ordering::Relaxed);
                    }
                }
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
