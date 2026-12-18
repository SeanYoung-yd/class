import { afterEach, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const script = path.resolve(process.cwd(), 'scripts/copy-scan.mjs');
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function scanFixture(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-scan-'));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    const target = path.join(dir, 'src', 'features', name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content);
  }
  let stdout = '';
  try {
    execFileSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
  } catch (error: any) {
    stdout = String(error.stdout ?? '');
  }
  return stdout;
}

describe('全站禁用词与英文枚举扫描', () => {
  it('src 渲染文案与属性 0 命中', () => {
    const out = execFileSync(process.execPath, [script], { encoding: 'utf8' });
    expect(out).toContain('0 处禁用词命中，0 处英文枚举命中');
  });

  it('能识别 option 英文枚举值与数据驱动枚举渲染（防止假阴性）', () => {
    const out = scanFixture({
      'bad.tsx': [
        'export function Bad({ g, ev }: any) {',
        '  return <div>{g.form}<span>{ev.source}</span>',
        '    <select><option value="video_completion">视频完成率</option></select>',
        '  </div>;',
        '}'
      ].join('\n')
    });
    expect(out).toContain('英文枚举:video_completion');
    expect(out).toContain('数据驱动枚举');
    expect(out).toContain('英文枚举/字段名');
  });

  it('能识别 2 字符权重缩写与表达式 option 值', () => {
    const out = scanFixture({
      'weights.tsx': [
        'export function Weights({ m }: any) {',
        '  return <div>T×wT + S×wS + P×wP',
        '    <select><option value={m.key}>本地文件</option></select>',
        '  </div>;',
        '}'
      ].join('\n')
    });
    expect(out).toContain('wT,wS,wP');
    expect(out).toContain('下拉属性值:m.key');
  });

  it('能识别裸 status 字段、非 JSX 错误消息与单独出现的禁用短语', () => {
    const out = scanFixture({
      'hidden.tsx': [
        'export function Hidden({ data }: any) {',
        '  if (!data?.name) throw new Error(\'projectKey 不能为空\');',
        '  return <div><span>{data.status}</span><p>路径 4 块</p></div>;',
        '}'
      ].join('\n')
    });
    expect(out).toContain('数据驱动枚举:data.status');
    expect(out).toContain('英文枚举:projectKey');
    expect(out).toContain('路径 4');
  });
});
