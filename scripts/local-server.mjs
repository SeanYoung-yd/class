import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertLegacyFile } from './extract-legacy.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dotenv = resolve(root, '.env.local');
if (existsSync(dotenv)) process.loadEnvFile(dotenv);
const dist = resolve(root, 'dist');
const previousAssets = process.env.EDUCOURSE_PREVIOUS_DIST
  ? resolve(process.env.EDUCOURSE_PREVIOUS_DIST, 'assets')
  : null;
const routerFile = resolve(root, 'dist-server', 'router.js');
if (!existsSync(routerFile) || !existsSync(resolve(dist, 'index.html'))) {
  process.exitCode = 1;
  console.error('请先运行 npm run build:local。');
} else {
  await start();
}

async function start() {
  const dataDir = resolve(process.env.EDUCOURSE_DATA_DIR || resolve(root, '.educourse-data'));
  const storageFile = resolve(dataDir, 'storage.json');
  mkdirSync(dataDir, { recursive: true });
  const mediaDir = resolve(dataDir, 'media');
  mkdirSync(mediaDir, { recursive: true });
  const values = existsSync(storageFile) ? JSON.parse(readFileSync(storageFile, 'utf8')) : {};
  const storage = new Map(Object.entries(values));
  const persist = () => {
    const temporary = storageFile + '.tmp';
    writeFileSync(temporary, JSON.stringify(Object.fromEntries(storage)), { mode: 0o600 });
    renameSync(temporary, storageFile);
  };
  const updateStoredValue = (key, value) => {
    const previous = storage.get(key);
    if (value === undefined) storage.delete(key);
    else storage.set(key, value);
    try { persist(); }
    catch (error) {
      if (previous === undefined) storage.delete(key);
      else storage.set(key, previous);
      throw error;
    }
  };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => updateStoredValue(key, String(value)),
      removeItem: (key) => updateStoredValue(key, undefined)
    }
  });

  const { mockRequest, requirePersistentExamStorage } = await import('../dist-server/router.js');
  requirePersistentExamStorage?.();
  const sessionFile = resolve(dataDir, 'sessions.json');
  const sessions = new Map(Object.entries(existsSync(sessionFile) ? JSON.parse(readFileSync(sessionFile, 'utf8')) : {}));
  function persistSessions() {
    const temporary = sessionFile + '.tmp';
    writeFileSync(temporary, JSON.stringify(Object.fromEntries(sessions)), { mode: 0o600 });
    renameSync(temporary, sessionFile);
  }
  const types = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.wav': 'audio/wav', '.pdf': 'application/pdf',
    '.wasm': 'application/wasm', '.vtt': 'text/vtt; charset=utf-8'
  };
  const host = process.env.EDUCOURSE_HOST || '127.0.0.1';
  const port = Number(process.env.EDUCOURSE_PORT || 8095);
  const key = process.env.EDUCOURSE_TLS_KEY;
  const cert = process.env.EDUCOURSE_TLS_CERT;
  const handler = async (req, res) => {
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'same-origin');
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        const path = url.pathname.slice(4);
        const token = req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
        const tokenId = token ? sessionDigest(token) : undefined;
        const candidate = tokenId ? sessions.get(tokenId) : undefined;
        const session = candidate && Date.parse(candidate.expiresAt) > Date.now() ? candidate : null;
        if (candidate && !session) {
          sessions.delete(tokenId);
          persistSessions();
        }
        const method = req.method ?? 'GET';
        if (path === '/files/extract' && method === 'POST') {
          if (!session || session.role === 'student') return json(res, 403, error(403, 'FORBIDDEN', '需要教师角色'));
          const format = url.searchParams.get('format');
          if (format !== 'doc' && format !== 'rar') return json(res, 422, error(422, 'VALIDATION_FAILED', '请选择 DOC 或 RAR 文件'));
          const bytes = await readBody(req, 50 * 1024 * 1024);
          try {
            const converted = await convertLegacyFile(bytes, format);
            res.setHeader('Content-Type', converted.mime);
            res.setHeader('Cache-Control', 'no-store');
            return res.end(converted.bytes);
          } catch (failure) {
            return json(res, 422, error(422, 'VALIDATION_FAILED', failure.message));
          }
        }
        if (path === '/files/media') {
          if (!session) return json(res, 401, error(401, 'AUTH_REQUIRED', '请先登录'));
          const key = url.searchParams.get('key') ?? '';
          if (!/^[A-Za-z0-9_./:-]{1,260}$/.test(key)) return json(res, 422, error(422, 'VALIDATION_FAILED', '素材编号无效'));
          if (key.startsWith('model/') && !session.courseIds.includes(key.split('/')[1])) {
            return json(res, 404, error(404, 'NOT_FOUND', '素材文件不存在'));
          }
          if (key.startsWith('portal/')) {
            const [, courseId, mediaId, kind] = key.split('/');
            if (!session.courseIds.includes(courseId) || !/^[\da-f-]{36}$/.test(mediaId ?? '') || !['cover', 'promo'].includes(kind) || key !== `portal/${courseId}/${mediaId}/${kind}`) {
              return json(res, 404, error(404, 'NOT_FOUND', '素材文件不存在'));
            }
            if (session.role === 'student') {
              const portal = await mockRequest('GET', `/courses/${courseId}/portal`, undefined, {}, session);
              if (portal?.data?.[kind === 'cover' ? 'coverImage' : 'promo'] !== key) {
                return json(res, 404, error(404, 'NOT_FOUND', '素材文件不存在'));
              }
            }
          }
          const file = resolve(mediaDir, createHash('sha256').update(key).digest('hex'));
          if (method === 'PUT' && (session.role === 'teacher' || session.role === 'maintenance')) {
            const mime = String(req.headers['content-type'] ?? 'application/octet-stream');
            const isPortalMedia = key.startsWith('portal/');
            const portalTypes = key.endsWith('/cover') ? ['image/png'] : ['video/mp4', 'video/webm'];
            if (isPortalMedia && !portalTypes.includes(mime)) return json(res, 422, error(422, 'VALIDATION_FAILED', '课程素材格式不正确'));
            const bytes = await readBody(req, (isPortalMedia ? 20 : 100) * 1024 * 1024);
            if (isPortalMedia && !bytes.length) return json(res, 422, error(422, 'VALIDATION_FAILED', '课程素材为空'));
            const size = Buffer.alloc(4);
            const contentType = Buffer.from(mime.slice(0, 300));
            size.writeUInt32BE(contentType.length);
            const temporary = file + randomBytes(6).toString('hex') + '.tmp';
            await writeFile(temporary, Buffer.concat([size, contentType, bytes]), { mode: 0o600 });
            renameSync(temporary, file);
            return json(res, 201, { data: { storageKey: key } });
          }
          if (method === 'GET' && (!key.startsWith('chain/') || session.role !== 'student')) {
            const stored = await readFile(file).catch(() => null);
            if (!stored) return json(res, 404, error(404, 'NOT_FOUND', '素材文件不存在'));
            const size = stored.readUInt32BE(0);
            res.setHeader('Content-Type', stored.subarray(4, size + 4).toString());
            res.setHeader('Content-Disposition', 'attachment');
            res.setHeader('Cache-Control', 'no-store');
            return res.end(stored.subarray(size + 4));
          }
          return json(res, 403, error(403, 'FORBIDDEN', '当前角色无素材操作权限'));
        }
        const body = method === 'GET' || method === 'HEAD' ? undefined : await jsonBody(req);
        if (method === 'PUT' && /^\/courses\/[^/]+\/portal$/.test(path) && (session?.role === 'teacher' || session?.role === 'maintenance')) {
          const refs = [body?.coverImage, body?.promo].filter((key) => typeof key === 'string' && key.startsWith('portal/'));
          if (refs.some((key) => !existsSync(resolve(mediaDir, createHash('sha256').update(key).digest('hex'))))) {
            return json(res, 422, error(422, 'VALIDATION_FAILED', '课程素材文件尚未完整保存'));
          }
        }
        const ip = req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '';
        if (path === '/auth/maintenance' && method === 'POST') {
          if (!session || (session.role !== 'teacher' && session.role !== 'maintenance')) {
            return json(res, 403, error(403, 'FORBIDDEN', '需要教师角色'));
          }
          session.role = body?.enabled === true ? 'maintenance' : 'teacher';
          persistSessions();
          return json(res, 200, { data: { ...session, token } });
        }
        const result = await mockRequest(method, path, body, Object.fromEntries(url.searchParams), session, req.headers['idempotency-key'], ip);
        if (result?.error) return json(res, result.error.status, result);
        if (path === '/auth/login' && result?.data && method === 'POST') {
          for (const [id, user] of sessions) if (Date.parse(user.expiresAt) <= Date.now()) sessions.delete(id);
          const id = randomBytes(32).toString('hex');
          sessions.set(sessionDigest(id), result.data);
          persistSessions();
          return json(res, 200, { data: { ...result.data, token: id } });
        }
        if (path === '/auth/logout' && tokenId && method === 'POST' && sessions.delete(tokenId)) persistSessions();
        return json(res, 200, result);
      }
      if (!['GET', 'HEAD'].includes(req.method)) return json(res, 405, error(405, 'METHOD_NOT_ALLOWED', '请求方式不支持'));
      const resource = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      const isAsset = resource.startsWith('/assets/');
      let path = resolve(dist, '.' + resource);
      if (!path.startsWith(dist + sep)) return json(res, 404, error(404, 'NOT_FOUND', '文件不存在'));
      if (isAsset && !path.startsWith(resolve(dist, 'assets') + sep)) return json(res, 404, error(404, 'NOT_FOUND', '文件不存在'));
      let info = await stat(path).catch(() => null);
      if (!info?.isFile() && isAsset && previousAssets) {
        const previous = resolve(previousAssets, '.' + resource.slice('/assets'.length));
        if (previous.startsWith(previousAssets + sep)) {
          path = previous;
          info = await stat(path).catch(() => null);
        }
      }
      if (!info?.isFile()) return json(res, 404, error(404, 'NOT_FOUND', '文件不存在'));
      const isIndex = path === resolve(dist, 'index.html');
      res.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', isAsset ? 'public, max-age=31536000, immutable' : 'no-cache');
      if (isIndex) {
        const content = (await readFile(path, 'utf8')).replace('<head>', '<head><meta name="educourse-api" content="http">');
        res.setHeader('Content-Length', Buffer.byteLength(content));
        return res.end(req.method === 'HEAD' ? undefined : content);
      }
      res.setHeader('Accept-Ranges', 'bytes');
      const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
      let from = 0;
      let to = info.size - 1;
      if (range) {
        from = range[1] ? Number(range[1]) : Math.max(0, info.size - Number(range[2]));
        to = range[1] && range[2] ? Math.min(to, Number(range[2])) : to;
        if (from > to || from < 0 || !Number.isSafeInteger(from)) {
          res.setHeader('Content-Range', `bytes */${info.size}`);
          res.statusCode = 416;
          return res.end();
        }
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${from}-${to}/${info.size}`);
      }
      res.setHeader('Content-Length', Math.max(0, to - from + 1));
      if (req.method === 'HEAD' || !info.size) return res.end();
      const bodyStream = createReadStream(path, { start: from, end: to });
      res.on('close', () => bodyStream.destroy());
      return bodyStream.on('error', () => res.destroy()).pipe(res);
    } catch (failure) {
      const status = failure?.status ?? 500;
      if (status === 500) console.error(failure);
      if (!res.headersSent) json(res, status, error(status, 'REQUEST_ERROR', status === 500 ? '本地服务处理失败' : failure.message));
    }
  };
  const server = key && cert ? createHttpsServer({ key: readFileSync(key), cert: readFileSync(cert) }, handler) : createServer(handler);
  server.listen(port, host, () => {
    console.log(`智慧课程平台 ${key && cert ? 'https' : 'http'}://${host}:${port}/`);
    console.log(`数据目录 ${dataDir}`);
  });
}

function sessionDigest(token) {
  return createHash('sha256').update(token).digest('hex');
}

function error(status, code, message) {
  return { error: { status, code, message, traceId: randomBytes(6).toString('hex') } };
}

function json(res, status, result) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(result));
}

async function readBody(req, limit) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw Object.assign(new Error(`请求内容超过 ${Math.floor(limit / 1024 / 1024)} MB`), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function jsonBody(req) {
  const bytes = await readBody(req, 64 * 1024 * 1024);
  if (!bytes.length) return undefined;
  try { return JSON.parse(bytes.toString('utf8')); }
  catch { throw Object.assign(new Error('请求内容格式无效'), { status: 400 }); }
}
