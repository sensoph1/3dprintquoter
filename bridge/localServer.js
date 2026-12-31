import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const ALLOWED_EXTENSIONS = ['.3mf', '.stl', '.gcode', '.gco'];
export const MAX_UPLOAD_BYTES = 200 * 1024 * 1024; // 200 MB

export const ALLOWED_SLICERS = [
  { id: 'bambu-studio', label: 'Bambu Studio' },
  { id: 'orca-slicer', label: 'OrcaSlicer' },
  { id: 'prusa-slicer', label: 'PrusaSlicer' },
  { id: 'system', label: 'System Default' },
];

const BLOCKED_HOME_SUBDIRS = new Set([
  '.ssh',
  '.gnupg',
  '.config',
  '.local',
  '.cache',
  '.aws',
  '.kube',
  '.docker',
  '.gemini',
  '.npm',
  '.nvm',
  '.mozilla',
]);

export const isOriginAllowed = (origin, extraOrigins = []) => {
  if (!origin || typeof origin !== 'string') return false;
  const trimmed = origin.trim();
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(trimmed)) return true;
  if (/^https:\/\/[a-z0-9-]+\.netlify\.app$/i.test(trimmed)) return true;
  return extraOrigins.some(o => o.trim().toLowerCase() === trimmed.toLowerCase());
};

export const expandHomePath = (rawPath) => {
  const str = String(rawPath || '').trim();
  if (!str) return '';
  if (str === '~') return os.homedir();
  if (str.startsWith('~/') || str.startsWith('~\\')) {
    return path.join(os.homedir(), str.slice(2));
  }
  return path.resolve(str);
};

export const isSafeLibraryDir = (rawPath) => {
  const resolved = expandHomePath(rawPath);
  if (!resolved) return { ok: false, error: 'Folder path is required.' };
  const home = path.resolve(os.homedir());
  if (resolved === home) {
    return { ok: false, error: 'Choose a subfolder inside your home directory (e.g. ~/3DPrints/Library).' };
  }
  if (!resolved.startsWith(home + path.sep)) {
    return { ok: false, error: 'Library folder must be inside your home directory.' };
  }
  const rel = path.relative(home, resolved);
  const firstSegment = rel.split(path.sep)[0];
  if (!firstSegment || firstSegment === '..' || BLOCKED_HOME_SUBDIRS.has(firstSegment)) {
    return { ok: false, error: `Cannot use protected folder "${firstSegment}".` };
  }
  return { ok: true, resolved };
};

export const sanitizePrintFileName = (rawName) => {
  const base = path.basename(String(rawName || '').trim());
  if (!base || base === '.' || base === '..') {
    return { ok: false, error: 'Invalid filename.' };
  }
  // Remove control chars and path-unsafe characters while preserving readable Unicode letters/numbers
  const noControls = Array.from(base, (ch) => (ch.charCodeAt(0) < 32 ? '_' : ch)).join('');
  const cleaned = noControls.replace(/[<>:"/\\|?*]/g, '_').trim();
  const lower = cleaned.toLowerCase();
  const hasAllowedExt = ALLOWED_EXTENSIONS.some(ext => lower.endsWith(ext));
  if (!hasAllowedExt) {
    return {
      ok: false,
      error: `Only 3D print files (${ALLOWED_EXTENSIONS.join(', ')}) are allowed.`,
    };
  }
  return { ok: true, fileName: cleaned };
};

export const resolveSafeLibraryFile = (libraryDir, rawFileName) => {
  const sanitized = sanitizePrintFileName(rawFileName);
  if (!sanitized.ok) return sanitized;
  const resolvedDir = path.resolve(libraryDir);
  const resolvedFile = path.resolve(resolvedDir, sanitized.fileName);
  if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
    return { ok: false, error: 'Invalid file path.' };
  }
  return { ok: true, fileName: sanitized.fileName, fullPath: resolvedFile };
};

const splitExtension = (fileName) => {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.gcode.3mf')) {
    return { stem: fileName.slice(0, -10), ext: fileName.slice(-10) };
  }
  const ext = path.extname(fileName);
  return { stem: fileName.slice(0, fileName.length - ext.length), ext };
};

export const saveBufferDeduplicated = (libraryDir, rawFileName, buffer) => {
  const safe = resolveSafeLibraryFile(libraryDir, rawFileName);
  if (!safe.ok) return safe;

  fs.mkdirSync(path.resolve(libraryDir), { recursive: true });
  const incomingHash = crypto.createHash('sha256').update(buffer).digest('hex');

  if (fs.existsSync(safe.fullPath)) {
    const existingBuf = fs.readFileSync(safe.fullPath);
    const existingHash = crypto.createHash('sha256').update(existingBuf).digest('hex');
    if (existingHash === incomingHash) {
      return { ok: true, fileName: safe.fileName, fullPath: safe.fullPath, deduplicated: true };
    }
    // Different content with same name -> pick non-colliding versioned filename
    const { stem, ext } = splitExtension(safe.fileName);
    for (let i = 2; i < 1000; i++) {
      const candidateName = `${stem}_${i}${ext}`;
      const candidatePath = path.resolve(libraryDir, candidateName);
      if (!fs.existsSync(candidatePath)) {
        fs.writeFileSync(candidatePath, buffer);
        return { ok: true, fileName: candidateName, fullPath: candidatePath, deduplicated: false };
      }
      const candHash = crypto.createHash('sha256').update(fs.readFileSync(candidatePath)).digest('hex');
      if (candHash === incomingHash) {
        return { ok: true, fileName: candidateName, fullPath: candidatePath, deduplicated: true };
      }
    }
    return { ok: false, error: 'Too many files with the same name.' };
  }

  fs.writeFileSync(safe.fullPath, buffer);
  return { ok: true, fileName: safe.fileName, fullPath: safe.fullPath, deduplicated: false };
};

const binaryExists = (binPath) => {
  try {
    fs.accessSync(binPath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
};

export const resolveSlicerCommand = (slicerId, filePath) => {
  const platform = process.platform;
  if (platform === 'darwin') {
    if (slicerId === 'bambu-studio') return { bin: 'open', args: ['-a', 'BambuStudio', filePath] };
    if (slicerId === 'orca-slicer') return { bin: 'open', args: ['-a', 'OrcaSlicer', filePath] };
    if (slicerId === 'prusa-slicer') return { bin: 'open', args: ['-a', 'PrusaSlicer', filePath] };
    return { bin: 'open', args: [filePath] };
  }

  // Linux (default)
  if (slicerId === 'bambu-studio') {
    if (binaryExists('/usr/bin/bambu-studio')) return { bin: '/usr/bin/bambu-studio', args: [filePath] };
    if (binaryExists('/usr/local/bin/bambu-studio')) return { bin: '/usr/local/bin/bambu-studio', args: [filePath] };
    if (binaryExists('/usr/bin/flatpak')) {
      return { bin: '/usr/bin/flatpak', args: ['run', 'com.bambulab.BambuStudio', filePath] };
    }
    return { bin: 'bambu-studio', args: [filePath] };
  }
  if (slicerId === 'orca-slicer') {
    if (binaryExists('/usr/bin/orca-slicer')) return { bin: '/usr/bin/orca-slicer', args: [filePath] };
    if (binaryExists('/usr/bin/flatpak')) {
      return { bin: '/usr/bin/flatpak', args: ['run', 'io.github.softfever.OrcaSlicer', filePath] };
    }
    return { bin: 'orca-slicer', args: [filePath] };
  }
  if (slicerId === 'prusa-slicer') {
    if (binaryExists('/usr/bin/prusa-slicer')) return { bin: '/usr/bin/prusa-slicer', args: [filePath] };
    if (binaryExists('/usr/bin/flatpak')) {
      return { bin: '/usr/bin/flatpak', args: ['run', 'com.prusa3d.PrusaSlicer', filePath] };
    }
    return { bin: 'prusa-slicer', args: [filePath] };
  }

  return { bin: 'xdg-open', args: [filePath] };
};

export const loadOrCreateLocalConfig = (configPath) => {
  const defaultLibraryDir = path.join(os.homedir(), '3DPrints', 'Library');
  const defaultSlicer = binaryExists('/usr/bin/bambu-studio') ? 'bambu-studio' : 'system';

  if (fs.existsSync(configPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const token = typeof parsed.token === 'string' && parsed.token.length >= 32
        ? parsed.token
        : crypto.randomBytes(24).toString('hex');
      const dirCheck = isSafeLibraryDir(parsed.libraryDir);
      const libraryDir = dirCheck.ok ? dirCheck.resolved : defaultLibraryDir;
      const slicer = ALLOWED_SLICERS.some(s => s.id === parsed.slicer) ? parsed.slicer : defaultSlicer;
      const merged = { token, libraryDir, slicer };
      fs.mkdirSync(libraryDir, { recursive: true });
      if (parsed.token !== token) {
        fs.writeFileSync(configPath, JSON.stringify(merged, null, 2), { mode: 0o600 });
      }
      return merged;
    } catch {
      // Fall through and recreate
    }
  }

  const created = {
    token: crypto.randomBytes(24).toString('hex'),
    libraryDir: defaultLibraryDir,
    slicer: defaultSlicer,
  };
  fs.mkdirSync(defaultLibraryDir, { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(created, null, 2), { mode: 0o600 });
  return created;
};

const readBodyBuffer = (req, maxBytes) => new Promise((resolve, reject) => {
  const chunks = [];
  let total = 0;
  req.on('data', (chunk) => {
    total += chunk.length;
    if (total > maxBytes) {
      reject(new Error('File exceeds maximum allowed size (200 MB).'));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});

const sendJson = (res, status, data, origin) => {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };
  if (origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
};

export const startLocalFileServer = ({ configPath, port = 4789, extraOrigins = [], log = console.log }) => {
  let config = loadOrCreateLocalConfig(configPath);

  const countLibraryFiles = () => {
    try {
      if (!fs.existsSync(config.libraryDir)) return 0;
      return fs.readdirSync(config.libraryDir).filter(name => {
        const lower = name.toLowerCase();
        return ALLOWED_EXTENSIONS.some(ext => lower.endsWith(ext));
      }).length;
    } catch {
      return 0;
    }
  };

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    const allowedOrigin = isOriginAllowed(origin, extraOrigins) ? origin : null;

    // Handle CORS preflight (including Chrome Private Network Access header)
    if (req.method === 'OPTIONS') {
      if (!allowedOrigin) {
        res.writeHead(403);
        res.end();
        return;
      }
      res.writeHead(204, {
        'Access-Control-Allow-Origin': allowedOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Bridge-Token, X-File-Name',
        'Access-Control-Allow-Private-Network': 'true',
        'Access-Control-Max-Age': '600',
        'Vary': 'Origin',
      });
      res.end();
      return;
    }

    // Strict origin check on browser requests
    if (origin && !allowedOrigin) {
      sendJson(res, 403, { error: 'Origin not allowed.' }, null);
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${port}`);

    // Unauthenticated health probe (reveals zero secrets or paths)
    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      sendJson(res, 200, { ok: true, version: '1.0' }, allowedOrigin);
      return;
    }

    // All other endpoints strictly require X-Bridge-Token
    const suppliedToken = String(req.headers['x-bridge-token'] || '');
    const expectedBuf = Buffer.from(config.token);
    const suppliedBuf = Buffer.from(suppliedToken);
    const tokenValid =
      expectedBuf.length === suppliedBuf.length &&
      crypto.timingSafeEqual(expectedBuf, suppliedBuf);

    if (!tokenValid) {
      sendJson(res, 401, { error: 'Invalid or missing bridge pairing token.' }, allowedOrigin);
      return;
    }

    try {
      // GET /config
      if (req.method === 'GET' && reqUrl.pathname === '/config') {
        sendJson(
          res,
          200,
          {
            libraryDir: config.libraryDir,
            slicer: config.slicer,
            availableSlicers: ALLOWED_SLICERS,
            fileCount: countLibraryFiles(),
          },
          allowedOrigin
        );
        return;
      }

      // POST /config
      if (req.method === 'POST' && reqUrl.pathname === '/config') {
        const raw = await readBodyBuffer(req, 64 * 1024);
        const body = JSON.parse(raw.toString('utf8') || '{}');
        const next = { ...config };

        if (typeof body.libraryDir === 'string') {
          const check = isSafeLibraryDir(body.libraryDir);
          if (!check.ok) {
            sendJson(res, 400, { error: check.error }, allowedOrigin);
            return;
          }
          fs.mkdirSync(check.resolved, { recursive: true });
          next.libraryDir = check.resolved;
        }

        if (typeof body.slicer === 'string') {
          if (!ALLOWED_SLICERS.some(s => s.id === body.slicer)) {
            sendJson(res, 400, { error: 'Slicer is not in the approved list.' }, allowedOrigin);
            return;
          }
          next.slicer = body.slicer;
        }

        config = next;
        fs.writeFileSync(configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
        log('LOCAL', `Updated config -> folder: ${config.libraryDir} | slicer: ${config.slicer}`);
        sendJson(
          res,
          200,
          {
            ok: true,
            libraryDir: config.libraryDir,
            slicer: config.slicer,
            fileCount: countLibraryFiles(),
          },
          allowedOrigin
        );
        return;
      }

      // GET /files
      if (req.method === 'GET' && reqUrl.pathname === '/files') {
        fs.mkdirSync(config.libraryDir, { recursive: true });
        const entries = fs.readdirSync(config.libraryDir)
          .filter(name => ALLOWED_EXTENSIONS.some(ext => name.toLowerCase().endsWith(ext)))
          .map(name => {
            const st = fs.statSync(path.join(config.libraryDir, name));
            return { fileName: name, size: st.size, mtime: st.mtime.toISOString() };
          })
          .sort((a, b) => b.mtime.localeCompare(a.mtime));
        sendJson(res, 200, { files: entries, libraryDir: config.libraryDir }, allowedOrigin);
        return;
      }

      // POST /files (raw binary body + X-File-Name header)
      if (req.method === 'POST' && reqUrl.pathname === '/files') {
        const rawName = decodeURIComponent(String(req.headers['x-file-name'] || ''));
        const buffer = await readBodyBuffer(req, MAX_UPLOAD_BYTES);
        if (!buffer.length) {
          sendJson(res, 400, { error: 'Empty file upload.' }, allowedOrigin);
          return;
        }
        const saved = saveBufferDeduplicated(config.libraryDir, rawName, buffer);
        if (!saved.ok) {
          sendJson(res, 400, { error: saved.error }, allowedOrigin);
          return;
        }
        log('LOCAL', `${saved.deduplicated ? 'Reused existing' : 'Saved'} ${saved.fileName} in ${config.libraryDir}`);
        sendJson(
          res,
          200,
          {
            ok: true,
            fileName: saved.fileName,
            deduplicated: saved.deduplicated,
            fileCount: countLibraryFiles(),
          },
          allowedOrigin
        );
        return;
      }

      // DELETE /files?name=<fileName>
      if (req.method === 'DELETE' && reqUrl.pathname === '/files') {
        const rawName = reqUrl.searchParams.get('name') || '';
        const resolved = resolveSafeLibraryFile(config.libraryDir, rawName);
        if (!resolved.ok) {
          sendJson(res, 400, { error: resolved.error }, allowedOrigin);
          return;
        }
        if (!fs.existsSync(resolved.fullPath)) {
          sendJson(
            res,
            200,
            { ok: true, deleted: false, fileName: resolved.fileName, fileCount: countLibraryFiles() },
            allowedOrigin
          );
          return;
        }
        fs.unlinkSync(resolved.fullPath);
        log('LOCAL', `Deleted ${resolved.fileName} from ${config.libraryDir}`);
        sendJson(
          res,
          200,
          { ok: true, deleted: true, fileName: resolved.fileName, fileCount: countLibraryFiles() },
          allowedOrigin
        );
        return;
      }

      // POST /open ({ fileName })
      if (req.method === 'POST' && reqUrl.pathname === '/open') {
        const raw = await readBodyBuffer(req, 64 * 1024);
        const body = JSON.parse(raw.toString('utf8') || '{}');
        const resolved = resolveSafeLibraryFile(config.libraryDir, body.fileName);
        if (!resolved.ok) {
          sendJson(res, 400, { error: resolved.error }, allowedOrigin);
          return;
        }
        if (!fs.existsSync(resolved.fullPath)) {
          sendJson(res, 404, { error: `File "${resolved.fileName}" was not found in ${config.libraryDir}.` }, allowedOrigin);
          return;
        }
        const { bin, args } = resolveSlicerCommand(config.slicer, resolved.fullPath);
        const child = spawn(bin, args, {
          shell: false,
          detached: true,
          stdio: 'ignore',
          env: process.env,
        });
        child.unref();
        log('LOCAL', `Opened ${resolved.fileName} in ${config.slicer} (${bin})`);
        sendJson(res, 200, { ok: true, fileName: resolved.fileName, slicer: config.slicer }, allowedOrigin);
        return;
      }

      // POST /open-folder
      if (req.method === 'POST' && reqUrl.pathname === '/open-folder') {
        fs.mkdirSync(config.libraryDir, { recursive: true });
        const bin = process.platform === 'darwin' ? 'open' : 'xdg-open';
        const child = spawn(bin, [config.libraryDir], {
          shell: false,
          detached: true,
          stdio: 'ignore',
          env: process.env,
        });
        child.unref();
        sendJson(res, 200, { ok: true, libraryDir: config.libraryDir }, allowedOrigin);
        return;
      }

      sendJson(res, 404, { error: 'Not found.' }, allowedOrigin);
    } catch (err) {
      log('LOCAL', 'Request error:', err.message);
      sendJson(res, 500, { error: err.message || 'Internal bridge error.' }, allowedOrigin);
    }
  });

  server.listen(port, '127.0.0.1', () => {
    log('LOCAL', `File Library & Slicer server listening on http://127.0.0.1:${port}`);
    log('LOCAL', `Library folder: ${config.libraryDir} | Slicer: ${config.slicer}`);
    log('LOCAL', `Pairing Token (paste into Settings -> Local Print Bridge): ${config.token}`);
  });

  server.on('error', (err) => {
    log('LOCAL', `Could not bind 127.0.0.1:${port}:`, err.message);
  });

  return server;
};
