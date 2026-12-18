#!/usr/bin/env node
/**
 * 扫描 src/ 中会渲染到页面的文案与属性，确保业务页面不出现内部口径、
 * 工程编号、英文枚举或数据字段名。
 *
 * 覆盖范围：
 * 1) JSX 文本、常用展示属性与模板字面量；
 * 2) option/input 的 value 属性（含表达式中的字符串字面量）；
 * 3) 直接渲染的数据驱动枚举成员（如 {record.event}、{graph.form}）；
 * 4) 形如 snake_case、UPPER_SNAKE、已知 camelCase 字段名的英文标识。
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(process.cwd(), 'src');
const DISPLAY_ATTRS = new Set(['title', 'sub', 'label', 'placeholder', 'aria-label', 'alt', 'description', 'hint', 'reason', 'impact', 'confirmText', 'meta', 'note']);
const VALUE_ATTRS = new Set(['value']);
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

/** 常见业务枚举短值：仅用于展示文本/属性，不用于源码内部判断。 */
const SHORT_ENUM = new Set([
  'single', 'multiple', 'judge', 'tree', 'dirty', 'parsed', 'algorithm', 'final', 'mode', 'diff',
  'published', 'draft', 'queued', 'running', 'succeeded', 'failed', 'pending', 'approved', 'rejected',
  'provided', 'not_applicable', 'open', 'review', 'invite', 'class', 'group', 'individual', 'team',
  'personal', 'quiz', 'match', 'interval', 'random', 'block', 'camera', 'upload', 'local', 'remote',
  'cached', 'hybrid', 'live', 'manual', 'oidc', 'teacher', 'student', 'maintenance', 'course_admin',
  'not_started', 'in_progress', 'completed', 'video', 'doc', 'homework', 'homework_avg', 'quiz_avg',
  'attendance_rate', 'dedup_rate', 'video_completion', 'continue_with_exception', 'STALE_VERSION',
  'WEIGHT_SUM_INVALID', 'EMPTY_SOURCE'
]);
const SNAKE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;
const UPPER_SNAKE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/;
const KNOWN_CAMEL = new Set(['projectKey', 'symmetricDiff', 'diffDefinition']);
/** 这些数据字段一旦直接渲染，就必须先经中文映射；其他 status/type 字段当前数据本身为中文。 */
const ENUM_MEMBER_FIELDS = new Set(['event', 'form', 'source', 'expression']);
/** 文献译文原文是内容字段，不是枚举；仅放行这一处。 */
const ALLOW_MEMBER = new Set(['t.source']);

function isEnglishEnumToken(token) {
  if (!token || token.length < 3 || token.length > 40) return false;
  if (SHORT_ENUM.has(token)) return true;
  if (SNAKE.test(token) || UPPER_SNAKE.test(token)) return true;
  return KNOWN_CAMEL.has(token);
}

function enumTokensIn(value) {
  return (value.match(/[A-Za-z][A-Za-z0-9_]*/g) ?? []).filter(isEnglishEnumToken);
}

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
    function report(node, value, category = '英文枚举') {
      const clean = value.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      if (ALLOW.has(clean)) return;
      for (const re of FORBIDDEN) {
        if (re.test(clean)) { hits.push({ file: path.relative(process.cwd(), file), line: lineOf(sf, node), kind: '禁用词', word: re.source, text: clean.slice(0, 120) }); return; }
      }
      const withoutUrls = clean.replace(/https?:\/\/\S+/g, ' ');
      const tokens = enumTokensIn(withoutUrls);
      if (tokens.length) hits.push({ file: path.relative(process.cwd(), file), line: lineOf(sf, node), kind: category, word: tokens.join(','), text: clean.slice(0, 120) });
    }
    function visit(node) {
      if (ts.isJsxText(node)) report(node, node.getText(sf));
      if (ts.isJsxAttribute(node) && node.initializer) {
        const attr = node.name.getText(sf);
        if (ts.isStringLiteral(node.initializer) && (DISPLAY_ATTRS.has(attr) || VALUE_ATTRS.has(attr))) report(node.initializer, node.initializer.text);
        if (ts.isJsxExpression(node.initializer) && node.initializer.expression && ts.isStringLiteral(node.initializer.expression) && (DISPLAY_ATTRS.has(attr) || VALUE_ATTRS.has(attr))) report(node.initializer.expression, node.initializer.expression.text);
      }
      if (ts.isJsxExpression(node) && node.expression && ts.isTemplateExpression(node.expression)) {
        const attr = ts.isJsxAttribute(node.parent) ? node.parent : null;
        const attrName = attr?.name.getText(sf);
        const inDisplay = !attr || DISPLAY_ATTRS.has(attrName) || VALUE_ATTRS.has(attrName);
        const raw = node.expression.head.text + node.expression.templateSpans.map((s) => s.literal.text).join('');
        if (inDisplay && !raw.startsWith('/')) report(node.expression, raw);
      }
      if (ts.isJsxExpression(node) && node.expression && ts.isStringLiteral(node.expression)) {
        const parent = node.parent;
        if (ts.isJsxAttribute(parent) && (DISPLAY_ATTRS.has(parent.name.getText(sf)) || VALUE_ATTRS.has(parent.name.getText(sf)))) report(node.expression, node.expression.text);
      }
      if (ts.isJsxExpression(node) && node.expression && ts.isPropertyAccessExpression(node.expression)) {
        const field = node.expression.name.getText(sf);
        if (ENUM_MEMBER_FIELDS.has(field) && !ALLOW_MEMBER.has(node.expression.getText(sf))) hits.push({ file: path.relative(process.cwd(), file), line: lineOf(sf, node), kind: '数据驱动枚举', word: field, text: node.expression.getText(sf).slice(0, 120) });
      }
      ts.forEachChild(node, visit);
    }
    visit(sf);
  }
  return hits;
}

const hits = scan();
if (hits.length) {
  for (const h of hits) console.log(`${h.file}:${h.line}: [${h.kind}:${h.word}] ${h.text}`);
  const forbidden = hits.filter((h) => h.kind === '禁用词').length;
  const enums = hits.length - forbidden;
  console.log(`\n共 ${hits.length} 处命中（禁用词 ${forbidden} 处，英文枚举/字段名 ${enums} 处）`);
  process.exit(1);
}
console.log('文案扫描通过：0 处禁用词命中，0 处英文枚举命中');
