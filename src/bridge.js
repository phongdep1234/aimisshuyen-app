// Cầu nối tới phần native (Android: window.AndroidBridge, iOS: webkit.messageHandlers.bridge).
// Gọi HTTP qua native để không bị chặn CORS khi trang chạy từ file://.
const pending = {};
let seq = 0;
window.__nativeCb = function (id, res) {
  const p = pending[id];
  if (p) { delete pending[id]; p(res || {}); }
};

export const isAndroid = () => !!window.AndroidBridge;
export const isIOS = () => !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.bridge);
export const hasNative = () => isAndroid() || isIOS();

export function native(action, args) {
  return new Promise((resolve) => {
    const id = ++seq;
    pending[id] = resolve;
    try {
      if (isAndroid()) window.AndroidBridge.call(id, action, JSON.stringify(args || {}));
      else if (isIOS()) window.webkit.messageHandlers.bridge.postMessage({ id, action, args: args || {} });
      else { delete pending[id]; resolve({ error: "no-native" }); }
    } catch (e) { delete pending[id]; resolve({ error: String(e) }); }
  });
}

export async function httpRequest(method, url, headers, body) {
  if (hasNative()) {
    const r = await native("http", { method, url, headers, body: body == null ? null : body });
    if (r.error) throw new Error(r.error);
    return { status: r.status, body: r.body || "" };
  }
  const res = await fetch(url, { method, headers, body });
  return { status: res.status, body: await res.text() };
}

// Lưu file (base64). Trả về { ok, uri, where } hoặc { error }.
export async function saveFile(base64, name, mime) {
  if (hasNative()) return native("save", { data: base64, name, mime });
  const a = document.createElement("a");
  a.href = "data:" + mime + ";base64," + base64;
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  return { ok: true, uri: "", where: "thư mục Tải về" };
}

export async function shareFile(uri, mime, name) {
  if (!hasNative()) return { error: "Trình duyệt không hỗ trợ chia sẻ" };
  return native("share", { uri, mime, name });
}

export async function openFile(uri, mime) {
  if (!hasNative()) return { error: "no-native" };
  return native(isAndroid() ? "open" : "share", { uri, mime });
}

export async function copyText(text) {
  if (hasNative()) return native("copy", { text });
  try { await navigator.clipboard.writeText(text); return { ok: true }; } catch (e) { return { error: String(e) }; }
}
