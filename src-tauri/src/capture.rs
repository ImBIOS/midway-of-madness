use base64::engine::general_purpose::STANDARD;
use base64::Engine;
use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureResult {
    pub data_url: String,
    pub width: u32,
    pub height: u32,
    pub source_title: String,
}

#[cfg(not(target_os = "linux"))]
fn is_dota2_game_window(title: &str, app_name: &str) -> bool {
    let t = title.trim();
    let t_lower = t.to_lowercase();
    if t_lower.contains("midway oracle") {
        return false;
    }
    if t.eq_ignore_ascii_case("dota 2") {
        return true;
    }
    let app_lower = app_name.trim().to_lowercase();
    (app_lower == "dota2" || app_lower == "dota2.exe" || app_lower == "dota 2")
        && t_lower.contains("dota")
}

#[cfg(not(target_os = "linux"))]
pub fn try_capture_dota_window() -> Option<CaptureResult> {
    use image::codecs::png::PngEncoder;
    use image::ImageEncoder;
    use xcap::Window;

    let windows = Window::all().ok()?;
    for win in windows {
        let title = win.title().unwrap_or_default();
        let app_name = win.app_name().unwrap_or_default();
        if is_dota2_game_window(&title, &app_name) && !win.is_minimized().unwrap_or(true) {
            if let Ok(img) = win.capture_image() {
                let (w, h) = (img.width(), img.height());
                let mut png_bytes = Vec::new();
                if PngEncoder::new(&mut png_bytes)
                    .write_image(img.as_raw(), w, h, image::ExtendedColorType::Rgba8)
                    .is_ok()
                {
                    return Some(CaptureResult {
                        data_url: format!("data:image/png;base64,{}", STANDARD.encode(&png_bytes)),
                        width: w,
                        height: h,
                        source_title: title,
                    });
                }
            }
        }
    }
    None
}

#[cfg(not(target_os = "linux"))]
pub fn capture_primary_monitor() -> Result<CaptureResult, String> {
    use image::codecs::png::PngEncoder;
    use image::ImageEncoder;
    use xcap::Monitor;

    let monitors = Monitor::all().map_err(|e| format!("Could not enumerate displays: {e}"))?;
    let monitor = monitors
        .into_iter()
        .find(|m| m.is_primary().unwrap_or(false))
        .or_else(|| Monitor::all().ok().and_then(|mut v| v.pop()))
        .ok_or_else(|| "No active monitor found".to_string())?;

    let img = monitor
        .capture_image()
        .map_err(|e| format!("Screen capture failed: {e}"))?;
    let (w, h) = (img.width(), img.height());
    let mut png_bytes = Vec::new();
    PngEncoder::new(&mut png_bytes)
        .write_image(img.as_raw(), w, h, image::ExtendedColorType::Rgba8)
        .map_err(|e| format!("PNG encode error: {e}"))?;

    Ok(CaptureResult {
        data_url: format!("data:image/png;base64,{}", STANDARD.encode(&png_bytes)),
        width: w,
        height: h,
        source_title: monitor.name().unwrap_or_else(|_| "Primary Display".to_string()),
    })
}

#[cfg(target_os = "linux")]
struct TempFileGuard(std::path::PathBuf);

#[cfg(target_os = "linux")]
impl Drop for TempFileGuard {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

#[cfg(target_os = "linux")]
pub fn capture_linux_display() -> Result<CaptureResult, String> {
    use std::fs;
    use std::os::unix::fs::PermissionsExt;
    use std::process::Command;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static SEQ: AtomicU64 = AtomicU64::new(1);

    let is_wayland = std::env::var_os("WAYLAND_DISPLAY").is_some();

    if is_wayland {
        if let Ok(output) = Command::new("grim").arg("-").output() {
            if output.status.success() && !output.stdout.is_empty() {
                let (width, height) = image::load_from_memory(&output.stdout)
                    .map(|i| (i.width(), i.height()))
                    .unwrap_or((1920, 1080));
                return Ok(CaptureResult {
                    data_url: format!("data:image/png;base64,{}", STANDARD.encode(&output.stdout)),
                    width,
                    height,
                    source_title: "Linux Display (grim)".to_string(),
                });
            }
        }
    }

    let base_dir = dirs::runtime_dir()
        .or_else(dirs::cache_dir)
        .unwrap_or_else(std::env::temp_dir)
        .join("midway-oracle-cap");
    fs::create_dir_all(&base_dir)
        .map_err(|e| format!("Could not create private capture directory: {e}"))?;
    let _ = fs::set_permissions(&base_dir, fs::Permissions::from_mode(0o700));

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let seq = SEQ.fetch_add(1, Ordering::Relaxed);
    let pid = std::process::id();
    let tmp_path = base_dir.join(format!("cap-{pid}-{seq}-{ts}.png"));
    let _guard = TempFileGuard(tmp_path.clone());
    let tmp_str = tmp_path.to_string_lossy().to_string();

    let attempts: Vec<(&str, Vec<String>)> = if is_wayland {
        vec![
            ("gnome-screenshot", vec!["-f".to_string(), tmp_str.clone()]),
            (
                "spectacle",
                vec!["-b".to_string(), "-n".to_string(), "-o".to_string(), tmp_str.clone()],
            ),
            ("scrot", vec!["-o".to_string(), tmp_str.clone()]),
            ("import", vec!["-window".to_string(), "root".to_string(), tmp_str.clone()]),
        ]
    } else {
        vec![
            ("scrot", vec!["-o".to_string(), tmp_str.clone()]),
            ("gnome-screenshot", vec!["-f".to_string(), tmp_str.clone()]),
            (
                "spectacle",
                vec!["-b".to_string(), "-n".to_string(), "-o".to_string(), tmp_str.clone()],
            ),
            ("import", vec!["-window".to_string(), "root".to_string(), tmp_str.clone()]),
        ]
    };

    let mut used_tool: Option<&str> = None;
    for (bin, args) in attempts {
        let _ = fs::remove_file(&tmp_path);
        if let Ok(status) = Command::new(bin).args(&args).status() {
            if status.success() {
                if let Ok(meta) = fs::metadata(&tmp_path) {
                    if meta.len() > 0 {
                        let _ = fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o600));
                        used_tool = Some(bin);
                        break;
                    }
                }
            }
        }
    }

    let png_bytes = fs::read(&tmp_path).map_err(|_| {
        "Screen capture unavailable on this Linux session. Install grim (Wayland) or scrot (X11), or press Ctrl+V to paste a screenshot.".to_string()
    })?;

    let (width, height) = image::load_from_memory(&png_bytes)
        .map(|i| (i.width(), i.height()))
        .unwrap_or((1920, 1080));

    Ok(CaptureResult {
        data_url: format!("data:image/png;base64,{}", STANDARD.encode(&png_bytes)),
        width,
        height,
        source_title: format!("Linux Display ({})", used_tool.unwrap_or("capture")),
    })
}
