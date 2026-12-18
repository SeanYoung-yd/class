import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

describe('全站禁用词扫描', () => {
  it('src 渲染文案 0 命中', () => {
    const script = path.resolve(process.cwd(), 'scripts/copy-scan.mjs');
    const out = execFileSync(process.execPath, [script], { encoding: 'utf8' });
    expect(out).toContain('0 处禁用词命中');
  });
});
