'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { scanAIEcosystem } = require('./scanner');
const {
  buildSkillManifest,
  formatSearchContext,
  searchSkillManifest,
  serializeManifest,
  withoutPaths
} = require('./skill-registry');

const HOST = '127.0.0.1';
const PORT = Number.parseInt(process.env.PORT || '3790', 10);
const PUBLIC_DIR = path.resolve(__dirname, '..', 'public');
const MAX_BODY_BYTES = 8 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

let latestScan = null;
let latestScanAt = 0;

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
}

function sendJson(res, status, value) {
  res.writeHead(status, { 'Content-Type': MIME_TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function sendText(res, status, value, contentType, fileName) {
  const headers = { 'Content-Type': contentType, 'Cache-Control': 'no-store' };
  if (fileName) headers['Content-Disposition'] = `attachment; filename="${fileName}"`;
  res.writeHead(status, headers);
  res.end(value);
}

function getScan({ force = false } = {}) {
  const now = Date.now();
  if (force || !latestScan || now - latestScanAt > 3000) {
    latestScan = scanAIEcosystem();
    latestScanAt = now;
  }
  return latestScan;
}

function getManifest({ force = false } = {}) {
  return buildSkillManifest(getScan({ force }));
}

function normalizedExistingPath(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try { return fs.realpathSync.native(value); } catch { return null; }
}

function allowedPathSet(scan) {
  const paths = new Set();
  for (const item of scan.items || []) {
    for (const value of [...(item.detectedPaths || []), ...(item.skills || []).map(skill => skill.path)]) {
      const resolved = normalizedExistingPath(value);
      if (resolved) paths.add(process.platform === 'win32' ? resolved.toLowerCase() : resolved);
    }
  }
  return paths;
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  return origin === `http://${HOST}:${PORT}` || origin === `http://localhost:${PORT}`;
}

function readJsonBody(req, callback) {
  let body = '';
  let bytes = 0;
  let finished = false;
  req.setEncoding('utf8');
  req.on('data', chunk => {
    if (finished) return;
    bytes += Buffer.byteLength(chunk);
    if (bytes > MAX_BODY_BYTES) {
      finished = true;
      callback(Object.assign(new Error('请求内容过大'), { statusCode: 413 }));
      req.resume();
      return;
    }
    body += chunk;
  });
  req.on('end', () => {
    if (finished) return;
    try { callback(null, JSON.parse(body || '{}')); }
    catch { callback(Object.assign(new Error('JSON 格式无效'), { statusCode: 400 })); }
  });
  req.on('error', error => { if (!finished) callback(error); });
}

function openInFileManager(targetPath) {
  const stat = fs.statSync(targetPath);
  let child;
  if (process.platform === 'win32') {
    child = stat.isFile()
      ? spawn('explorer.exe', ['/select,', targetPath], { detached: true, windowsHide: true, stdio: 'ignore' })
      : spawn('explorer.exe', [targetPath], { detached: true, windowsHide: true, stdio: 'ignore' });
  } else if (process.platform === 'darwin') {
    child = spawn('open', [stat.isFile() ? path.dirname(targetPath) : targetPath], { detached: true, stdio: 'ignore' });
  } else {
    child = spawn('xdg-open', [stat.isFile() ? path.dirname(targetPath) : targetPath], { detached: true, stdio: 'ignore' });
  }
  child.unref();
}

function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method Not Allowed' });
  let decoded;
  try { decoded = decodeURIComponent(pathname); }
  catch { return sendJson(res, 400, { error: 'URL 格式无效' }); }

  const relativePath = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const filePath = path.resolve(PUBLIC_DIR, relativePath);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) return sendJson(res, 403, { error: 'Forbidden' });

  fs.stat(filePath, (statError, stat) => {
    if (statError || !stat.isFile()) return sendJson(res, 404, { error: 'Not Found' });
    const headers = { 'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream', 'Cache-Control': path.extname(filePath) === '.html' ? 'no-cache' : 'public, max-age=3600' };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => { if (!res.headersSent) sendJson(res, 500, { error: '读取文件失败' }); else res.destroy(); });
    stream.pipe(res);
  });
}

function requestHandler(req, res) {
  securityHeaders(res);
  let parsedUrl;
  try { parsedUrl = new URL(req.url, `http://${HOST}:${PORT}`); }
  catch { return sendJson(res, 400, { error: '请求地址无效' }); }

  if (parsedUrl.pathname === '/api/scan') {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method Not Allowed' });
    try { return sendJson(res, 200, getScan({ force: true })); }
    catch (error) { return sendJson(res, 500, { error: error.message }); }
  }

  if (parsedUrl.pathname === '/api/skills/manifest') {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method Not Allowed' });
    try {
      const manifest = getManifest({ force: parsedUrl.searchParams.get('refresh') === '1' });
      return sendJson(res, 200, parsedUrl.searchParams.get('paths') === '0' ? withoutPaths(manifest) : manifest);
    } catch (error) {
      return sendJson(res, 500, { error: error.message });
    }
  }

  if (parsedUrl.pathname === '/api/skills/search') {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method Not Allowed' });
    const query = String(parsedUrl.searchParams.get('q') || '').slice(0, 300);
    const platform = String(parsedUrl.searchParams.get('platform') || '').slice(0, 80);
    const limit = parsedUrl.searchParams.get('limit');
    const includePaths = parsedUrl.searchParams.get('paths') !== '0';
    try {
      const result = searchSkillManifest(getManifest(), { query, platform, limit, invocableOnly: parsedUrl.searchParams.get('all') !== '1' });
      const output = includePaths ? result : { ...result, results: result.results.map(({ path: _path, skillFile: _skillFile, ...skill }) => skill) };
      return sendJson(res, 200, { ...output, context: formatSearchContext(output, { includePaths }) });
    } catch (error) {
      return sendJson(res, 500, { error: error.message });
    }
  }

  if (parsedUrl.pathname === '/api/skills/export') {
    if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method Not Allowed' });
    const format = String(parsedUrl.searchParams.get('format') || 'json').toLocaleLowerCase();
    const query = String(parsedUrl.searchParams.get('q') || '').slice(0, 300);
    const platform = String(parsedUrl.searchParams.get('platform') || '').slice(0, 80);
    const includePaths = parsedUrl.searchParams.get('paths') !== '0';
    const formatInfo = {
      json: { extension: 'json', contentType: 'application/json; charset=utf-8' },
      markdown: { extension: 'md', contentType: 'text/markdown; charset=utf-8' },
      md: { extension: 'md', contentType: 'text/markdown; charset=utf-8' },
      llms: { extension: 'txt', contentType: 'text/plain; charset=utf-8' },
      txt: { extension: 'txt', contentType: 'text/plain; charset=utf-8' }
    }[format];
    if (!formatInfo) return sendJson(res, 400, { error: 'format 仅支持 json、markdown 或 llms' });
    try {
      const manifest = getManifest();
      let body;
      if (query || platform) {
        const result = searchSkillManifest(manifest, { query, platform, limit: 200, invocableOnly: parsedUrl.searchParams.get('all') !== '1' });
        body = format === 'json'
          ? JSON.stringify(includePaths ? result : { ...result, results: result.results.map(({ path: _path, skillFile: _skillFile, ...skill }) => skill) }, null, 2)
          : formatSearchContext(result, { includePaths });
      } else {
        body = serializeManifest(manifest, format, { includePaths });
      }
      const date = new Date().toISOString().slice(0, 10);
      return sendText(res, 200, body, formatInfo.contentType, `AI-Skills-${date}.${formatInfo.extension}`);
    } catch (error) {
      return sendJson(res, error instanceof RangeError ? 400 : 500, { error: error.message });
    }
  }

  if (parsedUrl.pathname === '/api/open-path') {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method Not Allowed' });
    if (!isSameOrigin(req)) return sendJson(res, 403, { success: false, message: '拒绝跨站请求' });
    if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) return sendJson(res, 415, { success: false, message: '仅接受 JSON 请求' });
    return readJsonBody(req, (error, body) => {
      if (error) return sendJson(res, error.statusCode || 400, { success: false, message: error.message });
      const resolved = normalizedExistingPath(body.targetPath);
      const comparable = resolved && (process.platform === 'win32' ? resolved.toLowerCase() : resolved);
      if (!resolved || !allowedPathSet(getScan()).has(comparable)) return sendJson(res, 403, { success: false, message: '仅允许打开本次扫描已识别的路径' });
      try { openInFileManager(resolved); return sendJson(res, 200, { success: true }); }
      catch (openError) { return sendJson(res, 500, { success: false, message: openError.message }); }
    });
  }

  return serveStatic(req, res, parsedUrl.pathname);
}

function createServer() { return http.createServer(requestHandler); }

if (require.main === module) {
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) throw new Error('PORT 必须是 1 到 65535 之间的整数');
  const server = createServer();
  server.on('error', error => {
    if (error.code === 'EADDRINUSE' || error.code === 'EACCES') {
      console.error(`无法监听 http://localhost:${PORT}，该端口已被占用或被系统保留。`);
      console.error('可先关闭旧实例，或设置其他端口后重试，例如：$env:PORT=3801; npm start');
      process.exitCode = 1;
      return;
    }
    throw error;
  });
  server.listen(PORT, HOST, () => {
    console.log('');
    console.log('AI Agent Explorer 已启动');
    console.log(`访问地址: http://localhost:${PORT}`);
    console.log('安全模式: 仅监听本机，目录操作仅限扫描结果');
    console.log('');
  });
}

module.exports = { createServer, requestHandler, allowedPathSet, getManifest };
