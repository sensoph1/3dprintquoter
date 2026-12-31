import fs from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mqtt from 'mqtt';
import { createClient } from '@supabase/supabase-js';
import {
  createInitialPrinterState,
  mergeBambuReport,
  toSupabaseRow,
} from './bambuParser.js';
import { startLocalFileServer } from './localServer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '.env') });
// Fall back to the main app's root .env if SUPABASE_URL / SUPABASE_ANON_KEY aren't duplicated in bridge/.env
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const isPlaceholder = (val) => !val || /YOUR_PROJECT|YOUR_SUPABASE_ANON_KEY/i.test(String(val));

const SUPABASE_URL = !isPlaceholder(process.env.SUPABASE_URL)
  ? process.env.SUPABASE_URL
  : process.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = !isPlaceholder(process.env.SUPABASE_ANON_KEY)
  ? process.env.SUPABASE_ANON_KEY
  : process.env.VITE_SUPABASE_ANON_KEY;
const BRIDGE_EMAIL = process.env.BRIDGE_EMAIL;
const BRIDGE_PASSWORD = process.env.BRIDGE_PASSWORD;
const SYNC_INTERVAL_MS = Math.max(5000, Number(process.env.SYNC_INTERVAL_MS) || 15000);
const IDLE_SYNC_INTERVAL_MS = Math.max(15000, Number(process.env.IDLE_SYNC_INTERVAL_MS) || 60000);
const LOCAL_BRIDGE_PORT = Number(process.env.LOCAL_BRIDGE_PORT) || 4789;
const EXTRA_ALLOWED_ORIGINS = String(process.env.BRIDGE_ALLOWED_ORIGINS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

const printersPath = path.join(__dirname, 'printers.json');
const localConfigPath = path.join(__dirname, 'local-config.json');

const log = (prefix, ...args) => {
  const ts = new Date().toLocaleTimeString([], { hour12: false });
  console.log(`[${ts}] [${prefix}]`, ...args);
};

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !BRIDGE_EMAIL || !BRIDGE_PASSWORD) {
  console.error('Missing required variables in bridge/.env (SUPABASE_URL, SUPABASE_ANON_KEY, BRIDGE_EMAIL, BRIDGE_PASSWORD).');
  console.error('Copy bridge/.env.example to bridge/.env and fill in your credentials.');
  process.exit(1);
}

if (!fs.existsSync(printersPath)) {
  console.error('Missing bridge/printers.json.');
  console.error('Copy bridge/printers.example.json to bridge/printers.json and add your Bambu printer(s).');
  process.exit(1);
}

let printerConfigs;
try {
  printerConfigs = JSON.parse(fs.readFileSync(printersPath, 'utf8'));
  if (!Array.isArray(printerConfigs) || printerConfigs.length === 0) {
    throw new Error('printers.json must be a non-empty JSON array');
  }
} catch (err) {
  console.error('Failed to read bridge/printers.json:', err.message);
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: true,
  },
});

let currentUserId = null;

const signInToSupabase = async () => {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: BRIDGE_EMAIL,
    password: BRIDGE_PASSWORD,
  });
  if (error || !data?.user?.id) {
    throw new Error(error?.message || 'Supabase sign-in failed');
  }
  currentUserId = data.user.id;
  log('SUPABASE', `Authenticated as ${BRIDGE_EMAIL} (${currentUserId.slice(0, 8)}...)`);
};

const pushPrinterStatus = async (state) => {
  if (!currentUserId) return;
  const row = toSupabaseRow(currentUserId, state);
  const { error } = await supabase
    .from('printer_live_status')
    .upsert(row, { onConflict: 'user_id,printer_key' });

  if (error) {
    log('SUPABASE', `Upsert error for ${state.printerName}:`, error.message);
    // Attempt re-auth once if token expired
    if (error.code === 'PGRST301' || /jwt|auth/i.test(error.message || '')) {
      try {
        await signInToSupabase();
      } catch (authErr) {
        log('SUPABASE', 'Re-auth failed:', authErr.message);
      }
    }
  }
};

const activeClients = [];
const states = new Map();

/**
 * Bambu printers embed their exact uppercase serial number in the local port-8883 TLS cert CN.
 * Probing it automatically means users never have to hunt down or type a 15-char serial number.
 */
const probeSerialFromTls = (ip) => new Promise((resolve) => {
  const socket = tls.connect({
    host: ip,
    port: 8883,
    rejectUnauthorized: false,
    timeout: 5000,
  }, () => {
    const cert = socket.getPeerCertificate();
    socket.end();
    const cn = typeof cert?.subject?.CN === 'string' ? cert.subject.CN.trim().toUpperCase() : '';
    resolve(cn || null);
  });
  socket.on('timeout', () => {
    socket.destroy();
    resolve(null);
  });
  socket.on('error', () => {
    resolve(null);
  });
});

const connectPrinter = async (cfg) => {
  const label = cfg.name || `Printer ${cfg.printerId}`;
  if (!cfg.ip || !cfg.accessCode) {
    log(label, 'Skipping — missing ip or accessCode in printers.json');
    return;
  }

  let serial = String(cfg.serial || '').trim().toUpperCase();
  if (!serial) {
    const detected = await probeSerialFromTls(cfg.ip);
    if (detected) {
      serial = detected;
      log(label, `Auto-detected serial from TLS cert: ${serial}`);
    } else {
      log(label, `Could not auto-detect serial from ${cfg.ip}:8883 — set "serial" manually in printers.json`);
      return;
    }
  }

  let state = createInitialPrinterState({ ...cfg, serial });
  states.set(state.printerKey, state);
  let lastPushMs = 0;
  let seqId = 1;

  const client = mqtt.connect(`mqtts://${cfg.ip}:8883`, {
    username: 'bblp',
    password: String(cfg.accessCode),
    rejectUnauthorized: false, // Bambu printers use a self-signed local LAN cert
    keepalive: 30,
    reconnectPeriod: 10000,
    connectTimeout: 10000,
  });

  const requestPushAll = () => {
    const topic = `device/${serial}/request`;
    const payload = JSON.stringify({
      pushing: {
        sequence_id: String(seqId++),
        command: 'pushall',
      },
    });
    client.publish(topic, payload);
  };

  client.on('connect', () => {
    log(label, `Connected to ${cfg.ip}:8883`);
    const reportTopic = `device/${serial}/report`;
    client.subscribe(reportTopic, (err) => {
      if (err) {
        log(label, 'Subscribe error:', err.message);
        return;
      }
      log(label, `Subscribed to ${reportTopic}`);
      state = { ...state, online: true, updatedAt: new Date().toISOString() };
      states.set(state.printerKey, state);
      pushPrinterStatus(state);
      lastPushMs = Date.now();
      requestPushAll();
    });
  });

  client.on('message', (_topic, message) => {
    const { state: nextState, stateChanged, ignored } = mergeBambuReport(state, message);
    if (ignored) return;
    state = nextState;
    states.set(state.printerKey, state);

    const nowMs = Date.now();
    const isBusy = state.gcodeState === 'RUNNING' || state.gcodeState === 'PREPARE' || state.gcodeState === 'PAUSE';
    const interval = isBusy ? SYNC_INTERVAL_MS : IDLE_SYNC_INTERVAL_MS;

    if (stateChanged || nowMs - lastPushMs >= interval) {
      if (stateChanged) {
        log(
          label,
          `State -> ${state.gcodeState} | ${state.progressPct}% | ${state.remainingMinutes}m left | ${state.subtaskName || state.currentFile || '(no file)'}`
        );
      }
      lastPushMs = nowMs;
      pushPrinterStatus(state);
    }
  });

  client.on('offline', () => {
    log(label, 'Printer offline / unreachable');
    state = { ...state, online: false, updatedAt: new Date().toISOString() };
    states.set(state.printerKey, state);
    pushPrinterStatus(state);
  });

  client.on('error', (err) => {
    log(label, 'MQTT error:', err.message);
  });

  // Periodic heartbeat every 60s so idle printers stay marked LIVE even when no temp deltas arrive,
  // plus a full pushall snapshot every 2 minutes.
  let heartbeatTicks = 0;
  const refreshTimer = setInterval(() => {
    if (!client.connected) return;
    heartbeatTicks += 1;
    state = { ...state, online: true, updatedAt: new Date().toISOString() };
    states.set(state.printerKey, state);
    pushPrinterStatus(state);
    lastPushMs = Date.now();
    if (heartbeatTicks % 2 === 0) {
      requestPushAll();
    }
  }, 60 * 1000);

  activeClients.push({ client, refreshTimer, key: state.printerKey });
};

let localServer = null;

const shutdown = async (signal) => {
  log('BRIDGE', `Received ${signal} — marking printers offline and exiting...`);
  if (localServer) {
    localServer.close();
  }
  for (const entry of activeClients) {
    clearInterval(entry.refreshTimer);
    const st = states.get(entry.key);
    if (st) {
      await pushPrinterStatus({ ...st, online: false, updatedAt: new Date().toISOString() });
    }
    entry.client.end(true);
  }
  process.exit(0);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

const main = async () => {
  localServer = startLocalFileServer({
    configPath: localConfigPath,
    port: LOCAL_BRIDGE_PORT,
    extraOrigins: EXTRA_ALLOWED_ORIGINS,
    log,
  });

  log('BRIDGE', `Starting 3DPrintCompanion Bambu LAN Bridge for ${printerConfigs.length} printer(s)...`);
  await signInToSupabase();
  for (const cfg of printerConfigs) {
    await connectPrinter(cfg);
  }
};

main().catch((err) => {
  console.error('Bridge startup failed:', err.message);
  process.exit(1);
});
