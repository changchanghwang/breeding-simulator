use keyring::Entry;
use serde::Deserialize;
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Provider {
    Openai,
    Anthropic,
}

impl Provider {
    fn credential(self) -> Result<Entry, String> {
        let account = match self {
            Self::Openai => "openai",
            Self::Anthropic => "anthropic",
        };
        Entry::new("com.naviary.strata.ai", account)
            .map_err(|_| "운영체제 자격 증명 저장소에 연결할 수 없습니다.".into())
    }
}

#[tauri::command]
pub async fn set_provider_key(provider: Provider, key: String) -> Result<(), String> {
    let entry = provider.credential()?;
    let key = key.trim();
    if key.is_empty() {
        match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("운영체제 저장소에서 키를 삭제할 수 없습니다.".into()),
        }
    } else {
        if key.len() > 4096 || !key.bytes().all(|c| c.is_ascii_graphic()) {
            return Err("API 키 형식을 확인해 주세요.".into());
        }
        entry
            .set_password(key)
            .map_err(|_| "운영체제 자격 증명 저장소에 키를 보관할 수 없습니다.".into())
    }
}

#[tauri::command]
pub async fn has_provider_key(provider: Provider) -> Result<bool, String> {
    match provider.credential()?.get_password() {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(_) => Err("운영체제 자격 증명 저장소의 접근 권한을 확인해 주세요.".into()),
    }
}

#[tauri::command]
pub async fn request_completion(
    provider: Provider,
    model: String,
    system: String,
    prompt: String,
) -> Result<String, String> {
    if model.trim().is_empty() || model.len() > 160 || system.len() > 65536 || prompt.len() > 512000
    {
        return Err("모델 이름 또는 요청 길이가 허용 범위를 벗어났습니다.".into());
    }
    let key = provider
        .credential()?
        .get_password()
        .map_err(|_| "선택한 제공자의 API 키를 등록해 주세요.")?;
    let client = reqwest::Client::builder()
        .https_only(true)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(55))
        .build()
        .map_err(|_| "AI 연결을 준비하지 못했습니다.")?;
    let request = match provider {
        Provider::Openai => client.post("https://api.openai.com/v1/chat/completions")
            .bearer_auth(key).json(&json!({
                "model":model,"response_format":{"type":"json_object"},
                "messages":[{"role":"system","content":system},{"role":"user","content":prompt}]
            })),
        Provider::Anthropic => client.post("https://api.anthropic.com/v1/messages")
            .header("x-api-key", key).header("anthropic-version","2023-06-01")
            .json(&json!({"model":model,"system":system,"max_tokens":4096,"messages":[{"role":"user","content":prompt}]})),
    };
    let mut response = request
        .send()
        .await
        .map_err(|_| "AI 제공자에 연결할 수 없습니다. 네트워크 상태를 확인해 주세요.")?;
    if !response.status().is_success() {
        return Err(format!(
            "AI 요청이 거절되었습니다 (HTTP {}). 키와 모델, 사용 한도를 확인해 주세요.",
            response.status().as_u16()
        ));
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|_| "AI 응답이 중단되었습니다.")?
    {
        if bytes.len().saturating_add(chunk.len()) > 2 * 1024 * 1024 {
            return Err("AI 응답 크기가 너무 큽니다.".into());
        }
        bytes.extend(chunk);
    }
    let body: Value =
        serde_json::from_slice(&bytes).map_err(|_| "AI 응답을 해석할 수 없습니다.")?;
    let text = match provider {
        Provider::Openai => body
            .pointer("/choices/0/message/content")
            .and_then(Value::as_str)
            .map(str::to_owned),
        Provider::Anthropic => body.get("content").and_then(Value::as_array).map(|parts| {
            parts
                .iter()
                .filter(|part| part["type"] == "text")
                .filter_map(|part| part["text"].as_str())
                .collect::<String>()
        }),
    };
    text.filter(|s| !s.trim().is_empty())
        .ok_or_else(|| "AI 응답에 본문이 없습니다.".into())
}
