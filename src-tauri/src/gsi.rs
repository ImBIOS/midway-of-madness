use std::io::Read;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};
use tiny_http::{Header, Method, Response, Server, StatusCode};

pub const DEFAULT_GSI_PORT: u16 = 41905;

#[derive(Clone)]
pub struct GsiServerState {
    pub port: u16,
    pub running: Arc<AtomicBool>,
    pub last_payload_at: Arc<AtomicU64>,
}

impl GsiServerState {
    pub fn new(port: u16) -> Self {
        Self {
            port,
            running: Arc::new(AtomicBool::new(false)),
            last_payload_at: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn last_payload_timestamp(&self) -> Option<u64> {
        let v = self.last_payload_at.load(Ordering::Relaxed);
        if v == 0 {
            None
        } else {
            Some(v)
        }
    }
}

pub fn start_gsi_listener<F>(state: GsiServerState, on_payload: F)
where
    F: Fn(serde_json::Value) + Send + Sync + 'static,
{
    let addr = format!("127.0.0.1:{}", state.port);
    let server = match Server::http(&addr) {
        Ok(s) => s,
        Err(err) => {
            eprintln!("Midway Oracle GSI server could not bind {addr}: {err}");
            return;
        }
    };

    state.running.store(true, Ordering::Relaxed);

    thread::spawn(move || {
        for mut request in server.incoming_requests() {
            let mut resp_status = StatusCode(200);
            let mut resp_body = "ok".to_string();

            if *request.method() == Method::Post {
                let mut body = String::new();
                if request.as_reader().take(262_144).read_to_string(&mut body).is_ok() {
                    if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&body) {
                        let now_ms = SystemTime::now()
                            .duration_since(UNIX_EPOCH)
                            .map(|d| d.as_millis() as u64)
                            .unwrap_or(0);
                        state.last_payload_at.store(now_ms, Ordering::Relaxed);
                        on_payload(parsed);
                    } else {
                        resp_status = StatusCode(400);
                        resp_body = "invalid json".to_string();
                    }
                }
            } else {
                resp_body = "Midway Oracle Valve GSI listener active".to_string();
            }

            let mut response = Response::from_string(resp_body).with_status_code(resp_status);
            if let Ok(hdr) = Header::from_bytes(&b"Content-Type"[..], &b"text/plain"[..]) {
                response.add_header(hdr);
            }
            let _ = request.respond(response);
        }
        state.running.store(false, Ordering::Relaxed);
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpStream;
    use std::sync::Mutex;
    use std::time::Duration;

    #[test]
    fn accepts_valve_gsi_http_post_and_invokes_callback() {
        let port = 41991;
        let state = GsiServerState::new(port);
        let received = Arc::new(Mutex::new(Vec::<serde_json::Value>::new()));
        let recv_clone = Arc::clone(&received);

        start_gsi_listener(state.clone(), move |val| {
            recv_clone.lock().unwrap().push(val);
        });

        thread::sleep(Duration::from_millis(80));
        assert!(state.running.load(Ordering::Relaxed));

        let payload = r#"{"player":{"gold":3200},"hero":{"name":"npc_dota_hero_oracle"}}"#;
        let req = format!(
            "POST /gsi HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
            payload.len()
        );
        let mut stream = TcpStream::connect(format!("127.0.0.1:{port}")).unwrap();
        stream.write_all(req.as_bytes()).unwrap();
        let mut response = String::new();
        let _ = stream.read_to_string(&mut response);
        assert!(response.contains("200"));

        thread::sleep(Duration::from_millis(80));
        let items = received.lock().unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["player"]["gold"], 3200);
        assert!(state.last_payload_timestamp().is_some());
    }
}
