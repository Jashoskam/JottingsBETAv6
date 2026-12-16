#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use keyring::Entry;
use rand::Rng;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const BRIDGE_ADDR: &str = "127.0.0.1:43118";

#[derive(Clone, Serialize, Deserialize)]
struct Permissions {
    read: bool,
    write: bool,
    execute: bool,
    network: bool,
    app_control: bool,
}

struct BridgeRuntime {
    token_hash: Option<String>,
    pending_code: Option<String>,
    allowed_origins: HashSet<String>,
    permissions: Permissions,
}

fn hash_token(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    hex::encode(hasher.finalize())
}

fn store_keychain_secret(secret: &str) {
    if let Ok(entry) = Entry::new("jottinglabs-local-bridge", &whoami::username()) {
        let _ = entry.set_password(secret);
    }
}

async fn run_loopback_listener(state: Arc<Mutex<BridgeRuntime>>) {
    let listener = match TcpListener::bind(BRIDGE_ADDR).await {
        Ok(l) => l,
        Err(e) => {
            eprintln!("[JottingLabs Tauri Bridge] Failed to bind {}: {}", BRIDGE_ADDR, e);
            return;
        }
    };

    loop {
        if let Ok((mut stream, _)) = listener.accept().await {
            let state_ref = Arc::clone(&state);
            tokio::spawn(async move {
                let mut buf = vec![0u8; 16384];
                let n = match stream.read(&mut buf).await {
                    Ok(n) if n > 0 => n,
                    _ => return,
                };
                let req_text = String::from_utf8_lossy(&buf[..n]);
                let first_line = req_text.lines().next().unwrap_or("");
                let mut parts = first_line.split_whitespace();
                let method = parts.next().unwrap_or("GET");
                let path = parts.next().unwrap_or("/");

                let origin = req_text
                    .lines()
                    .find(|l| l.to_ascii_lowercase().starts_with("origin:"))
                    .and_then(|l| l.split_once(':'))
                    .map(|(_, v)| v.trim().to_string());

                let (origin_ok, paired, perms) = {
                    let guard = state_ref.lock().unwrap();
                    let ok = match &origin {
                        Some(o) => guard.allowed_origins.contains(o),
                        None => true,
                    };
                    (ok, guard.token_hash.is_some(), guard.permissions.clone())
                };

                if !origin_ok {
                    let resp = "HTTP/1.1 403 Forbidden\r\nContent-Type: application/json\r\nContent-Length: 42\r\n\r\n{\"error\":\"Untrusted origin rejected.\"}";
                    let _ = stream.write_all(resp.as_bytes()).await;
                    return;
                }

                let cors_header = origin
                    .map(|o| format!("Access-Control-Allow-Origin: {}\r\nAccess-Control-Allow-Headers: Content-Type, Authorization\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\n", o))
                    .unwrap_or_default();

                if method == "OPTIONS" {
                    let resp = format!("HTTP/1.1 204 No Content\r\n{}\r\n", cors_header);
                    let _ = stream.write_all(resp.as_bytes()).await;
                    return;
                }

                if path == "/bridge/health" {
                    let body = serde_json::json!({
                        "ok": true,
                        "installed": true,
                        "running": true,
                        "paired": paired,
                        "os": std::env::consts::OS,
                        "runtime": "tauri-rust",
                        "permissions": perms
                    })
                    .to_string();
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\n{}Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                        cors_header,
                        body.len(),
                        body
                    );
                    let _ = stream.write_all(resp.as_bytes()).await;
                    return;
                }

                if path == "/bridge/pair/init" && method == "POST" {
                    let code: u32 = rand::thread_rng().gen_range(100000..999999);
                    let code_str = code.to_string();
                    {
                        let mut guard = state_ref.lock().unwrap();
                        guard.pending_code = Some(code_str.clone());
                    }
                    let body = serde_json::json!({ "ok": true, "pairingCode": code_str }).to_string();
                    let resp = format!(
                        "HTTP/1.1 200 OK\r\n{}Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{}",
                        cors_header,
                        body.len(),
                        body
                    );
                    let _ = stream.write_all(resp.as_bytes()).await;
                    return;
                }

                let resp = format!(
                    "HTTP/1.1 401 Unauthorized\r\n{}Content-Type: application/json\r\nContent-Length: 35\r\n\r\n{{\"error\":\"Authentication required\"}}",
                    cors_header
                );
                let _ = stream.write_all(resp.as_bytes()).await;
            });
        }
    }
}

#[tauri::command]
fn generate_pairing_code(state: tauri::State<'_, Arc<Mutex<BridgeRuntime>>>) -> String {
    let code: u32 = rand::thread_rng().gen_range(100000..999999);
    let code_str = code.to_string();
    let mut guard = state.lock().unwrap();
    guard.pending_code = Some(code_str.clone());
    code_str
}

fn main() {
    let mut allowed = HashSet::new();
    allowed.insert("http://localhost:3000".to_string());
    allowed.insert("http://127.0.0.1:3000".to_string());
    allowed.insert("https://jottinglabs.onrender.com".to_string());

    let runtime = Arc::new(Mutex::new(BridgeRuntime {
        token_hash: None,
        pending_code: None,
        allowed_origins: allowed,
        permissions: Permissions {
            read: true,
            write: true,
            execute: true,
            network: false,
            app_control: false,
        },
    }));

    let listener_state = Arc::clone(&runtime);
    tauri::Builder::default()
        .manage(runtime)
        .setup(move |_app| {
            tauri::async_runtime::spawn(async move {
                run_loopback_listener(listener_state).await;
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![generate_pairing_code])
        .run(tauri::generate_context!())
        .expect("error running JottingLabs Local Bridge Tauri runtime");
}
