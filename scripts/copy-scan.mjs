#!/usr/bin/env node
/**
 * 扫描 src/ 中会渲染到页面的文案（JSX 文本、常用展示属性、模板字面量），
 * 确保业务页面不出现内部口径、工程编号与英文枚举。
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(process.cwd(), 'src');
const DISPLAY_ATTRS = new Set(['title', 'sub', 'label', 'placeholder', 'aria-label', 'alt', 'description', 'hint', 'reason', 'impact', 'confirmText', 'meta']);
const FORBIDDEN = [
  /演示系统|演示环境|演示账号|演示密码|演示数据|演示建议|演示时钟|演示项|非生产环境|样机|测试版|Beta/i,
  /演示/,
  /\bMock\b/i,
  /\bAC-\d+/,
  /\bQ-\d+|\bQ-FE-\d+/,
  /条件项|断言|not_run|未校验|声明值|待人工审核/,
  /14 项|16 分|3\+6\+7|评分构成|非演示能力|不计入通过率|目标 40\/路径 4|目标 8:00|主线时长≤25:00/,
  /预置|模拟识别|占位媒体|示例占位|TODO|待接入/,
  /\bvideo\b|\bdoc\b|\bquiz\b|\bhomework\b|\bpublished\b|TIER-LOW|TIER-HIGH|source=preset|trigger=simulated_clock/,
  /非真实\s*3D|2\.5D|Canvas 2D|无 WebGL/,
  /demo:\/\//
];
const ALLOW = new Set([
  'TIER-LOW', 'TIER-HIGH', 'video', 'doc', 'quiz', 'homework', 'published', 'not_run', 'demo' // 仅允许出现在非展示位置；展示位置由属性/JsxText 判定
]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (entry.name === 'test') continue; walk(p, out); }
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(p);
  }
  return out;
}

function lineOf(sf, node) { return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1; }

export function scan() {
  const hits = [];
  for (const file of walk(ROOT)) {
    const text = fs.readFileSync(file, 'utf8');
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    function report(node, value) {
      const clean = value.replace(/\s+/g, ' ').trim();
      if (!clean || ALLOW.has(clean)) return;
      for (const re of FORBIDDEN) {
        if (re.test(clean)) { hits.push({ file: path.relative(process.cwd(), file), line: lineOf(sf, node), word: re.source, text: clean.slice(0, 120) }); break; }
      }
    }
    function visit(node) {
      if (ts.isJsxText(node)) report(node, node.getText(sf));
      if (ts.isJsxAttribute(node) && node.initializer && ts.isStringLiteral(node.initializer) && DISPLAY_ATTRS.has(node.name.getText(sf))) report(node.initializer, node.initializer.text);
      if (ts.isJsxExpression(node) && node.expression && ts.isTemplateExpression(node.expression)) {
        const attr = ts.isJsxAttribute(node.parent) ? node.parent : null;
        const inDisplay = !attr || DISPLAY_ATTRS.has(attr.name.getText(sf));
        const raw = node.expression.head.text + node.expression.templateSpans.map((s) => s.literal.text).join('');
        if (inDisplay && !raw.startsWith('/c/')) report(node.expression, raw);
      }
      if (ts.isJsxExpression(node) && node.expression && ts.isStringLiteral(node.expression)) {
        const parent = node.parent;
        if (ts.isJsxAttribute(parent) && DISPLAY_ATTRS.has(parent.name.getText(sf))) report(node.expression, node.expression.text);
      }
      ts.forEachChild(node, visit);
    }
    visit(sf);
  }
  return hits;
}

const hits = scan();
if (hits.length) {
  for (const h of hits) console.log(`${h.file}:${h.line}: [${h.word}] ${h.text}`);
  console.log(`\n共 ${hits.length} 处禁用词命中`);
  process.exit(1);
}
console.log('文案扫描通过：0 处禁用词命中');
