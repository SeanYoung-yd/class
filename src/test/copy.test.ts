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

describe('全站禁用词与英文枚举扫描', () => {
  it('src 渲染文案与属性 0 命中', () => {
    const out = execFileSync(process.execPath, [script], { encoding: 'utf8' });
    expect(out).toContain('0 处禁用词命中，0 处英文枚举命中');
  });

  it('能识别 option 英文枚举值与数据驱动枚举渲染（防止假阴性）', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-scan-'));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, 'src', 'features'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'features', 'bad.tsx'), [
      'export function Bad({ g, ev }: any) {',
      '  return <div>{g.form}<span>{ev.source}</span>',
      '    <select><option value="video_completion">视频完成率</option></select>',
      '  </div>;',
      '}'
    ].join('\n'));
    let stdout = '';
    try {
      execFileSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    } catch (error: any) {
      stdout = String(error.stdout ?? '');
    }
    expect(stdout).toContain('英文枚举:video_completion');
    expect(stdout).toContain('数据驱动枚举');
    expect(stdout).toContain('英文枚举/字段名');
  });
});
