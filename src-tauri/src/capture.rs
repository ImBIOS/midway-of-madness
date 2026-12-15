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
pub fn capture_dota_or_primary_screen() -> Result<CaptureResult, String> {
    use image::codecs::png::PngEncoder;
    use image::ImageEncoder;
    use xcap::{Monitor, Window};

    if let Ok(windows) = Window::all() {
        for win in windows {
            let title = win.title().unwrap_or_default();
            if title.to_lowercase().contains("dota 2") && !win.is_minimized().unwrap_or(true) {
                if let Ok(img) = win.capture_image() {
                    let (w, h) = (img.width(), img.height());
                    let mut png_bytes = Vec::new();
                    PngEncoder::new(&mut png_bytes)
                        .write_image(img.as_raw(), w, h, image::ExtendedColorType::Rgba8)
                        .map_err(|e| format!("PNG encode error: {e}"))?;
                    return Ok(CaptureResult {
                        data_url: format!("data:image/png;base64,{}", STANDARD.encode(&png_bytes)),
                        width: w,
                        height: h,
                        source_title: title,
                    });
                }
            }
        }
    }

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
pub fn capture_dota_or_primary_screen() -> Result<CaptureResult, String> {
    use std::fs;
    use std::process::Command;
    use std::time::{SystemTime, UNIX_EPOCH};

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let tmp_path = std::env::temp_dir().join(format!("midway-oracle-cap-{ts}.png"));
    let tmp_str = tmp_path.to_string_lossy().to_string();

    let is_wayland = std::env::var("WAYLAND_DISPLAY").is_ok();
    let mut attempts: Vec<(&str, Vec<String>)> = Vec::new();
    if is_wayland {
        attempts.push(("grim", vec![tmp_str.clone()]));
    }
    attempts.push(("scrot", vec!["-o".to_string(), tmp_str.clone()]));
    attempts.push(("gnome-screenshot", vec!["-f".to_string(), tmp_str.clone()]));
    attempts.push((
        "spectacle",
        vec!["-b".to_string(), "-n".to_string(), "-o".to_string(), tmp_str.clone()],
    ));
    attempts.push(("import", vec!["-window".to_string(), "root".to_string(), tmp_str.clone()]));

    let mut used_tool: Option<&str> = None;
    for (bin, args) in attempts {
        if let Ok(status) = Command::new(bin).args(&args).status() {
            if status.success() && tmp_path.exists() {
                used_tool = Some(bin);
                break;
            }
        }
    }

    let png_bytes = fs::read(&tmp_path).map_err(|_| {
        "Screen capture unavailable on this Linux session. Install grim (Wayland) or scrot (X11), or press Ctrl+V to paste a screenshot.".to_string()
    })?;
    let _ = fs::remove_file(&tmp_path);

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
