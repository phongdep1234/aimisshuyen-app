// Markdown rút gọn cho câu trả lời trong Hỏi đáp.
export function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function inline(s) {
  s = esc(s);
  const codes = [];
  s = s.replace(/`([^`]+)`/g, (m, c) => { codes.push(c); return "\u0000" + (codes.length - 1) + "\u0000"; });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[^*\w])\*(?=\S)([^*\n]+?)\*/g, "$1<i>$2</i>")
    .replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/g, "<u>$1</u>");
  return s.replace(/\u0000(\d+)\u0000/g, (m, i) => "<code>" + codes[+i] + "</code>");
}

export function renderMarkdown(text) {
  const lines = String(text).replace(/\r/g, "").split("\n");
  let html = "", i = 0;
  while (i < lines.length) {
    let l = lines[i];
    if (/^\s*```/.test(l)) {
      const buf = []; i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      html += "<pre><code>" + esc(buf.join("\n")) + "</code></pre>";
      continue;
    }
    if (/^\s*$/.test(l)) { i++; continue; }
    let m;
    if ((m = l.match(/^\s*(#{1,6})\s+(.*)$/))) { html += "<h4>" + inline(m[2]) + "</h4>"; i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const r = lines[i++].trim().slice(1, -1).split("|").map((c) => c.trim());
        if (r.every((c) => /^:?-{2,}:?$/.test(c))) continue;
        rows.push(r);
      }
      html += "<table>" + rows.map((r, ri) => "<tr>" + r.map((c) => (ri === 0 ? "<th>" : "<td>") + inline(c) + (ri === 0 ? "</th>" : "</td>")).join("") + "</tr>").join("") + "</table>";
      continue;
    }
    if (/^\s*([-*•+])\s+/.test(l)) {
      html += "<ul>";
      while (i < lines.length && /^\s*([-*•+])\s+/.test(lines[i])) html += "<li>" + inline(lines[i++].replace(/^\s*([-*•+])\s+/, "")) + "</li>";
      html += "</ul>"; continue;
    }
    if (/^\s*\d+[.)]\s+/.test(l)) {
      const start = parseInt(l, 10) || 1;
      html += '<ol start="' + start + '">';
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) html += "<li>" + inline(lines[i++].replace(/^\s*\d+[.)]\s+/, "")) + "</li>";
      html += "</ol>"; continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^\s*(```|#{1,6}\s|\||[-*•+]\s|\d+[.)]\s)/.test(lines[i])) para.push(inline(lines[i++]));
    if (!para.length) para.push(inline(lines[i++]));
    html += "<p>" + para.join("<br>") + "</p>";
  }
  return html;
}
