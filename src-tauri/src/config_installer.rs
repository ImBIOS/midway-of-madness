use serde::Serialize;
use std::fs;
use std::path::{Component, Path, PathBuf};

pub const GSI_CONFIG_FILENAME: &str = "gamestate_integration_midway_oracle.cfg";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallGsiResult {
    pub installed_path: String,
    pub dota_dir: String,
}

pub fn render_gsi_config(port: u16) -> String {
    format!(
        "\"Midway Oracle Live GSI\"\n{{\n    \"uri\"           \"http://127.0.0.1:{port}/gsi\"\n    \"timeout\"       \"5.0\"\n    \"buffer\"        \"0.1\"\n    \"throttle\"      \"0.2\"\n    \"heartbeat\"     \"15.0\"\n    \"data\"\n    {{\n        \"provider\"  \"1\"\n        \"map\"       \"1\"\n        \"player\"    \"1\"\n        \"hero\"      \"1\"\n        \"items\"     \"1\"\n    }}\n}}\n"
    )
}

fn is_safe_library_path(raw: &str) -> bool {
    if raw.is_empty() {
        return false;
    }
    let path = Path::new(raw);
    let looks_windows_abs = raw.len() >= 3
        && raw.as_bytes()[0].is_ascii_alphabetic()
        && raw.as_bytes()[1] == b':'
        && (raw.as_bytes()[2] == b'\\' || raw.as_bytes()[2] == b'/');
    if !path.is_absolute() && !looks_windows_abs {
        return false;
    }
    !path.components().any(|c| matches!(c, Component::ParentDir))
        && !raw.contains("..\\")
        && !raw.contains("../")
}

fn parse_library_folders_vdf(vdf_content: &str) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for line in vdf_content.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with("\"path\"") {
            continue;
        }
        let parts: Vec<&str> = trimmed.split('"').collect();
        if parts.len() >= 4 {
            let raw_path = parts[3].replace("\\\\", "\\");
            if is_safe_library_path(&raw_path) {
                out.push(PathBuf::from(raw_path));
            }
        }
    }
    out
}

fn candidate_steam_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    if let Some(home) = dirs::home_dir() {
        roots.push(home.join(".local/share/Steam"));
        roots.push(home.join(".steam/steam"));
        roots.push(home.join(".steam/root"));
        roots.push(home.join(".var/app/com.valvesoftware.Steam/.local/share/Steam"));
        roots.push(home.join(".var/app/com.valvesoftware.Steam/.steam/steam"));
        roots.push(home.join("snap/steam/common/.local/share/Steam"));
        roots.push(home.join("Library/Application Support/Steam"));
    }
    #[cfg(target_os = "windows")]
    {
        roots.push(PathBuf::from(r"C:\Program Files (x86)\Steam"));
        roots.push(PathBuf::from(r"C:\Program Files\Steam"));
        roots.push(PathBuf::from(r"D:\SteamLibrary"));
        roots.push(PathBuf::from(r"E:\SteamLibrary"));
    }
    roots
}

pub fn find_dota2_dir() -> Option<PathBuf> {
    let mut libraries = Vec::new();
    for root in candidate_steam_roots() {
        if root.exists() {
            libraries.push(root.clone());
            let vdf = root.join("steamapps").join("libraryfolders.vdf");
            if let Ok(content) = fs::read_to_string(&vdf) {
                libraries.extend(parse_library_folders_vdf(&content));
            }
        }
    }

    for lib in libraries {
        let dota = lib.join("steamapps").join("common").join("dota 2 beta");
        if dota.join("game").join("dota").exists() {
            return Some(dota);
        }
    }
    None
}

pub fn gsi_config_path_for(dota_dir: &Path) -> PathBuf {
    dota_dir
        .join("game")
        .join("dota")
        .join("cfg")
        .join("gamestate_integration")
        .join(GSI_CONFIG_FILENAME)
}

pub fn is_gsi_config_installed() -> (bool, Option<String>) {
    match find_dota2_dir() {
        Some(dir) => {
            let exists = gsi_config_path_for(&dir).exists();
            (exists, Some(dir.to_string_lossy().to_string()))
        }
        None => (false, None),
    }
}

fn ensure_not_symlink(path: &Path) -> Result<(), String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.file_type().is_symlink() => Err(format!(
            "Refusing to write through symlink at {}",
            path.display()
        )),
        _ => Ok(()),
    }
}

pub fn write_gsi_config_in_dota_dir(dota_dir: &Path, port: u16) -> Result<InstallGsiResult, String> {
    let target = gsi_config_path_for(dota_dir);
    if let Some(parent) = target.parent() {
        ensure_not_symlink(parent)?;
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating GSI folder: {e}"))?;
        ensure_not_symlink(parent)?;
    }
    ensure_not_symlink(&target)?;
    fs::write(&target, render_gsi_config(port))
        .map_err(|e| format!("Failed writing Valve GSI config: {e}"))?;
    Ok(InstallGsiResult {
        installed_path: target.to_string_lossy().to_string(),
        dota_dir: dota_dir.to_string_lossy().to_string(),
    })
}

pub fn install_gsi_config_file(port: u16) -> Result<InstallGsiResult, String> {
    let dota_dir = find_dota2_dir().ok_or_else(|| {
        "Could not locate Steam 'dota 2 beta' folder automatically. Use 'Download .cfg File' and place it in game/dota/cfg/gamestate_integration/.".to_string()
    })?;
    write_gsi_config_in_dota_dir(&dota_dir, port)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_valid_valve_gsi_cfg() {
        let cfg = render_gsi_config(41905);
        assert!(cfg.contains("http://127.0.0.1:41905/gsi"));
        assert!(cfg.contains("\"items\""));
        assert!(cfg.contains("\"hero\""));
    }

    #[test]
    fn parses_steam_library_folders_vdf_and_rejects_traversal() {
        let vdf = r#"
        "libraryfolders"
        {
            "0"
            {
                "path"      "C:\\Program Files (x86)\\Steam"
            }
            "1"
            {
                "path"      "D:\\Games\\SteamLibrary"
            }
            "2"
            {
                "path"      "../../etc"
            }
            "3"
            {
                "path"      "relative/path"
            }
        }
        "#;
        let paths = parse_library_folders_vdf(vdf);
        assert_eq!(paths.len(), 2);
        assert_eq!(paths[1], PathBuf::from(r"D:\Games\SteamLibrary"));
    }

    #[cfg(unix)]
    #[test]
    fn refuses_writing_through_symlink_target() {
        use std::os::unix::fs::symlink;
        let base = std::env::temp_dir().join(format!("midway-symlink-test-{}", std::process::id()));
        let gsi_dir = base.join("game/dota/cfg/gamestate_integration");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&gsi_dir).unwrap();
        let target = gsi_dir.join(GSI_CONFIG_FILENAME);
        let decoy = base.join("decoy.txt");
        fs::write(&decoy, "keep").unwrap();
        symlink(&decoy, &target).unwrap();

        let res = write_gsi_config_in_dota_dir(&base, 41905);
        assert!(res.is_err());
        assert_eq!(fs::read_to_string(&decoy).unwrap(), "keep");
        let _ = fs::remove_dir_all(&base);
    }
}
