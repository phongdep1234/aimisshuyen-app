// Vẽ ảnh thông báo bài tập về nhà lên canvas.
export const THEMES = [
  { name: "Hồng", main: "#c2185b", main2: "#7b1fa2", light: "#fce4ef", accent: "#ffe08a" },
  { name: "Xanh dương", main: "#1565c0", main2: "#00838f", light: "#e3f0fc", accent: "#ffd54f" },
  { name: "Xanh lá", main: "#2e7d32", main2: "#00897b", light: "#e6f4e7", accent: "#ffe082" },
  { name: "Cam", main: "#e65100", main2: "#c62828", light: "#fff0e0", accent: "#fff59d" },
];

export const NOTICE_SYSTEM = `Bạn giúp cô giáo tiếng Anh viết thông báo bài tập về nhà gửi học sinh và phụ huynh.
Từ ghi chú nhanh (có thể viết không dấu, viết tắt), hãy viết lại rõ ràng bằng tiếng Việt có dấu.
CHỈ trả về JSON đúng mẫu: {"title":"BÀI TẬP VỀ NHÀ","items":["…","…"],"note":"…"}
- items: 1–8 mục, mỗi mục một việc, ngắn gọn (dưới 20 từ), bắt đầu bằng động từ (Làm, Học thuộc, Chuẩn bị, Ôn…), giữ nguyên số bài, số trang, tên Unit/bài học tiếng Anh.
- title: viết hoa, mặc định "BÀI TẬP VỀ NHÀ" trừ khi ghi chú gợi ý khác.
- note: một câu nhắc nhở thân thiện, ngắn (dưới 25 từ).
- Không dùng emoji, không thêm gì ngoài JSON.`;

const FONT = '-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}

function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (let w of words) {
    while (ctx.measureText(w).width > maxW) {
      let k = w.length;
      while (k > 1 && ctx.measureText(w.slice(0, k)).width > maxW) k--;
      if (cur) { lines.push(cur); cur = ""; }
      lines.push(w.slice(0, k)); w = w.slice(k);
    }
    const t = cur ? cur + " " + w : w;
    if (ctx.measureText(t).width <= maxW) cur = t;
    else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

export function drawNotice(canvas, d, themeIdx) {
  const th = THEMES[themeIdx] || THEMES[0];
  const W = 1080, PAD = 60, CARD_X = 50, CARD_W = W - 100;
  const ctx = canvas.getContext("2d");
  const items = (d.items || []).map((s) => s.trim()).filter(Boolean);

  // Thử cỡ chữ từ lớn tới nhỏ cho vừa ảnh (cao tối đa 1920)
  let F = 46, layout;
  for (; F >= 26; F -= 2) {
    layout = measure(F);
    if (layout.H <= 1920) break;
  }
  const H = Math.max(1350, Math.min(1920, layout.H));
  canvas.width = W; canvas.height = H;

  function measure(f) {
    ctx.font = "500 " + f + "px " + FONT;
    const textW = CARD_W - 2 * PAD - 80;
    const itemLines = items.map((s) => wrap(ctx, s, textW));
    const lh = Math.round(f * 1.35);
    let y = 430; // đầu thẻ nội dung
    y += 50;
    const itemY = [];
    itemLines.forEach((ls) => { itemY.push(y); y += ls.length * lh + Math.round(f * 0.7); });
    if (!items.length) y += lh;
    let dueY = 0;
    if (d.due) { y += 10; dueY = y; y += 100; }
    ctx.font = "italic " + Math.round(f * 0.85) + "px " + FONT;
    const noteLines = d.note ? wrap(ctx, d.note, CARD_W - 2 * PAD) : [];
    const noteY = y + 10;
    y += noteLines.length ? noteLines.length * Math.round(f * 0.85 * 1.4) + 30 : 10;
    const cardBottom = y + 20;
    return { f, lh, itemLines, itemY, dueY, noteLines, noteY, cardBottom, H: cardBottom + 170 };
  }

  const L = layout;
  // Nền
  ctx.fillStyle = th.light; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = "#fff";
  ctx.beginPath(); ctx.arc(W - 80, H - 120, 160, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(70, H - 40, 90, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;

  // Đầu ảnh
  const g = ctx.createLinearGradient(0, 0, W, 360);
  g.addColorStop(0, th.main); g.addColorStop(1, th.main2);
  ctx.fillStyle = g; rr(ctx, 40, 40, W - 80, 340, 40); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.12)";
  ctx.beginPath(); ctx.arc(W - 110, 90, 120, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(140, 380, 80, 0, Math.PI * 2); ctx.fill();

  ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  let tSize = 80;
  ctx.font = "800 " + tSize + "px " + FONT;
  const title = (d.title || "BÀI TẬP VỀ NHÀ").toUpperCase();
  while (ctx.measureText(title).width > W - 180 && tSize > 44) { tSize -= 4; ctx.font = "800 " + tSize + "px " + FONT; }
  ctx.fillText(title, W / 2, 170);
  const sub = [d.cls ? "Lớp " + d.cls.replace(/^lớp\s*/i, "") : "", d.date ? "Ngày " + d.date : ""].filter(Boolean).join("   •   ");
  if (sub) { ctx.font = "600 42px " + FONT; ctx.fillStyle = "rgba(255,255,255,.95)"; ctx.fillText(sub, W / 2, 270); }

  // Thẻ nội dung
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.12)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 6;
  ctx.fillStyle = "#fff"; rr(ctx, CARD_X, 430, CARD_W, L.cardBottom - 430, 36); ctx.fill();
  ctx.restore();

  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  const f = L.f;
  if (!items.length) {
    ctx.font = "italic " + f + "px " + FONT; ctx.fillStyle = "#999";
    ctx.fillText("(Chưa có nội dung bài tập)", CARD_X + PAD, 480 + f);
  }
  L.itemLines.forEach((ls, idx) => {
    const y0 = L.itemY[idx];
    const cx = CARD_X + PAD + 26, cy = y0 + f * 0.55;
    ctx.fillStyle = th.main;
    ctx.beginPath(); ctx.arc(cx, cy, 28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#fff"; ctx.font = "800 32px " + FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(String(idx + 1), cx, cy + 1);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#222"; ctx.font = "500 " + f + "px " + FONT;
    ls.forEach((line, k) => ctx.fillText(line, CARD_X + PAD + 80, y0 + f * 0.95 + k * L.lh));
  });

  if (d.due) {
    const y = L.dueY;
    ctx.fillStyle = th.accent; rr(ctx, CARD_X + PAD - 10, y, CARD_W - 2 * PAD + 20, 84, 22); ctx.fill();
    ctx.fillStyle = "#222"; ctx.textBaseline = "middle";
    let s = 40; ctx.font = "700 " + s + "px " + FONT;
    const txt = "Hạn nộp: " + d.due;
    while (ctx.measureText(txt).width > CARD_W - 2 * PAD - 20 && s > 26) { s -= 2; ctx.font = "700 " + s + "px " + FONT; }
    ctx.textAlign = "center"; ctx.fillText(txt, W / 2, y + 43);
    ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  }

  if (L.noteLines.length) {
    const nf = Math.round(f * 0.85);
    ctx.font = "italic " + nf + "px " + FONT; ctx.fillStyle = "#555";
    L.noteLines.forEach((line, k) => ctx.fillText(line, CARD_X + PAD, L.noteY + nf + k * Math.round(nf * 1.4)));
  }

  // Chữ ký
  if (d.sign) {
    ctx.textAlign = "right"; ctx.fillStyle = th.main;
    ctx.font = 'italic 700 54px Georgia,"Times New Roman",serif';
    ctx.fillText(d.sign, W - 80, L.cardBottom + 95);
  }
}
