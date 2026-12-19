import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import JSZip from 'jszip';

const run = promisify(execFile);
const maxBytes = 50 * 1024 * 1024;

export async function convertLegacyFile(bytes, format) {
  const temp = await mkdtemp(join(tmpdir(), 'educourse-extract-'));
  try {
    if (format === 'doc') {
      const windowsOffice = 'C:/Program Files/LibreOffice/program/soffice.exe';
      const office = process.env.EDUCOURSE_SOFFICE || (existsSync(windowsOffice) ? windowsOffice : 'soffice');
      const input = join(temp, 'document.doc');
      await writeFile(input, bytes);
      try {
        await run(office, [
          `-env:UserInstallation=${pathToFileURL(join(temp, 'office-profile')).href}`,
          '--headless', '--nologo', '--nodefault', '--norestore',
          '--convert-to', 'txt:Text (encoded):UTF8', '--outdir', temp, input
        ], { windowsHide: true, timeout: 25_000, maxBuffer: 512 * 1024 });
        const text = await readFile(join(temp, 'document.txt'), 'utf8');
        if (!text.trim()) throw new Error('empty');
        return { mime: 'text/plain; charset=utf-8', bytes: Buffer.from(text) };
      } catch {
        throw new Error('无法读取 DOC，请确认 LibreOffice 可用且文件未损坏或加密');
      }
    }
    if (format !== 'rar') throw new Error('格式不支持');
    const input = join(temp, 'archive.rar');
    await writeFile(input, bytes);
    try {
      let tar = process.env.EDUCOURSE_ARCHIVE_TOOL || (process.platform === 'win32' ? 'tar' : 'bsdtar');
      const list = () => run(tar, ['-tf', input], { windowsHide: true, timeout: 10_000, maxBuffer: 256 * 1024 });
      const { stdout } = await list().catch((failure) => {
        if (failure.code !== 'ENOENT' || tar !== 'bsdtar' || process.env.EDUCOURSE_ARCHIVE_TOOL) throw failure;
        tar = 'tar';
        return list();
      });
      const entries = stdout.split(/\r?\n/).filter((name) => /\.(?:txt|docx?|pdf)$/i.test(name) && !name.startsWith('-') && !/[\x00-\x1f]/.test(name));
      if (!entries.length || entries.length > 30) throw new Error('RAR 中须有 1–30 份文本、文档或 PDF');
      const zip = new JSZip();
      let total = 0;
      for (const [index, name] of entries.entries()) {
        const entry = await run(tar, ['-xOf', input, '--', name], {
          windowsHide: true, timeout: 15_000, maxBuffer: maxBytes - total, encoding: 'buffer'
        });
        total += entry.stdout.length;
        if (total > maxBytes) throw new Error('压缩包展开后的文件超过 50 MB');
        zip.file(`document-${index + 1}.${name.split('.').at(-1)}`, entry.stdout);
      }
      return { mime: 'application/zip', bytes: await zip.generateAsync({ type: 'nodebuffer' }) };
    } catch (failure) {
      if (failure.message.startsWith('RAR 中') || failure.message.startsWith('压缩包展开')) throw failure;
      throw new Error('无法读取 RAR，请确认系统支持 RAR 的 tar 命令且文件未损坏或加密');
    }
  } finally { await rm(temp, { recursive: true, force: true }); }
}
