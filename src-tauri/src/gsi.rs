use std::io::Read;
use std::sync::atomic::{AtomicBool, AtomicU16, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};
use tiny_http::{Header, Method, Response, Server, StatusCode};

pub const DEFAULT_GSI_PORT: u16 = 41905;
const MAX_BODY_BYTES: u64 = 262_144;
const MAX_CONCURRENT_REQUESTS: usize = 8;

#[derive(Clone)]
pub struct GsiServerState {
    pub port: Arc<AtomicU16>,
    pub running: Arc<AtomicBool>,
    pub last_payload_at: Arc<AtomicU64>,
    pub bind_error: Arc<Mutex<Option<String>>>,
}

impl GsiServerState {
    pub fn new(port: u16) -> Self {
        Self {
            port: Arc::new(AtomicU16::new(port)),
            running: Arc::new(AtomicBool::new(false)),
            last_payload_at: Arc::new(AtomicU64::new(0)),
            bind_error: Arc::new(Mutex::new(None)),
        }
    }

    pub fn current_port(&self) -> u16 {
        self.port.load(Ordering::Relaxed)
    }

    pub fn last_payload_timestamp(&self) -> Option<u64> {
        let v = self.last_payload_at.load(Ordering::Relaxed);
        if v == 0 {
            None
        } else {
            Some(v)
        }
    }

    pub fn last_bind_error(&self) -> Option<String> {
        self.bind_error.lock().ok().and_then(|g| g.clone())
    }
}

fn has_browser_origin_headers(request: &tiny_http::Request) -> bool {
    request.headers().iter().any(|h| {
        h.field.equiv("Origin") || h.field.equiv("Sec-Fetch-Site")
    })
}

pub fn start_gsi_listener<F>(state: GsiServerState, on_payload: F)
where
    F: Fn(serde_json::Value) + Send + Sync + 'static,
{
    let requested_port = state.current_port();
    let addr = format!("127.0.0.1:{requested_port}");
    let server = match Server::http(&addr) {
        Ok(s) => s,
        Err(err) => {
            let msg = format!("Could not bind localhost GSI port {requested_port}: {err}");
            eprintln!("Midway Oracle GSI server error: {msg}");
            if let Ok(mut guard) = state.bind_error.lock() {
                *guard = Some(msg);
            }
            return;
        }
    };

    if let Some(bound_addr) = server.server_addr().to_ip() {
        state.port.store(bound_addr.port(), Ordering::Relaxed);
    }
    if let Ok(mut guard) = state.bind_error.lock() {
        *guard = None;
    }
    state.running.store(true, Ordering::Relaxed);

    let callback = Arc::new(on_payload);
    let in_flight = Arc::new(AtomicUsize::new(0));

    thread::spawn(move || {
        for request in server.incoming_requests() {
            if in_flight.load(Ordering::Relaxed) >= MAX_CONCURRENT_REQUESTS {
                let resp = Response::from_string("busy").with_status_code(StatusCode(503));
                let _ = request.respond(resp);
                continue;
            }

            let state_ref = state.clone();
            let cb_ref = Arc::clone(&callback);
            let in_flight_ref = Arc::clone(&in_flight);
            in_flight_ref.fetch_add(1, Ordering::Relaxed);

            thread::spawn(move || {
                struct SlotGuard(Arc<AtomicUsize>);
                impl Drop for SlotGuard {
                    fn drop(&mut self) {
                        self.0.fetch_sub(1, Ordering::Relaxed);
                    }
                }
                let _slot = SlotGuard(in_flight_ref);

                let mut req = request;
                let mut resp_status = StatusCode(200);
                let mut resp_body = "ok".to_string();

                if has_browser_origin_headers(&req) {
                    resp_status = StatusCode(403);
                    resp_body = "browser cross-origin requests rejected".to_string();
                } else if *req.method() == Method::Post {
                    let path = req.url().split('?').next().unwrap_or("");
                    if path != "/gsi" {
                        resp_status = StatusCode(404);
                        resp_body = "not found".to_string();
                    } else {
                        let mut body = String::new();
                        match req.as_reader().take(MAX_BODY_BYTES).read_to_string(&mut body) {
                            Ok(_) => match serde_json::from_str::<serde_json::Value>(&body) {
                                Ok(parsed) => {
                                    let now_ms = SystemTime::now()
                                        .duration_since(UNIX_EPOCH)
                                        .map(|d| d.as_millis() as u64)
                                        .unwrap_or(0);
                                    state_ref.last_payload_at.store(now_ms, Ordering::Relaxed);
                                    cb_ref(parsed);
                                }
                                Err(_) => {
                                    resp_status = StatusCode(400);
                                    resp_body = "invalid json".to_string();
                                }
                            },
                            Err(_) => {
                                resp_status = StatusCode(400);
                                resp_body = "unreadable body".to_string();
                            }
                        }
                    }
                } else {
                    resp_body = "Midway Oracle Valve GSI listener active".to_string();
                }

                let mut response = Response::from_string(resp_body).with_status_code(resp_status);
                if let Ok(hdr) = Header::from_bytes(&b"Content-Type"[..], &b"text/plain"[..]) {
                    response.add_header(hdr);
                }
                let _ = req.respond(response);
            });
        }
        state.running.store(false, Ordering::Relaxed);
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpStream;
    use std::time::Duration;

    fn send_raw(port: u16, req: &str) -> String {
        let mut stream = TcpStream::connect(format!("127.0.0.1:{port}")).unwrap();
        stream.set_read_timeout(Some(Duration::from_secs(2))).unwrap();
        stream.write_all(req.as_bytes()).unwrap();
        let mut response = String::new();
        let _ = stream.read_to_string(&mut response);
        response
    }

    #[test]
    fn accepts_valve_gsi_post_and_rejects_browser_csrf_and_wrong_path() {
        let state = GsiServerState::new(0);
        let received = Arc::new(Mutex::new(Vec::<serde_json::Value>::new()));
        let recv_clone = Arc::clone(&received);

        start_gsi_listener(state.clone(), move |val| {
            recv_clone.lock().unwrap().push(val);
        });

        thread::sleep(Duration::from_millis(80));
        assert!(state.running.load(Ordering::Relaxed));
        let port = state.current_port();
        assert!(port > 0);

        let payload = r#"{"provider":{"appid":570},"player":{"gold":3200},"hero":{"name":"npc_dota_hero_oracle"}}"#;
        let csrf_req = format!(
            "POST /gsi HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nOrigin: https://evil.example\r\nContent-Type: text/plain\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
            payload.len()
        );
        let csrf_resp = send_raw(port, &csrf_req);
        assert!(csrf_resp.contains("403"), "expected 403 for Origin header, got: {csrf_resp}");

        let wrong_path_req = format!(
            "POST /other HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
            payload.len()
        );
        let wrong_resp = send_raw(port, &wrong_path_req);
        assert!(wrong_resp.contains("404"), "expected 404 for wrong path, got: {wrong_resp}");

        let ok_req = format!(
            "POST /gsi HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{payload}",
            payload.len()
        );
        let ok_resp = send_raw(port, &ok_req);
        assert!(ok_resp.contains("200"), "expected 200 for Valve GSI POST, got: {ok_resp}");

        thread::sleep(Duration::from_millis(80));
        let items = received.lock().unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0]["player"]["gold"], 3200);
        assert!(state.last_payload_timestamp().is_some());
    }
}
