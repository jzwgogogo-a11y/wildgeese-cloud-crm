// 文件长度检查：超过上限就报错退出。规则说明见仓库根目录 AGENTS.md。
// 用法：node scripts/check-file-size.mjs
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// 上限（行数）
export const LIMITS = {
  ".js": 500,
  ".mjs": 500,
  ".css": 500,
  ".html": 900,
};
// HTML 里内嵌的 <script>（无 src）或 <style> 单段最多多少行
export const INLINE_BLOCK_LIMIT = 30;

// 历史超长文件：暂时豁免，但不许比现在更长；要往里加功能，先按功能拆小。
// 拆完把对应行删掉。不要往这里加新文件。
export const LEGACY_MAX = {
  "functions/api/_auth.js": 701,
  "functions/api/_blog.js": 721,
  "functions/api/admin/analytics.js": 623,
};

const SKIP_DIRS = new Set([".git", "node_modules", ".wrangler", "fixtures"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (LIMITS[path.extname(name)]) out.push(p);
  }
  return out;
}

const countLines = text => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

export function checkFileSizes(root = ROOT) {
  const problems = [];
  for (const file of walk(root)) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const text = readFileSync(file, "utf8");
    const lines = countLines(text);
    const limit = LEGACY_MAX[rel] ?? LIMITS[path.extname(file)];
    if (lines > limit) {
      problems.push(LEGACY_MAX[rel]
        ? `${rel}：${lines} 行，超过历史上限 ${limit} 行（历史超长文件不许再变长，先拆再加）`
        : `${rel}：${lines} 行，超过上限 ${limit} 行（先按功能拆成小文件再加功能）`);
    }
    if (path.extname(file) === ".html") {
      const re = /<(script|style)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi;
      let m;
      while ((m = re.exec(text))) {
        if (m[1].toLowerCase() === "script" && /\ssrc=/i.test(m[2] || "")) continue;
        const n = countLines(m[3].replace(/^\n/, ""));
        if (n > INLINE_BLOCK_LIMIT) problems.push(`${rel}：内嵌 <${m[1]}> 有 ${n} 行，超过 ${INLINE_BLOCK_LIMIT} 行，请移到 public/js/ 或 public/css/ 下的单独文件`);
      }
    }
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkFileSizes();
  if (problems.length) {
    console.error("文件长度检查未通过：\n- " + problems.join("\n- "));
    process.exit(1);
  }
  console.log("文件长度检查通过");
}
