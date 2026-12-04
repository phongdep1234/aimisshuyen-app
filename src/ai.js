import { httpRequest } from "./bridge.js";

export const store = {
  get(k, d) { try { const v = localStorage.getItem("amh_" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("amh_" + k, JSON.stringify(v)); } catch (e) {} },
};

export function settings() {
  return {
    url: store.get("url", ""),
    key: store.get("key", ""),
    model: store.get("model", "auto") || "auto",
    school: store.get("school", ""),
    sign: store.get("sign", "Miss Huyền"),
  };
}

export function baseUrl(u) {
  u = (u || "").trim().replace(/\/+$/, "");
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = "http://" + u;
  u = u.replace(/\/(chat\/completions|models)$/i, "");
  if (!/\/v1$/i.test(u)) u += "/v1";
  return u;
}

export class AIError extends Error {}

function headers(key) {
  const h = { "Content-Type": "application/json", Accept: "application/json" };
  if (key) h.Authorization = "Bearer " + key.trim();
  return h;
}

function explain(status, body) {
  let msg = "";
  try { const j = JSON.parse(body); msg = (j.error && (j.error.message || j.error)) || j.message || ""; } catch (e) { msg = (body || "").slice(0, 200); }
  if (status === 401 || status === 403) return "Sai API key (lỗi " + status + "). Kiểm tra lại key trong Cài đặt.";
  if (status === 404) return "Không tìm thấy địa chỉ (lỗi 404). Kiểm tra lại địa chỉ máy chủ.";
  if (status === 429) return "Các nguồn miễn phí đang hết lượt tạm thời (lỗi 429). Thử lại sau ít phút.";
  return "Máy chủ báo lỗi " + status + (msg ? ": " + String(msg).slice(0, 200) : "");
}

export function cleanReply(t) {
  return String(t || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^\s*<think>[\s\S]*$/i, "")
    .trim();
}

export async function chat(messages, opts) {
  const s = settings();
  const url = baseUrl(s.url);
  if (!url) throw new AIError("NO_SERVER");
  const payload = { model: s.model, messages, temperature: (opts && opts.temperature) != null ? opts.temperature : 0.6 };
  let r;
  try {
    r = await httpRequest("POST", url + "/chat/completions", headers(s.key), JSON.stringify(payload));
  } catch (e) {
    throw new AIError("Không kết nối được máy chủ (" + e.message + "). Kiểm tra máy chạy FreeLLMAPI đã bật và địa chỉ đúng.");
  }
  if (r.status < 200 || r.status >= 300) throw new AIError(explain(r.status, r.body));
  let j;
  try { j = JSON.parse(r.body); } catch (e) { throw new AIError("Máy chủ trả về dữ liệu lạ: " + r.body.slice(0, 150)); }
  const c = j.choices && j.choices[0];
  const text = cleanReply(c && c.message && (c.message.content || c.message.reasoning_content));
  if (!text) throw new AIError("AI không trả lời (nội dung trống). Thử lại nhé.");
  return { text, model: j.model || "" };
}

export async function listModels() {
  const s = settings();
  const url = baseUrl(s.url);
  if (!url) throw new AIError("NO_SERVER");
  let r;
  try { r = await httpRequest("GET", url + "/models", headers(s.key), null); }
  catch (e) { throw new AIError("Không kết nối được: " + e.message); }
  if (r.status < 200 || r.status >= 300) throw new AIError(explain(r.status, r.body));
  const j = JSON.parse(r.body);
  return (j.data || []).map((m) => m.id).filter(Boolean);
}

// Lấy khối JSON đầu tiên trong câu trả lời của AI (model yếu hay kèm chữ thừa).
export function extractJSON(text) {
  const t = String(text).replace(/```(?:json)?/gi, "");
  const start = t.indexOf("{");
  if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < t.length; i++) {
    const ch = t[i];
    if (inStr) { if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) { try { return JSON.parse(t.slice(start, i + 1)); } catch (e) { return null; } } }
  }
  return null;
}
