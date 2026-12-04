// Soạn đề: định dạng chữ đơn giản -> xem trước HTML và file Word (.docx).
import {
  Document, Packer, Paragraph, TextRun, Tab, TabStopType, AlignmentType, PageBreak,
  Table, TableRow, TableCell, WidthType, BorderStyle,
} from "docx";
import { esc } from "./md.js";

export const EXAM_SYSTEM = `Bạn là giáo viên tiếng Anh THCS giàu kinh nghiệm ở Việt Nam, soạn đề theo chương trình Global Success (Tiếng Anh 6–9).
Nhiệm vụ: soạn đề ĐÚNG theo mô tả của giáo viên (số câu, dạng bài, Unit, mức độ, thời gian). Tiếng Anh phải chuẩn, mỗi câu trắc nghiệm chỉ có MỘT đáp án đúng.
Quy ước chuyên môn:
- Không dùng "whom" (chương trình mới không có), dùng "who" cho cả chủ ngữ và tân ngữ.
- Bài quá khứ đơn/quá khứ tiếp diễn: dùng "when + quá khứ đơn" và "while + quá khứ tiếp diễn"; không viết câu "when + quá khứ tiếp diễn".

CHỈ trả về nội dung đề theo đúng định dạng sau, không giải thích, không dùng \`\`\`:
# TIÊU ĐỀ ĐỀ THI            (dòng tiêu đề, căn giữa, in đậm; có thể có 2 dòng #)
:: dòng căn giữa             (VD: Thời gian làm bài: 45 phút)
## I. TÊN PHẦN / Exercise   (tiêu đề phần, in đậm; kèm yêu cầu, VD: Choose the best answer A, B, C or D.)
### tiêu đề nhỏ              (đậm nghiêng)
1. Nội dung câu hỏi …       (đánh số câu liên tục trong toàn đề)
A. …   B. …   C. …   D. …   (các phương án viết trên MỘT dòng ngay dưới câu hỏi)
**chữ đậm**, *chữ nghiêng*, <u>phần gạch chân</u> (dùng cho bài phát âm/trọng âm)
| ô 1 | ô 2 | ô 3 |          (bảng, VD khung từ cho sẵn)
Chỗ trống viết bằng ______ ; dòng để viết dùng ……………………………………
---PAGE---                   (ngắt sang trang mới)`;

export function examUserPrompt(desc, withKey) {
  return "Mô tả đề của giáo viên:\n" + desc.trim() + "\n\n" +
    (withKey
      ? "Sau phần đề, viết dòng ---PAGE--- rồi \"# ĐÁP ÁN\" và liệt kê đáp án gọn (VD: 1. B   2. C …; câu tự luận ghi đáp án gợi ý)."
      : "Không kèm đáp án.");
}

export function cleanExam(t) {
  return String(t).replace(/^\s*```[a-z]*\s*$/gim, "").replace(/\n{3,}/g, "\n\n").trim();
}

// ---------- Phân tích ----------
const OPT_START = /^\s*\(?([A-H])[.)]\s+\S/;

export function parseExam(text) {
  const lines = String(text).replace(/\r/g, "").split("\n");
  const blocks = [];
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const l = raw.trim();
    if (!l) continue;
    if (/^-{3,}\s*(PAGE)?\s*-*$/i.test(l)) { blocks.push({ t: "page" }); continue; }
    let m;
    if ((m = l.match(/^#\s+(.*)$/))) { blocks.push({ t: "title", s: m[1] }); continue; }
    if ((m = l.match(/^##\s+(.*)$/))) { blocks.push({ t: "h2", s: m[1] }); continue; }
    if ((m = l.match(/^#{3,6}\s+(.*)$/))) { blocks.push({ t: "h3", s: m[1] }); continue; }
    if ((m = l.match(/^::\s*(.*)$/))) { blocks.push({ t: "center", s: m[1] }); continue; }
    if (/^\|.*\|$/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\|.*\|$/.test(lines[i].trim())) {
        const r = lines[i].trim().slice(1, -1).split("|").map((c) => c.trim());
        i++;
        if (r.every((c) => /^:?-{2,}:?$/.test(c))) continue;
        rows.push(r);
      }
      i--;
      if (rows.length) blocks.push({ t: "table", rows });
      continue;
    }
    if ((m = l.match(/^(\d+[.)])\s+(\(?A[.)]\s+.*)$/)) && /\s\(?B[.)]\s/.test(m[2])) {
      blocks.push({ t: "opts", lead: m[1], items: m[2].split(/\s+(?=\(?[B-H][.)]\s)/).map((x) => x.trim()) });
      continue;
    }
    if ((m = l.match(OPT_START))) {
      const parts = l.split(/\s+(?=\(?[B-H][.)]\s)/).map((s) => s.trim());
      const prev = blocks[blocks.length - 1];
      const letter = m[1];
      if (letter !== "A" && prev && prev.t === "opts" &&
          prev.items[prev.items.length - 1][0] === String.fromCharCode(letter.charCodeAt(0) - 1)) {
        prev.items.push(...parts);
      } else if (letter === "A") {
        blocks.push({ t: "opts", items: parts });
      } else {
        blocks.push({ t: "p", s: l });
      }
      continue;
    }
    blocks.push({ t: "p", s: l });
  }
  return blocks;
}

function plainLen(s) { return s.replace(/\*\*|\*|<\/?u>/g, "").length; }
function perLine(items) {
  const max = Math.max(...items.map(plainLen));
  if (items.length >= 3 && max <= 22) return Math.min(4, items.length);
  if (max <= 44) return 2;
  return 1;
}

// Tách định dạng trong dòng: **đậm**, *nghiêng*, <u>gạch chân</u>
export function inlineRuns(s) {
  const out = [];
  const re = /\*\*([^*]+)\*\*|<u>(.+?)<\/u>|\*(?=\S)([^*\n]+?)\*/g;
  let last = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ text: s.slice(last, m.index) });
    if (m[1] != null) out.push({ text: m[1], b: true });
    else if (m[2] != null) out.push({ text: m[2], u: true });
    else out.push({ text: m[3], i: true });
    last = re.lastIndex;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  return out;
}

// ---------- Xem trước ----------
function inlineHtml(s) {
  return inlineRuns(s).map((r) => {
    let h = esc(r.text);
    if (r.b) h = "<b>" + h + "</b>";
    if (r.i) h = "<i>" + h + "</i>";
    if (r.u) h = "<u>" + h + "</u>";
    return h;
  }).join("");
}

export function addHeader(blocks, opts) {
  const out = blocks.slice();
  let k = 0;
  while (k < out.length && (out[k].t === "title" || out[k].t === "center")) k++;
  if (opts.nameLine) out.splice(k, 0, { t: "name" });
  if (opts.school) out.unshift({ t: "school", s: opts.school });
  return out;
}

export function previewHtml(blocks) {
  return blocks.map((b) => {
    switch (b.t) {
      case "school": return '<p><b>' + esc(b.s) + "</b></p>";
      case "title": return '<div class="t">' + inlineHtml(b.s) + "</div>";
      case "center": return '<div class="c">' + inlineHtml(b.s) + "</div>";
      case "name": return "<p>Họ và tên: ……………………………… Lớp: ………</p>";
      case "h2": return '<div class="h2">' + inlineHtml(b.s) + "</div>";
      case "h3": return '<div class="h3">' + inlineHtml(b.s) + "</div>";
      case "page": return '<div class="pb">— sang trang mới —</div>';
      case "table": return "<table>" + b.rows.map((r) => "<tr>" + r.map((c) => "<td>" + inlineHtml(c) + "</td>").join("") + "</tr>").join("") + "</table>";
      case "opts": {
        const n = perLine(b.items), w = (100 / n).toFixed(2) + "%";
        return '<div class="opt">' + (b.lead ? '<span style="width:100%;margin-left:-14px">' + esc(b.lead) + "</span>" : "") + b.items.map((it) => '<span style="width:' + w + '">' + inlineHtml(it) + "</span>").join("") + "</div>";
      }
      default: return "<p>" + inlineHtml(b.s) + "</p>";
    }
  }).join("");
}

// ---------- Word ----------
const TEXT_W = 11906 - 2 * 1134; // A4, lề 2 cm

function runs(s, extra) {
  return inlineRuns(s).map((r) => new TextRun(Object.assign({
    text: r.text, bold: r.b || undefined, italics: r.i || undefined, underline: r.u ? {} : undefined,
  }, extra || {})));
}

export async function buildDocx(blocks, fontSize) {
  const sz = fontSize * 2;
  const children = [];
  const sp = { after: 60, line: 276 };
  for (const b of blocks) {
    switch (b.t) {
      case "school":
        children.push(new Paragraph({ spacing: sp, children: [new TextRun({ text: b.s, bold: true })] })); break;
      case "title":
        children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 60, after: 60 }, children: runs(b.s, { bold: true, size: sz + 4 }) })); break;
      case "center":
        children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: sp, children: runs(b.s, { italics: true }) })); break;
      case "name":
        children.push(new Paragraph({ spacing: { before: 120, after: 120 }, children: [new TextRun("Họ và tên: …………………………………………………………   Lớp: ……………")] })); break;
      case "h2":
        children.push(new Paragraph({ spacing: { before: 200, after: 80 }, keepNext: true, children: runs(b.s, { bold: true }) })); break;
      case "h3":
        children.push(new Paragraph({ spacing: { before: 120, after: 60 }, keepNext: true, children: runs(b.s, { bold: true, italics: true }) })); break;
      case "page":
        children.push(new Paragraph({ children: [new PageBreak()] })); break;
      case "table": {
        const cols = Math.max(...b.rows.map((r) => r.length));
        const cw = Math.floor(TEXT_W / cols);
        const border = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
        children.push(new Table({
          width: { size: cw * cols, type: WidthType.DXA },
          columnWidths: Array(cols).fill(cw),
          rows: b.rows.map((r) => new TableRow({
            children: Array.from({ length: cols }, (_, ci) => new TableCell({
              width: { size: cw, type: WidthType.DXA },
              borders: { top: border, bottom: border, left: border, right: border },
              margins: { top: 40, bottom: 40, left: 80, right: 80 },
              children: [new Paragraph({ children: runs(r[ci] || "") })],
            })),
          })),
        }));
        children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
        break;
      }
      case "opts": {
        const n = perLine(b.items);
        const indent = 284;
        const step = Math.floor((TEXT_W - indent) / n);
        const stops = [];
        for (let k = 1; k < n; k++) stops.push({ type: TabStopType.LEFT, position: indent + step * k });
        for (let k = 0; k < b.items.length; k += n) {
          const row = b.items.slice(k, k + n);
          const ch = [];
          if (b.lead && k === 0) ch.push(new TextRun(b.lead), new TextRun({ children: [new Tab()] }));
          row.forEach((it, idx) => {
            if (idx > 0) ch.push(new TextRun({ children: [new Tab()] }));
            ch.push(...runs(it));
          });
          children.push(new Paragraph({ indent: b.lead && k === 0 ? { left: indent, hanging: indent } : { left: indent }, tabStops: stops, spacing: { after: 40, line: 276 }, children: ch }));
        }
        break;
      }
      default:
        children.push(new Paragraph({ spacing: sp, children: runs(b.s) }));
    }
  }
  const doc = new Document({
    creator: "AI Miss Huyền",
    styles: { default: { document: { run: { font: "Times New Roman", size: sz } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
      children,
    }],
  });
  return Packer.toBase64String(doc);
}
