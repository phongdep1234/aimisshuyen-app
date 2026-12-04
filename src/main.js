import { chat, listModels, settings, store, baseUrl, extractJSON, AIError } from "./ai.js";
import { renderMarkdown, esc } from "./md.js";
import { saveFile, shareFile, openFile, copyText, isIOS, hasNative } from "./bridge.js";
import { THEMES, NOTICE_SYSTEM, drawNotice } from "./notice.js";
import { EXAM_SYSTEM, examUserPrompt, cleanExam, parseExam, addHeader, previewHtml, buildDocx } from "./exam.js";

const $ = (id) => document.getElementById(id);
let toastTimer;
function toast(msg, ms) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), ms || 2600);
}
function today() {
  const d = new Date();
  return String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0") + "/" + d.getFullYear();
}
function stamp() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "_" + p(d.getHours()) + p(d.getMinutes());
}
function aiErr(e) {
  if (e instanceof AIError && e.message === "NO_SERVER") {
    toast("Chưa có địa chỉ máy chủ AI. Vào Cài đặt để nhập.", 3500);
    showTab("settings");
    return "Chưa cài đặt máy chủ AI.";
  }
  return e.message || String(e);
}
async function busy(btn, label, fn) {
  const old = btn.innerHTML; btn.disabled = true; btn.innerHTML = label;
  try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = old; }
}

// ---------- Tabs ----------
let curTab = "chat", prevTab = "chat";
const TITLES = { chat: "", notice: "Ảnh thông báo", exam: "Soạn đề", settings: "Cài đặt" };
function showTab(name) {
  if (name === curTab) return;
  if (curTab !== "settings") prevTab = curTab;
  if (curTab === "settings") saveSettings();
  curTab = name;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === "tab-" + name));
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  $("topTitle").textContent = TITLES[name] || "";
  if (name === "notice") renderNotice();
}
document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
$("btnSettings").addEventListener("click", () => showTab(curTab === "settings" ? prevTab : "settings"));

// Nút Back của Android
window.onBack = function () {
  if (!$("sheet").hidden) { $("sheet").hidden = true; return true; }
  if (curTab === "settings") { showTab(prevTab); return true; }
  if (curTab !== "chat") { showTab("chat"); return true; }
  return false;
};

// ---------- Cài đặt ----------
function loadSettings() {
  const s = settings();
  $("sUrl").value = s.url; $("sKey").value = s.key; $("sModel").value = s.model;
  $("sSchool").value = s.school; $("sSign").value = s.sign;
}
function saveSettings() {
  store.set("url", $("sUrl").value.trim());
  store.set("key", $("sKey").value.trim());
  store.set("model", $("sModel").value.trim() || "auto");
  store.set("school", $("sSchool").value.trim());
  store.set("sign", $("sSign").value.trim());
}
["sUrl", "sKey", "sModel", "sSchool", "sSign"].forEach((id) => $(id).addEventListener("change", saveSettings));
$("btnTest").addEventListener("click", () => busy($("btnTest"), "Đang kiểm tra…", async () => {
  saveSettings();
  if (!baseUrl($("sUrl").value)) { toast("Hãy nhập địa chỉ máy chủ trước."); return; }
  try {
    const r = await chat([{ role: "user", content: "Reply with exactly: OK" }], { temperature: 0 });
    toast("✅ Kết nối tốt! Model trả lời: " + r.text.slice(0, 40) + (r.model ? " (" + r.model + ")" : ""), 4000);
  } catch (e) { toast("❌ " + aiErr(e), 5000); }
}));
$("btnModels").addEventListener("click", () => busy($("btnModels"), "Đang lấy…", async () => {
  saveSettings();
  try {
    const ids = await listModels();
    $("sModels").innerHTML = ["auto"].concat(ids).map((id) => '<option value="' + esc(id) + '">').join("");
    toast("Có " + ids.length + " model. Bấm vào ô Model để chọn.", 3500);
  } catch (e) { toast("❌ " + aiErr(e), 4500); }
}));
$("btnClearChats").addEventListener("click", () => {
  if (!confirmTwice("btnClearChats", "Bấm lần nữa để xoá hết")) return;
  chats = []; saveChats(); newChat(); toast("Đã xoá lịch sử hỏi đáp.");
});
const confirmState = {};
function confirmTwice(id, msg) {
  if (confirmState[id] && Date.now() - confirmState[id] < 3000) { confirmState[id] = 0; return true; }
  confirmState[id] = Date.now(); toast(msg); return false;
}

// ---------- Hỏi đáp ----------
const CHAT_SYSTEM = `Bạn là "AI Miss Huyền", trợ lý thân thiện của một cô giáo dạy tiếng Anh THCS ở Việt Nam (chương trình Global Success, Tiếng Anh 6–9).
Trả lời bằng tiếng Việt, rõ ràng, đi thẳng vào ý chính; dùng gạch đầu dòng khi liệt kê. Ví dụ, câu mẫu, bài tập tiếng Anh thì viết bằng tiếng Anh chuẩn.
Không bịa thông tin; nếu không chắc chắn thì nói rõ.`;
let chats = store.get("chats", []);
let curId = store.get("curChat", null);
let sending = false;
function saveChats() {
  if (chats.length > 60) chats = chats.slice(0, 60);
  store.set("chats", chats); store.set("curChat", curId);
}
function curChat() { return chats.find((c) => c.id === curId) || null; }
function newChat() { curId = null; store.set("curChat", null); renderChat(); }

const SUGG = [
  "Gợi ý 5 hoạt động khởi động 5 phút cho lớp 8",
  "Giải thích cách dùng thì hiện tại hoàn thành cho học sinh lớp 8",
  "Viết 10 câu ví dụ với 'used to' kèm nghĩa tiếng Việt",
  "Soạn lời nhắn gửi phụ huynh về buổi kiểm tra giữa kỳ",
];
function renderChat() {
  const box = $("msgs");
  const c = curChat();
  if (!c || !c.msgs.length) {
    box.innerHTML = '<div class="welcome"><div class="big">👩‍🏫</div><b>Xin chào! Mình là AI Miss Huyền.</b><br>Hỏi gì về dạy học, tiếng Anh, soạn bài… cứ hỏi nhé.<div class="sugg">' +
      SUGG.map((s) => '<button data-s="' + esc(s) + '">' + esc(s) + "</button>").join("") + "</div></div>";
    box.querySelectorAll(".sugg button").forEach((b) => b.addEventListener("click", () => { $("chatInput").value = b.dataset.s; send(); }));
    return;
  }
  box.innerHTML = "";
  c.msgs.forEach((m, i) => box.appendChild(msgEl(m, i)));
  box.scrollTop = box.scrollHeight;
}
function msgEl(m, idx) {
  const d = document.createElement("div");
  if (m.role === "user") { d.className = "msg user"; d.textContent = m.content; return d; }
  d.className = "msg ai" + (m.err ? " err" : "");
  d.innerHTML = m.err ? esc(m.content) : renderMarkdown(m.content);
  const tools = document.createElement("div"); tools.className = "tools";
  if (m.err) {
    const b = document.createElement("button"); b.textContent = "↻ Thử lại";
    b.onclick = () => retry(); tools.appendChild(b);
  } else {
    const b = document.createElement("button"); b.textContent = "Sao chép";
    b.onclick = async () => { const r = await copyText(m.content); toast(r && r.ok ? "Đã sao chép" : "Không sao chép được"); };
    tools.appendChild(b);
  }
  d.appendChild(tools);
  return d;
}
async function ask(c) {
  const box = $("msgs");
  const wait = document.createElement("div");
  wait.className = "msg ai"; wait.innerHTML = '<span class="dots"><span></span><span></span><span></span></span>';
  box.appendChild(wait); box.scrollTop = box.scrollHeight;
  sending = true; $("btnSend").disabled = true;
  const history = c.msgs.filter((m) => !m.err).slice(-20).map((m) => ({ role: m.role, content: m.content }));
  try {
    const r = await chat([{ role: "system", content: CHAT_SYSTEM }].concat(history));
    c.msgs.push({ role: "assistant", content: r.text });
  } catch (e) {
    c.msgs.push({ role: "assistant", content: aiErr(e), err: true });
  } finally {
    sending = false; $("btnSend").disabled = false;
    c.t = Date.now(); saveChats(); renderChat();
  }
}
function send() {
  if (sending) return;
  const text = $("chatInput").value.trim();
  if (!text) return;
  let c = curChat();
  if (!c) {
    c = { id: "c" + Date.now(), title: text.slice(0, 60), msgs: [], t: Date.now() };
    chats.unshift(c); curId = c.id;
  } else {
    chats = [c].concat(chats.filter((x) => x !== c));
  }
  c.msgs = c.msgs.filter((m) => !m.err);
  c.msgs.push({ role: "user", content: text });
  $("chatInput").value = ""; autoGrow();
  saveChats(); renderChat(); ask(c);
}
function retry() {
  const c = curChat(); if (!c || sending) return;
  c.msgs = c.msgs.filter((m) => !m.err);
  renderChat(); ask(c);
}
function autoGrow() { const t = $("chatInput"); t.style.height = "auto"; t.style.height = Math.min(140, t.scrollHeight) + "px"; }
$("chatInput").addEventListener("input", autoGrow);
$("btnSend").addEventListener("click", send);
$("btnNewChat").addEventListener("click", newChat);
$("btnHistory").addEventListener("click", () => {
  const list = $("historyList");
  if (!chats.length) list.innerHTML = '<p class="hint center">Chưa có cuộc trò chuyện nào.</p>';
  else list.innerHTML = chats.map((c) => {
    const d = new Date(c.t);
    return '<div class="hitem' + (c.id === curId ? " cur" : "") + '" data-id="' + c.id + '"><div class="ht">' + esc(c.title) +
      '<div class="hd">' + d.toLocaleDateString("vi-VN") + " · " + c.msgs.length + ' tin</div></div><button data-del="' + c.id + '">🗑</button></div>';
  }).join("");
  list.querySelectorAll(".hitem").forEach((el) => el.addEventListener("click", (ev) => {
    const del = ev.target.getAttribute("data-del");
    if (del) {
      ev.stopPropagation();
      chats = chats.filter((c) => c.id !== del);
      if (curId === del) curId = null;
      saveChats(); el.remove(); renderChat(); return;
    }
    curId = el.dataset.id; saveChats(); renderChat(); $("sheet").hidden = true;
  }));
  $("sheet").hidden = false;
});
$("btnSheetClose").addEventListener("click", () => { $("sheet").hidden = true; });
$("sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") $("sheet").hidden = true; });

// ---------- Ảnh thông báo ----------
let themeIdx = store.get("nTheme", 0);
const NF = ["nClass", "nDate", "nDue", "nNotes", "nTitle", "nItems", "nNote", "nSign"];
function loadNotice() {
  const saved = store.get("notice", {});
  NF.forEach((id) => { if (saved[id] != null) $(id).value = saved[id]; });
  $("nDate").value = today();
  if (!$("nSign").value) $("nSign").value = settings().sign || "Miss Huyền";
  $("nThemes").innerHTML = THEMES.map((t, i) => '<button data-i="' + i + '" title="' + t.name + '" style="background:linear-gradient(135deg,' + t.main + "," + t.main2 + ')"></button>').join("");
  $("nThemes").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { themeIdx = +b.dataset.i; store.set("nTheme", themeIdx); renderNotice(); }));
}
function noticeData() {
  return {
    title: $("nTitle").value.trim(), cls: $("nClass").value.trim(), date: $("nDate").value.trim(), due: $("nDue").value.trim(),
    items: $("nItems").value.split("\n").map((s) => s.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim()).filter(Boolean),
    note: $("nNote").value.trim(), sign: $("nSign").value.trim(),
  };
}
let rTimer;
function renderNotice() {
  clearTimeout(rTimer);
  rTimer = setTimeout(() => {
    drawNotice($("nCanvas"), noticeData(), themeIdx);
    $("nThemes").querySelectorAll("button").forEach((b) => b.classList.toggle("on", +b.dataset.i === themeIdx));
    const s = {}; NF.forEach((id) => (s[id] = $(id).value)); store.set("notice", s);
  }, 120);
}
NF.forEach((id) => $(id).addEventListener("input", renderNotice));
$("btnNoticeAI").addEventListener("click", () => busy($("btnNoticeAI"), "Đang soạn…", async () => {
  const notes = $("nNotes").value.trim();
  if (!notes) { toast("Hãy ghi nhanh nội dung bài tập trước."); $("nNotes").focus(); return; }
  const user = "Lớp: " + ($("nClass").value || "(không ghi)") + "\nHạn nộp: " + ($("nDue").value || "(không ghi)") + "\nGhi chú nhanh:\n" + notes;
  try {
    const r = await chat([{ role: "system", content: NOTICE_SYSTEM }, { role: "user", content: user }], { temperature: 0.4 });
    let j = extractJSON(r.text);
    if (!j || !Array.isArray(j.items)) {
      j = { items: r.text.split("\n").map((s) => s.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim()).filter((s) => s && !/[{}]/.test(s)).slice(0, 8) };
    }
    if (j.title) $("nTitle").value = String(j.title);
    $("nItems").value = j.items.map(String).join("\n");
    if (j.note != null) $("nNote").value = String(j.note);
    renderNotice();
    setTimeout(() => $("nCanvas").scrollIntoView({ behavior: "smooth", block: "start" }), 200);
  } catch (e) { toast("❌ " + aiErr(e), 5000); }
}));
let lastNotice = null;
async function saveNotice() {
  drawNotice($("nCanvas"), noticeData(), themeIdx);
  const b64 = $("nCanvas").toDataURL("image/png").split(",")[1];
  const name = "ThongBao_" + ($("nClass").value.trim().replace(/[^\w]+/g, "") || "BTVN") + "_" + stamp() + ".png";
  const r = await saveFile(b64, name, "image/png");
  if (r.error) { toast("❌ " + r.error, 4000); return null; }
  lastNotice = { uri: r.uri, name };
  return r;
}
$("btnNoticeSave").addEventListener("click", () => busy($("btnNoticeSave"), "Đang lưu…", async () => {
  const r = await saveNotice(); if (!r) return;
  if (isIOS()) await shareFile(r.uri, "image/png", lastNotice.name);
  else toast("✅ Đã lưu ảnh vào " + (r.where || "máy"), 3500);
}));
$("btnNoticeShare").addEventListener("click", () => busy($("btnNoticeShare"), "Đang mở…", async () => {
  if (!hasNative()) { await saveNotice(); return; }
  const r = await saveNotice(); if (!r) return;
  const s = await shareFile(r.uri, "image/png", lastNotice.name);
  if (s && s.error) toast("❌ " + s.error, 4000);
}));

// ---------- Soạn đề ----------
let examMsgs = null;
let lastDoc = null;
function examOpts() {
  return { nameLine: $("eNameLine").checked, school: settings().school, font: +$("eFont").value };
}
function refreshPreview() {
  const blocks = addHeader(parseExam($("eText").value), examOpts());
  $("ePreview").innerHTML = previewHtml(blocks);
}
function showExam(text) {
  $("eText").value = text;
  $("eResultCard").hidden = false;
  if (!$("eFile").value) $("eFile").value = guessName();
  refreshPreview();
  store.set("exam", { desc: $("eDesc").value, text, file: $("eFile").value });
  $("btnExamOpen").hidden = true;
}
function guessName() {
  const first = (parseExam($("eText").value).find((b) => b.t === "title") || {}).s || "De";
  const ascii = first.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
  return (ascii || "De") + "_" + stamp();
}
function setView(edit) {
  $("eViewEdit").classList.toggle("on", edit); $("eViewPrev").classList.toggle("on", !edit);
  $("eText").hidden = !edit; $("ePreview").hidden = edit;
  if (!edit) refreshPreview();
}
$("eViewPrev").addEventListener("click", () => setView(false));
$("eViewEdit").addEventListener("click", () => setView(true));
$("eText").addEventListener("input", () => { store.set("exam", { desc: $("eDesc").value, text: $("eText").value, file: $("eFile").value }); });
["eNameLine", "eFont"].forEach((id) => $(id).addEventListener("change", refreshPreview));
$("btnExamAI").addEventListener("click", () => busy($("btnExamAI"), "Đang soạn đề… (có thể mất 1–2 phút)", async () => {
  const desc = $("eDesc").value.trim();
  if (!desc) { toast("Hãy mô tả đề cần soạn."); $("eDesc").focus(); return; }
  examMsgs = [{ role: "system", content: EXAM_SYSTEM }, { role: "user", content: examUserPrompt(desc, $("eKey").checked) }];
  try {
    const r = await chat(examMsgs, { temperature: 0.5 });
    $("eFile").value = "";
    showExam(cleanExam(r.text));
    setView(false);
    setTimeout(() => $("eResultCard").scrollIntoView({ behavior: "smooth", block: "start" }), 200);
  } catch (e) { toast("❌ " + aiErr(e), 5000); }
}));
$("btnExamFix").addEventListener("click", () => busy($("btnExamFix"), "Đang sửa…", async () => {
  const fix = $("eFix").value.trim();
  if (!fix) { toast("Hãy ghi yêu cầu sửa."); return; }
  const base = examMsgs || [{ role: "system", content: EXAM_SYSTEM }, { role: "user", content: examUserPrompt($("eDesc").value, $("eKey").checked) }];
  const msgs = base.slice(0, 2).concat([
    { role: "assistant", content: $("eText").value },
    { role: "user", content: "Sửa đề trên theo yêu cầu sau: " + fix + "\nTrả về TOÀN BỘ đề sau khi sửa, giữ đúng định dạng quy ước, không giải thích." },
  ]);
  try {
    const r = await chat(msgs, { temperature: 0.4 });
    showExam(cleanExam(r.text)); $("eFix").value = ""; setView(false);
    toast("✅ Đã sửa đề");
  } catch (e) { toast("❌ " + aiErr(e), 5000); }
}));
$("btnExamDocx").addEventListener("click", () => busy($("btnExamDocx"), "Đang tạo file…", async () => {
  const text = $("eText").value.trim();
  if (!text) { toast("Chưa có nội dung đề."); return; }
  try {
    const o = examOpts();
    const b64 = await buildDocx(addHeader(parseExam(text), o), o.font);
    let name = ($("eFile").value.trim() || guessName()).replace(/[\\/:*?"<>|#&']+/g, "_");
    if (!/\.docx$/i.test(name)) name += ".docx";
    const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const r = await saveFile(b64, name, mime);
    if (r.error) { toast("❌ " + r.error, 4000); return; }
    lastDoc = { uri: r.uri, mime, name };
    if (isIOS()) { await shareFile(r.uri, mime, name); }
    else { toast("✅ Đã lưu " + name + " vào " + (r.where || "máy"), 4000); }
    $("btnExamOpen").hidden = !hasNative();
  } catch (e) { toast("❌ Lỗi tạo file: " + e.message, 5000); }
}));
$("btnExamOpen").addEventListener("click", async () => {
  if (!lastDoc) return;
  const r = isIOS() ? await shareFile(lastDoc.uri, lastDoc.mime, lastDoc.name) : await openFile(lastDoc.uri, lastDoc.mime);
  if (r && r.error) {
    const s = await shareFile(lastDoc.uri, lastDoc.mime, lastDoc.name);
    if (s && s.error) toast("❌ " + s.error, 4000);
  }
});
function loadExam() {
  const e = store.get("exam", null);
  if (e && e.text) { $("eDesc").value = e.desc || ""; $("eFile").value = e.file || ""; showExam(e.text); setView(false); }
}

// ---------- Khởi động ----------
loadSettings();
loadNotice();
loadExam();
renderChat();
if (!settings().url) setTimeout(() => toast("Chào cô! Vào ⚙️ Cài đặt để nhập địa chỉ máy chủ AI trước nhé.", 4000), 600);
