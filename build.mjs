// Gộp src/ thành một file duy nhất web/index.html (để nhúng vào APK/IPA).
import { build } from "esbuild";
import { readFileSync, writeFileSync, mkdirSync } from "fs";

const out = await build({
  entryPoints: ["src/main.js"],
  bundle: true,
  minify: true,
  format: "iife",
  target: ["es2020"],
  write: false,
  legalComments: "none",
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const css = readFileSync("src/style.css", "utf8");
const html = readFileSync("src/index.html", "utf8")
  .replace("/*__CSS__*/", () => css)
  .replace("/*__JS__*/", () => js);
mkdirSync("web", { recursive: true });
writeFileSync("web/index.html", html);
console.log("web/index.html", (html.length / 1024).toFixed(0) + " KB");
