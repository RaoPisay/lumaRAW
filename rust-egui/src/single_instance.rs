#[cfg(target_os = "windows")]
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::mpsc::{self, Receiver};
use std::thread;
use std::time::Duration;
#[cfg(target_os = "windows")]
use std::time::{SystemTime, UNIX_EPOCH};

const IPC_MAGIC: &str = "LUMARAW_IPC_V1";
#[cfg(not(target_os = "windows"))]
const UNIX_IPC_PORT: u16 = 47_921;

#[cfg(target_os = "windows")]
mod win32 {
    use std::ffi::c_void;

    pub const ERROR_ALREADY_EXISTS: u32 = 183;
    pub const SW_RESTORE: i32 = 9;
    pub const ASFW_ANY: u32 = u32::MAX;

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateMutexW(
            lp_mutex_attributes: *mut c_void,
            b_initial_owner: i32,
            lp_name: *const u16,
        ) -> *mut c_void;
        fn GetLastError() -> u32;
        fn CloseHandle(h_object: *mut c_void) -> i32;
    }

    #[link(name = "user32")]
    extern "system" {
        fn FindWindowW(lp_class_name: *const u16, lp_window_name: *const u16) -> *mut c_void;
        fn IsIconic(h_wnd: *mut c_void) -> i32;
        fn ShowWindow(h_wnd: *mut c_void, n_cmd_show: i32) -> i32;
        fn SetForegroundWindow(h_wnd: *mut c_void) -> i32;
        fn AllowSetForegroundWindow(dw_process_id: u32) -> i32;
    }

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    pub struct MutexGuard {
        handle: *mut c_void,
    }

    unsafe impl Send for MutexGuard {}

    impl Drop for MutexGuard {
        fn drop(&mut self) {
            if !self.handle.is_null() {
                unsafe {
                    CloseHandle(self.handle);
                }
            }
        }
    }

    /// Acquires a per-user OS kernel mutex so duplicate instances are detected reliably
    /// regardless of firewall rules or port availability.
    pub fn try_acquire_mutex() -> Option<MutexGuard> {
        let name = to_wide("Local\\LumaRAW_SingleInstance_v1");
        unsafe {
            let handle = CreateMutexW(std::ptr::null_mut(), 0, name.as_ptr());
            if handle.is_null() {
                return None;
            }
            if GetLastError() == ERROR_ALREADY_EXISTS {
                CloseHandle(handle);
                return None;
            }
            Some(MutexGuard { handle })
        }
    }

    /// Invoked by the launching process (which holds Windows' foreground activation token)
    /// to bring the already-running LumaRAW window directly to the front.
    pub fn focus_existing_window() {
        let title = to_wide("LumaRAW");
        unsafe {
            AllowSetForegroundWindow(ASFW_ANY);
            let hwnd = FindWindowW(std::ptr::null(), title.as_ptr());
            if !hwnd.is_null() {
                if IsIconic(hwnd) != 0 {
                    ShowWindow(hwnd, SW_RESTORE);
                }
                SetForegroundWindow(hwnd);
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn ipc_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    base.join("LumaRAW").join("ipc")
}

#[cfg(target_os = "windows")]
fn port_file_path() -> PathBuf {
    ipc_dir().join("port.txt")
}

#[cfg(target_os = "windows")]
fn read_ipc_port() -> Option<u16> {
    fs::read_to_string(port_file_path())
        .ok()
        .and_then(|s| s.trim().parse::<u16>().ok())
}

#[cfg(target_os = "windows")]
fn cleanup_stale_inbox() {
    let dir = ipc_dir();
    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) == Some("req") {
                let _ = fs::remove_file(p);
            }
        }
    }
}

/// Zero-network file-based handoff backup if loopback TCP is blocked by local firewall policy.
#[cfg(target_os = "windows")]
fn drop_inbox_request(initial_path: Option<&PathBuf>) {
    let dir = ipc_dir();
    let _ = fs::create_dir_all(&dir);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    let tmp_path = dir.join(format!("open_{pid}_{nanos}.tmp"));
    let req_path = dir.join(format!("open_{pid}_{nanos}.req"));

    let payload = initial_path
        .map(|p| p.to_string_lossy().replace(['\r', '\n'], ""))
        .unwrap_or_default();

    if fs::write(&tmp_path, payload.as_bytes()).is_ok() {
        let _ = fs::rename(&tmp_path, &req_path);
    }
}

pub struct SingleInstanceGuard {
    #[cfg(target_os = "windows")]
    _mutex: win32::MutexGuard,
}

pub enum SingleInstanceStatus {
    /// We acquired the single-instance lock and should host the listener.
    Primary(SingleInstanceHost),
    /// An existing LumaRAW window accepted the path/focus request; this process must exit.
    ForwardedToExisting,
    /// Fallback for non-Windows environments if no instance responded.
    #[allow(dead_code)]
    Standalone,
}

pub struct SingleInstanceHost {
    listener: Option<TcpListener>,
    #[cfg(target_os = "windows")]
    mutex: win32::MutexGuard,
}

impl SingleInstanceHost {
    /// Acquires the single-instance lock or forwards `initial_path` to the active LumaRAW window.
    pub fn acquire_or_forward(initial_path: Option<&PathBuf>) -> SingleInstanceStatus {
        #[cfg(target_os = "windows")]
        {
            if let Some(mutex) = win32::try_acquire_mutex() {
                let dir = ipc_dir();
                let _ = fs::create_dir_all(&dir);
                cleanup_stale_inbox();

                let listener = TcpListener::bind(SocketAddr::new(
                    IpAddr::V4(Ipv4Addr::LOCALHOST),
                    0,
                ))
                .ok();
                if let Some(ref l) = listener {
                    if let Ok(local_addr) = l.local_addr() {
                        let _ = fs::write(port_file_path(), local_addr.port().to_string());
                    }
                }
                SingleInstanceStatus::Primary(Self { listener, mutex })
            } else {
                // Another LumaRAW instance holds the kernel mutex: forward and bring it to front.
                let mut sent = false;
                for _ in 0..8 {
                    if let Some(port) = read_ipc_port() {
                        let addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port);
                        if forward_to_primary(addr, initial_path) {
                            sent = true;
                            break;
                        }
                    }
                    thread::sleep(Duration::from_millis(60));
                }
                if !sent {
                    // Fallback: guaranteed delivery via local inbox drop-file (works even if TCP is firewalled)
                    drop_inbox_request(initial_path);
                }
                win32::focus_existing_window();
                SingleInstanceStatus::ForwardedToExisting
            }
        }

        #[cfg(not(target_os = "windows"))]
        {
            let addr = SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), UNIX_IPC_PORT);
            match TcpListener::bind(addr) {
                Ok(listener) => SingleInstanceStatus::Primary(Self {
                    listener: Some(listener),
                }),
                Err(_) => {
                    if forward_to_primary(addr, initial_path) {
                        SingleInstanceStatus::ForwardedToExisting
                    } else {
                        SingleInstanceStatus::Standalone
                    }
                }
            }
        }
    }

    /// Starts background listeners (instant loopback TCP + local inbox backup) and returns
    /// both the path receiver and the OS mutex guard that keeps single-instance active.
    pub fn start_listening(
        self,
        ctx: egui::Context,
    ) -> (Receiver<Option<PathBuf>>, SingleInstanceGuard) {
        let (tx, rx) = mpsc::channel::<Option<PathBuf>>();

        if let Some(listener) = self.listener {
            let tx_tcp = tx.clone();
            let ctx_tcp = ctx.clone();
            thread::spawn(move || {
                for stream in listener.incoming().flatten() {
                    let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
                    let _ = stream.set_write_timeout(Some(Duration::from_millis(500)));

                    let mut reader = BufReader::new(&stream);
                    let mut magic_line = String::new();
                    if reader.read_line(&mut magic_line).is_err() {
                        continue;
                    }
                    if magic_line.trim() != IPC_MAGIC {
                        continue;
                    }

                    let mut path_line = String::new();
                    let _ = reader.read_line(&mut path_line);
                    let trimmed = path_line.trim();
                    let incoming_path = if trimmed.is_empty() {
                        None
                    } else {
                        Some(PathBuf::from(trimmed))
                    };

                    let mut writer = &stream;
                    let _ = writer.write_all(b"OK\n");
                    let _ = writer.flush();

                    let _ = tx_tcp.send(incoming_path);
                    ctx_tcp.send_viewport_cmd(egui::ViewportCommand::Minimized(false));
                    ctx_tcp.send_viewport_cmd(egui::ViewportCommand::Focus);
                    ctx_tcp.request_repaint();
                }
            });
        }

        // Local inbox backup watcher (guarantees handoff even if loopback TCP is firewalled)
        #[cfg(target_os = "windows")]
        {
            let dir = ipc_dir();
            thread::spawn(move || loop {
                thread::sleep(Duration::from_millis(120));
                let Ok(entries) = fs::read_dir(&dir) else {
                    continue;
                };
                let mut reqs: Vec<PathBuf> = entries
                    .flatten()
                    .map(|e| e.path())
                    .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("req"))
                    .collect();
                reqs.sort();
                for req in reqs {
                    if let Ok(text) = fs::read_to_string(&req) {
                        let _ = fs::remove_file(&req);
                        let trimmed = text.trim();
                        let incoming = if trimmed.is_empty() {
                            None
                        } else {
                            Some(PathBuf::from(trimmed))
                        };
                        let _ = tx.send(incoming);
                        ctx.send_viewport_cmd(egui::ViewportCommand::Minimized(false));
                        ctx.send_viewport_cmd(egui::ViewportCommand::Focus);
                        ctx.request_repaint();
                    }
                }
            });
        }

        let guard = SingleInstanceGuard {
            #[cfg(target_os = "windows")]
            _mutex: self.mutex,
        };
        (rx, guard)
    }
}

fn forward_to_primary(addr: SocketAddr, initial_path: Option<&PathBuf>) -> bool {
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(250)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(400)));

    let path_str = initial_path
        .map(|p| p.to_string_lossy().replace(['\r', '\n'], ""))
        .unwrap_or_default();

    let payload = format!("{IPC_MAGIC}\n{path_str}\n");
    if stream.write_all(payload.as_bytes()).is_err() || stream.flush().is_err() {
        return false;
    }

    let mut ack = String::new();
    let mut reader = BufReader::new(&stream);
    matches!(reader.read_line(&mut ack), Ok(n) if n > 0 && ack.trim() == "OK")
}
