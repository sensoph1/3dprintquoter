/**
 * Client helper for talking to the per-PC Local Print Bridge & File Library server
 * (bound strictly to http://127.0.0.1:4789 with X-Bridge-Token authentication).
 */

const STORAGE_KEY = 'studio_local_bridge';

export const DEFAULT_LOCAL_BRIDGE_PREFS = {
  url: 'http://127.0.0.1:4789',
  token: '',
  autoSaveOnQueue: true,
  autoSaveOnCalc: false,
};

export const getLocalBridgePrefs = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_BRIDGE_PREFS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_LOCAL_BRIDGE_PREFS,
      ...(parsed || {}),
      url: (parsed?.url || DEFAULT_LOCAL_BRIDGE_PREFS.url).replace(/\/+$/, ''),
    };
  } catch {
    return { ...DEFAULT_LOCAL_BRIDGE_PREFS };
  }
};

export const saveLocalBridgePrefs = (patch) => {
  const next = {
    ...getLocalBridgePrefs(),
    ...(patch || {}),
  };
  next.url = String(next.url || DEFAULT_LOCAL_BRIDGE_PREFS.url).replace(/\/+$/, '');
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
};

export const isLocalBridgeConfigured = () => {
  const prefs = getLocalBridgePrefs();
  return Boolean(prefs.token && prefs.token.trim().length > 0);
};

const fetchWithTimeout = async (url, options = {}, timeoutMs = 4000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, error: err?.name === 'AbortError' ? 'Timed out' : 'Bridge not reachable' };
  } finally {
    clearTimeout(timer);
  }
};

export const checkLocalBridgeHealth = async (urlOverride) => {
  const prefs = getLocalBridgePrefs();
  const baseUrl = (urlOverride || prefs.url).replace(/\/+$/, '');
  return fetchWithTimeout(`${baseUrl}/health`, { method: 'GET' }, 2500);
};

export const fetchLocalBridgeConfig = async (overrides = {}) => {
  const prefs = { ...getLocalBridgePrefs(), ...overrides };
  if (!prefs.token) return { ok: false, status: 401, error: 'Missing pairing token' };
  return fetchWithTimeout(
    `${prefs.url.replace(/\/+$/, '')}/config`,
    {
      method: 'GET',
      headers: { 'X-Bridge-Token': prefs.token.trim() },
    },
    3000
  );
};

export const updateLocalBridgeConfig = async ({ libraryDir, slicer }) => {
  const prefs = getLocalBridgePrefs();
  if (!prefs.token) return { ok: false, status: 401, error: 'Missing pairing token' };
  return fetchWithTimeout(
    `${prefs.url}/config`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': prefs.token.trim(),
      },
      body: JSON.stringify({ libraryDir, slicer }),
    },
    4000
  );
};

export const saveFileToLocalBridge = async (file) => {
  const prefs = getLocalBridgePrefs();
  if (!prefs.token || !file) {
    return { ok: false, skipped: true };
  }
  const buffer = await file.arrayBuffer();
  return fetchWithTimeout(
    `${prefs.url}/files`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Bridge-Token': prefs.token.trim(),
        'X-File-Name': encodeURIComponent(file.name),
      },
      body: buffer,
    },
    30000
  );
};

export const openFileInSlicer = async (fileName) => {
  const prefs = getLocalBridgePrefs();
  if (!prefs.token) {
    return { ok: false, error: 'Pair your Local Print Bridge in Settings first.' };
  }
  return fetchWithTimeout(
    `${prefs.url}/open`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Bridge-Token': prefs.token.trim(),
      },
      body: JSON.stringify({ fileName }),
    },
    5000
  );
};

export const openLocalLibraryFolder = async () => {
  const prefs = getLocalBridgePrefs();
  if (!prefs.token) {
    return { ok: false, error: 'Pair your Local Print Bridge in Settings first.' };
  }
  return fetchWithTimeout(
    `${prefs.url}/open-folder`,
    {
      method: 'POST',
      headers: { 'X-Bridge-Token': prefs.token.trim() },
    },
    4000
  );
};

export const listLocalLibraryFiles = async () => {
  const prefs = getLocalBridgePrefs();
  if (!prefs.token) {
    return { ok: false, status: 401, error: 'Missing pairing token' };
  }
  return fetchWithTimeout(
    `${prefs.url}/files`,
    {
      method: 'GET',
      headers: { 'X-Bridge-Token': prefs.token.trim() },
    },
    4000
  );
};

export const deleteFileFromLocalBridge = async (fileName) => {
  const prefs = getLocalBridgePrefs();
  if (!prefs.token || !fileName) {
    return { ok: false, error: 'Pair your Local Print Bridge in Settings first.' };
  }
  return fetchWithTimeout(
    `${prefs.url}/files?name=${encodeURIComponent(fileName)}`,
    {
      method: 'DELETE',
      headers: { 'X-Bridge-Token': prefs.token.trim() },
    },
    5000
  );
};
