#!/usr/bin/env node
/**
 * 扫描 src/ 中会渲染到页面的文案与属性，确保业务页面不出现内部口径、
 * 工程编号、英文枚举或数据字段名。
 *
 * 覆盖范围：
 * 1) JSX 文本、常用展示属性与模板字面量；
 * 2) option/input 的 value 属性（字符串字面量与表达式值）；
 * 3) 直接渲染的数据驱动枚举成员（status/type/mode/source/event 等）；
 * 4) 形如 snake_case、UPPER_SNAKE、驼峰缩写（含 wT/wS 等 2 字符缩写）的英文标识；
 * 5) 会进入 toast/错误提示的非 JSX 中文消息字符串与模板插值。
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const ROOT = path.resolve(process.cwd(), 'src');
const DISPLAY_ATTRS = new Set(['title', 'sub', 'label', 'placeholder', 'aria-label', 'alt', 'description', 'hint', 'reason', 'impact', 'confirmText', 'meta', 'note']);
const FORBIDDEN = [
  /演示/,
  /\bMock\b/i,
  /\bAC-\d+/,
  /\bQ-\d+|\bQ-FE-\d+/,
  /条件项|断言|not_run|未校验|声明值|待人工审核/,
  /14 项|16 分|3\+6\+7|评分构成|非演示能力|不计入通过率|目标 40|路径 4|目标 8:00|主线时长≤25:00|不可达/,
  /预置|模拟识别|占位媒体|示例占位|TODO|待接入/,
  /\bvideo\b|\bdoc\b|\bquiz\b|\bhomework\b|\bpublished\b|TIER-LOW|TIER-HIGH|source=preset|trigger=simulated_clock/,
  /非真实\s*3D|2\.5D|Canvas 2D|无 WebGL/,
  /demo:\/\//
];
/** 常见业务枚举短值：仅用于展示文本/属性，不用于源码内部判断。 */
const SHORT_ENUM = new Set([
  'single', 'multiple', 'judge', 'tree', 'dirty', 'parsed', 'algorithm', 'final', 'mode', 'diff',
  'published', 'draft', 'queued', 'running', 'succeeded', 'failed', 'pending', 'approved', 'rejected',
  'provided', 'not_applicable', 'open', 'review', 'invite', 'class', 'group', 'individual', 'team',
  'personal', 'quiz', 'match', 'interval', 'random', 'block', 'camera', 'upload', 'local', 'remote',
  'cached', 'hybrid', 'live', 'manual', 'oidc', 'teacher', 'student', 'maintenance', 'course_admin',
  'not_started', 'in_progress', 'completed', 'video', 'doc', 'homework', 'homework_avg', 'quiz_avg',
  'attendance_rate', 'dedup_rate', 'video_completion', 'continue_with_exception', 'STALE_VERSION',
  'WEIGHT_SUM_INVALID', 'EMPTY_SOURCE', 'file', 'url', 'academic', 'tool', 'status', 'error'
]);
const SNAKE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/;
const UPPER_SNAKE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/;
const CAMEL = /^[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*$/;
const KNOWN_CAMEL = new Set(['projectKey', 'symmetricDiff', 'diffDefinition']);
/** 这些数据字段一旦直接渲染，就必须先经中文映射；其他 status/type 字段当前数据本身为中文。 */
const RENDER_FIELDS = new Set(['status', 'state', 'type', 'mode', 'role', 'result', 'form', 'event', 'source', 'expression']);
/** 文献译文原文是内容字段，不是枚举；仅放行这一处。 */
const ALLOW_MEMBER = new Set(['t.source']);
/** 中文消息模板中不得直接插值的内部字段。 */
const INTERNAL_INTERP = new Set(['type', 'status', 'mode', 'source', 'key', 'role', 'form', 'event', 'result', 'state', 'reviewStatus']);
/** option 表达式值中常见的内部枚举字段；显示名、业务 ID 不在其中。 */
const UNSAFE_OPTION_PROPS = new Set(['key', 'value', 'status', 'type', 'mode', 'state', 'source', 'form', 'role', 'code']);

function isEnglishEnumToken(token) {
  if (!token || token.length > 40) return false;
  // wT / wS / wP 这类 2 字符驼峰缩写也是内部符号，不能因为长度短而漏检。
  if (token.length >= 2 && CAMEL.test(token)) return true;
  if (token.length < 3) return false;
  if (SHORT_ENUM.has(token)) return true;
  if (SNAKE.test(token) || UPPER_SNAKE.test(token)) return true;
  return KNOWN_CAMEL.has(token);
}

function enumTokensIn(value) {
  return (value.match(/[A-Za-z][A-Za-z0-9_]*/g) ?? []).filter(isEnglishEnumToken);
}

const HAS_CJK = /[\u4e00-\u9fa5]/;

/** 只把像用户消息的字符串纳入非 JSX 扫描，避免把 SVG/URL 标记误判为文案。 */
function isMessageLike(text) {
  return HAS_CJK.test(text) && text.length <= 240 && !/[<>]/.test(text) && !/https?:\/\//.test(text) && !text.startsWith('data:');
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

/** 判断表达式是否直接作为 JSX 子节点渲染（而不是组件属性/React key）。 */
function isRenderedChild(node) {
  const p = node.parent;
  return ts.isJsxElement(p) || ts.isJsxFragment(p);
}

export function scan() {
  const hits = [];
  const seen = new Set();
  for (const file of walk(ROOT)) {
    const text = fs.readFileSync(file, 'utf8');
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    function report(node, value, category = '英文枚举', force = false) {
      const clean = value.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      const line = lineOf(sf, node);
      const add = (kind, word) => {
        const key = `${file}:${line}:${kind}:${word}`;
        if (seen.has(key)) return;
        seen.add(key);
        hits.push({ file: path.relative(process.cwd(), file), line, kind, word, text: clean.slice(0, 120) });
      };
      for (const re of FORBIDDEN) {
        if (re.test(clean)) { add('禁用词', re.source); return; }
      }
      const withoutUrls = clean.replace(/https?:\/\/\S+/g, ' ');
      const tokens = enumTokensIn(withoutUrls);
      if (force) add(category, clean);
      else if (tokens.length) add(category, tokens.join(','));
    }
    /** 扫描会进入页面提示的中文普通字符串。 */
    function reportMessage(node, value) {
      if (!isMessageLike(value)) return;
      report(node, value, '英文枚举');
    }
    function visit(node) {
      if (ts.isJsxText(node)) report(node, node.getText(sf));
      if (ts.isJsxAttribute(node) && node.initializer) {
        const attr = node.name.getText(sf);
        if (ts.isStringLiteral(node.initializer) && (DISPLAY_ATTRS.has(attr) || attr === 'value')) report(node.initializer, node.initializer.text);
        if (ts.isJsxExpression(node.initializer) && node.initializer.expression && ts.isStringLiteral(node.initializer.expression) && (DISPLAY_ATTRS.has(attr) || attr === 'value')) report(node.initializer.expression, node.initializer.expression.text);
        // <option value={m.key}> 这类表达式值也要检查；显示名/业务 ID（.name/.id/.label）放行。
        const ownerTag = ts.isJsxAttributes(node.parent) && ts.isJsxOpeningElement(node.parent.parent) ? node.parent.parent.tagName.getText(sf) : '';
        if (attr === 'value' && ownerTag === 'option' && ts.isJsxExpression(node.initializer) && node.initializer.expression && ts.isPropertyAccessExpression(node.initializer.expression)) {
          const prop = node.initializer.expression.name.getText(sf);
          if (UNSAFE_OPTION_PROPS.has(prop)) report(node.initializer.expression, node.initializer.expression.getText(sf), '下拉属性值', true);
        }
      }
      if (ts.isJsxExpression(node) && node.expression && ts.isTemplateExpression(node.expression)) {
        const attr = ts.isJsxAttribute(node.parent) ? node.parent : null;
        const attrName = attr?.name.getText(sf);
        const inDisplay = !attr || DISPLAY_ATTRS.has(attrName) || attrName === 'value';
        const raw = node.expression.head.text + node.expression.templateSpans.map((s) => s.literal.text).join('');
        if (inDisplay && !raw.startsWith('/')) report(node.expression, raw);
      }
      if (ts.isJsxExpression(node) && node.expression && ts.isStringLiteral(node.expression)) {
        const parent = node.parent;
        if (ts.isJsxAttribute(parent) && (DISPLAY_ATTRS.has(parent.name.getText(sf)) || parent.name.getText(sf) === 'value')) report(node.expression, node.expression.text);
      }
      // 裸字段直接作为 JSX 子节点渲染：{q.data?.academic?.status}、{d.type} 等。
      if (ts.isJsxExpression(node) && node.expression && isRenderedChild(node)) {
        const exp = node.expression;
        if (ts.isPropertyAccessExpression(exp)) {
          const field = exp.name.getText(sf);
          if (RENDER_FIELDS.has(field) && !ALLOW_MEMBER.has(exp.getText(sf))) {
            report(node, exp.getText(sf), '数据驱动枚举', true);
          }
        } else if (ts.isIdentifier(exp) && RENDER_FIELDS.has(exp.text)) {
          report(node, exp.text, '数据驱动枚举', true);
        }
      }
      // 非 JSX 中文消息（错误提示、toast、接口说明）同样不允许内部字段与禁用词。
      if (ts.isStringLiteral(node)) reportMessage(node, node.text);
      if (ts.isNoSubstitutionTemplateLiteral(node)) reportMessage(node, node.text);
      if (ts.isTemplateExpression(node)) {
        const literalText = node.head.text + node.templateSpans.map((s) => s.literal.text).join('');
        reportMessage(node, literalText);
        if (isMessageLike(literalText)) {
          for (const span of node.templateSpans) {
            const exp = span.expression;
            // 仅检查直接插入的内部字段变量；res.status 这类数值/业务属性不在此列。
            if (ts.isIdentifier(exp) && INTERNAL_INTERP.has(exp.text)) report(span.expression, `消息插值 ${exp.text}`, '消息字段插值', true);
          }
        }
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
