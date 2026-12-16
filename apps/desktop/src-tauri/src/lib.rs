//! SHADER Desktop: окно Tauri вокруг интерфейса на React.
//! Здесь только то, чего нет в браузере: хранение токенов в системном хранилище секретов
//! (Windows Credential Manager, Keychain, Secret Service) и одна копия приложения.

use tauri::Manager;

const SERVICE: &str = "app.shader.desktop";
/// Интерфейс может читать и писать только эти записи — не произвольные секреты системы.
const KEYS: [&str; 2] = ["session", "device"];
const MAX_LEN: usize = 512;

fn entry(key: &str) -> Result<keyring::Entry, String> {
    if !KEYS.contains(&key) {
        return Err("unknown key".into());
    }
    keyring::Entry::new(SERVICE, key).map_err(|e| e.to_string())
}

#[tauri::command]
fn secret_get(key: String) -> Result<Option<String>, String> {
    match entry(&key)?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn secret_set(key: String, value: String) -> Result<(), String> {
    if value.is_empty() || value.len() > MAX_LEN || !value.bytes().all(|b| b.is_ascii_graphic()) {
        return Err("bad value".into());
    }
    entry(&key)?.set_password(&value).map_err(|e| e.to_string())
}

#[tauri::command]
fn secret_delete(key: String) -> Result<(), String> {
    match entry(&key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Повторный запуск не открывает второе окно, а поднимает уже открытое
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        // Внешние ссылки (https) открываются в системном браузере, а не внутри окна
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            secret_get,
            secret_set,
            secret_delete
        ])
        .run(tauri::generate_context!())
        .expect("SHADER не смог запуститься");
}
