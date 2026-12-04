//! Spotify as a library source: sign-in (OAuth with PKCE through the browser and a loopback callback) and read-only
//! Web API calls for the user's playlists and saved music. Spotify plays nothing here: tracks are matched to YouTube
//! Music in the frontend (`src/spotify/`) and play from there.
//!
//! The refresh token is kept in a user-only (0600) file `spotify` in the app's config dir; the access token only in
//! memory. The frontend never chooses URLs: it names a path that must match `allowed_path`, with allow-listed query
//! keys, and Rust builds the request to `API` from it.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::{Duration, Instant};
use tauri::AppHandle;
use tauri_plugin_http::reqwest;
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::TcpListener;

/// The client id and loopback redirect Spotify's own desktop app signs in with (no developer app needed).
const CLIENT_ID: &str = "65b708073fc0480ea92a077233ca87bd";
const REDIRECT_URI: &str = "http://127.0.0.1:8989/login";
const LISTEN: &str = "127.0.0.1:8989";
const AUTHORIZE: &str = "https://accounts.spotify.com/authorize";
const TOKEN: &str = "https://accounts.spotify.com/api/token";
const API: &str = "https://api.spotify.com/v1";
const SCOPES: &str = "playlist-read-private playlist-read-collaborative user-library-read user-read-private \
                      user-read-email user-follow-read user-top-read user-read-recently-played";

/// How long the browser has to finish signing in.
const LOGIN_PATIENCE: Duration = Duration::from_secs(300);
const REQUEST_LIMIT: u64 = 8192;

#[derive(Serialize, Deserialize, Default)]
struct Stored {
    refresh_token: String,
}

struct Access {
    token: String,
    until: Instant,
}

static ACCESS: tokio::sync::Mutex<Option<Access>> = tokio::sync::Mutex::const_new(None);

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: u64,
    refresh_token: Option<String>,
}

fn store_path() -> Option<std::path::PathBuf> {
    let base = if cfg!(target_os = "windows") { dirs::data_dir() } else { dirs::config_dir() };
    base.map(|d| d.join(crate::IDENTIFIER).join("spotify"))
}

fn read_stored() -> Option<Stored> {
    let s = std::fs::read_to_string(store_path()?).ok()?;
    serde_json::from_str::<Stored>(&s).ok().filter(|s| !s.refresh_token.is_empty())
}

fn write_stored(stored: &Stored) -> Result<(), String> {
    let path = store_path().ok_or("no config directory")?;
    std::fs::create_dir_all(path.parent().unwrap()).map_err(|e| e.to_string())?;
    let mut opts = std::fs::OpenOptions::new();
    opts.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut opts, 0o600);
    let mut f = opts.open(&path).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    std::fs::set_permissions(&path, std::os::unix::fs::PermissionsExt::from_mode(0o600)).map_err(|e| e.to_string())?;
    let json = serde_json::to_string(stored).map_err(|e| e.to_string())?;
    std::io::Write::write_all(&mut f, json.as_bytes()).map_err(|e| e.to_string())
}

fn client(app: &AppHandle) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(format!("Sonolith/{}", app.package_info().version))
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| e.to_string())
}

fn random_secret() -> Result<String, String> {
    use base64::Engine;
    let mut buf = [0u8; 48];
    getrandom::fill(&mut buf).map_err(|e| e.to_string())?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(buf))
}

fn challenge(verifier: &str) -> String {
    use base64::Engine;
    use sha2::Digest;
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(sha2::Sha256::digest(verifier.as_bytes()))
}

fn form(pairs: &[(&str, &str)]) -> String {
    let mut s = url::form_urlencoded::Serializer::new(String::new());
    for (k, v) in pairs {
        s.append_pair(k, v);
    }
    s.finish()
}

async fn token_request(app: &AppHandle, pairs: &[(&str, &str)]) -> Result<TokenResponse, String> {
    let res = client(app)?
        .post(TOKEN)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(form(pairs))
        .send()
        .await
        .map_err(|e| format!("cannot reach Spotify: {e}"))?;
    let status = res.status();
    if !status.is_success() {
        let body = res.text().await.unwrap_or_default();
        return Err(format!("Spotify refused the sign-in ({status}): {}", body.chars().take(200).collect::<String>()));
    }
    let body = res.text().await.map_err(|e| e.to_string())?;
    serde_json::from_str::<TokenResponse>(&body).map_err(|e| e.to_string())
}

/// Keeps a fresh token pair: the access token in memory, a rotated refresh token on disk.
async fn remember(tokens: TokenResponse, fallback_refresh: Option<&str>) -> Result<String, String> {
    let refresh = tokens.refresh_token.as_deref().or(fallback_refresh).unwrap_or_default().to_owned();
    if !refresh.is_empty() {
        write_stored(&Stored { refresh_token: refresh })?;
    }
    let lifetime = Duration::from_secs(tokens.expires_in.saturating_sub(60).max(30));
    *ACCESS.lock().await = Some(Access { token: tokens.access_token.clone(), until: Instant::now() + lifetime });
    Ok(tokens.access_token)
}

/// A valid access token, refreshed when it's (nearly) expired or `force`d after a 401.
async fn access_token(app: &AppHandle, force: bool) -> Result<String, String> {
    if !force {
        if let Some(a) = ACCESS.lock().await.as_ref() {
            if Instant::now() < a.until {
                return Ok(a.token.clone());
            }
        }
    }
    let stored = read_stored().ok_or("signed out of Spotify")?;
    let tokens = token_request(
        app,
        &[("grant_type", "refresh_token"), ("refresh_token", &stored.refresh_token), ("client_id", CLIENT_ID)],
    )
    .await?;
    remember(tokens, Some(&stored.refresh_token)).await
}

/// The `code` from the callback's request line, after checking `state`. `None` = not the callback (favicon etc.).
fn parse_callback(request_line: &str, state: &str) -> Option<Result<String, String>> {
    let target = request_line.split_whitespace().nth(1)?;
    let url = url::Url::parse(&format!("http://127.0.0.1{target}")).ok()?;
    if url.path() != "/login" {
        return None;
    }
    let q: std::collections::HashMap<_, _> = url.query_pairs().into_owned().collect();
    if q.get("state").map(String::as_str) != Some(state) {
        return Some(Err("Spotify sign-in answered with the wrong state".into()));
    }
    if let Some(err) = q.get("error") {
        return Some(Err(if err == "access_denied" { "Spotify sign-in was cancelled".into() } else { format!("Spotify sign-in failed: {err}") }));
    }
    Some(q.get("code").cloned().ok_or_else(|| "Spotify sign-in returned no code".to_owned()))
}

const DONE_PAGE: &str = "<!doctype html><meta charset=utf-8><title>Sonolith</title>\
<body style=\"font:16px system-ui;background:#111;color:#eee;display:grid;place-items:center;height:100vh;margin:0\">\
<p>Signed in to Spotify. You can close this tab and go back to Sonolith.</p>";

async fn wait_for_code(listener: TcpListener, state: &str) -> Result<String, String> {
    loop {
        let (socket, _) = listener.accept().await.map_err(|e| e.to_string())?;
        let mut reader = BufReader::new(socket);
        let mut line = String::new();
        let read = tokio::time::timeout(Duration::from_secs(10), async {
            use tokio::io::AsyncReadExt;
            (&mut reader).take(REQUEST_LIMIT).read_line(&mut line).await
        })
        .await;
        if !matches!(read, Ok(Ok(n)) if n > 0) {
            continue;
        }
        let mut socket = reader.into_inner();
        match parse_callback(&line, state) {
            None => {
                let _ = socket.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
            }
            Some(result) => {
                let body = match &result {
                    Ok(_) => DONE_PAGE.to_owned(),
                    Err(e) => format!("<!doctype html><meta charset=utf-8><p>{}</p>", e.replace('<', "&lt;")),
                };
                let head = format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = socket.write_all(head.as_bytes()).await;
                let _ = socket.write_all(body.as_bytes()).await;
                let _ = socket.shutdown().await;
                return result;
            }
        }
    }
}

#[derive(Serialize)]
pub struct SpotifyAccount {
    id: String,
    name: String,
    image: Option<String>,
    product: Option<String>,
}

fn account_from(me: &Value) -> SpotifyAccount {
    SpotifyAccount {
        id: me["id"].as_str().unwrap_or_default().to_owned(),
        name: me["display_name"].as_str().or(me["id"].as_str()).unwrap_or("Spotify").to_owned(),
        image: me["images"].as_array().and_then(|a| a.first()).and_then(|i| i["url"].as_str()).map(str::to_owned),
        product: me["product"].as_str().map(str::to_owned),
    }
}

/// Opens Spotify's sign-in page in the browser and waits for its callback; returns the signed-in account.
#[tauri::command]
pub async fn spotify_login(app: AppHandle) -> Result<SpotifyAccount, String> {
    let listener = TcpListener::bind(LISTEN)
        .await
        .map_err(|e| format!("cannot listen for the Spotify sign-in on {LISTEN} (is another app using it?): {e}"))?;
    let state = random_secret()?;
    let verifier = random_secret()?;
    let mut url = url::Url::parse(AUTHORIZE).unwrap();
    url.query_pairs_mut().extend_pairs([
        ("response_type", "code"),
        ("client_id", CLIENT_ID),
        ("redirect_uri", REDIRECT_URI),
        ("scope", SCOPES),
        ("state", state.as_str()),
        ("code_challenge_method", "S256"),
        ("code_challenge", challenge(&verifier).as_str()),
    ]);
    app.opener().open_url(url.as_str(), None::<&str>).map_err(|e| e.to_string())?;
    let code = tokio::time::timeout(LOGIN_PATIENCE, wait_for_code(listener, &state))
        .await
        .map_err(|_| "Spotify sign-in timed out".to_owned())??;
    let tokens = token_request(
        &app,
        &[
            ("grant_type", "authorization_code"),
            ("code", &code),
            ("redirect_uri", REDIRECT_URI),
            ("client_id", CLIENT_ID),
            ("code_verifier", &verifier),
        ],
    )
    .await?;
    remember(tokens, None).await?;
    let me = get(&app, "/me", &[]).await?;
    Ok(account_from(&me))
}

/// The signed-in account, or `None` when signed out (or the stored sign-in no longer works).
#[tauri::command]
pub async fn spotify_account(app: AppHandle) -> Result<Option<SpotifyAccount>, String> {
    if read_stored().is_none() {
        return Ok(None);
    }
    match get(&app, "/me", &[]).await {
        Ok(me) => Ok(Some(account_from(&me))),
        Err(e) if e.starts_with("Spotify refused") || e.starts_with("signed out") => Ok(None),
        Err(e) => Err(e),
    }
}

#[tauri::command]
pub async fn spotify_logout() -> Result<(), String> {
    *ACCESS.lock().await = None;
    if let Some(p) = store_path() {
        if p.exists() {
            std::fs::remove_file(p).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

fn is_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.bytes().all(|b| b.is_ascii_alphanumeric())
}

/// The read-only Web API paths the frontend may ask for.
fn allowed_path(path: &str) -> bool {
    let parts: Vec<&str> = path.strip_prefix('/').unwrap_or("").split('/').collect();
    match parts.as_slice() {
        ["me"] | ["me", "playlists"] | ["me", "tracks"] | ["me", "albums"] | ["me", "top", "tracks"] => true,
        ["me", "player", "recently-played"] => true,
        ["playlists", id] | ["playlists", id, "tracks"] | ["albums", id] | ["albums", id, "tracks"] => is_id(id),
        ["artists", id] | ["artists", id, "top-tracks"] | ["artists", id, "albums"] => is_id(id),
        _ => false,
    }
}

const QUERY_KEYS: [&str; 6] = ["limit", "offset", "market", "fields", "additional_types", "include_groups"];

async fn get(app: &AppHandle, path: &str, query: &[(String, String)]) -> Result<Value, String> {
    let mut url = url::Url::parse(&format!("{API}{path}")).map_err(|e| e.to_string())?;
    if !query.is_empty() {
        url.query_pairs_mut().extend_pairs(query.iter().map(|(k, v)| (k.as_str(), v.as_str())));
    }
    let mut force = false;
    loop {
        let token = access_token(app, force).await?;
        let res = client(app)?.get(url.clone()).bearer_auth(&token).send().await.map_err(|e| format!("cannot reach Spotify: {e}"))?;
        let status = res.status();
        if status == reqwest::StatusCode::UNAUTHORIZED && !force {
            force = true;
            continue;
        }
        if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
            let wait = res.headers().get("retry-after").and_then(|v| v.to_str().ok()).unwrap_or("?").to_owned();
            return Err(format!("Spotify rate limit: retry in {wait} s"));
        }
        if !status.is_success() {
            let body = res.text().await.unwrap_or_default();
            return Err(format!("Spotify answered {status}: {}", body.chars().take(200).collect::<String>()));
        }
        let body = res.text().await.map_err(|e| e.to_string())?;
        return serde_json::from_str::<Value>(&body).map_err(|e| e.to_string());
    }
}

/// One read-only Web API call: `path` from `allowed_path`, `query` keys from `QUERY_KEYS`.
#[tauri::command]
pub async fn spotify_get(app: AppHandle, path: String, query: Option<Vec<(String, String)>>) -> Result<Value, String> {
    if !allowed_path(&path) {
        return Err(format!("not an allowed Spotify path: {path}"));
    }
    let query = query.unwrap_or_default();
    if let Some((k, _)) = query.iter().find(|(k, _)| !QUERY_KEYS.contains(&k.as_str())) {
        return Err(format!("not an allowed Spotify query key: {k}"));
    }
    get(&app, &path, &query).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths() {
        assert!(allowed_path("/me/playlists"));
        assert!(allowed_path("/playlists/37i9dQZF1DXcBWIGoYBM5M/tracks"));
        assert!(!allowed_path("/playlists/../me"));
        assert!(!allowed_path("/me/player/play"));
        assert!(!allowed_path("/playlists/abc/followers"));
        assert!(!allowed_path("me"));
    }

    #[test]
    fn callback() {
        assert!(parse_callback("GET /favicon.ico HTTP/1.1", "s").is_none());
        assert_eq!(parse_callback("GET /login?code=abc&state=s HTTP/1.1", "s"), Some(Ok("abc".into())));
        assert!(matches!(parse_callback("GET /login?code=abc&state=x HTTP/1.1", "s"), Some(Err(_))));
        assert!(matches!(parse_callback("GET /login?error=access_denied&state=s HTTP/1.1", "s"), Some(Err(_))));
    }

    #[test]
    fn pkce() {
        // S256 of the verifier, as `openssl dgst -sha256 -binary | base64url` gives it.
        assert_eq!(challenge("dBjftJeZ4CVP-mB92K27uhbUJU9p808Ofgm1rJh4uHE"), "v4MYC8-H-jE-PYrBfsacPE6c4RK8c3Qq6S5p6ml0Kvw");
    }
}
