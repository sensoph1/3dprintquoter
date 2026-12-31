import React, { useState, useEffect, useCallback } from 'react';
import {
  FolderOpen, ShieldCheck, CheckCircle2, Wifi, WifiOff,
  Eye, EyeOff, RefreshCw, Check, ExternalLink, Trash2
} from 'lucide-react';
import {
  getLocalBridgePrefs,
  saveLocalBridgePrefs,
  checkLocalBridgeHealth,
  fetchLocalBridgeConfig,
  updateLocalBridgeConfig,
  openLocalLibraryFolder,
  listLocalLibraryFiles,
  deleteFileFromLocalBridge,
} from '../utils/localBridgeClient';

const formatFileSize = (bytes) => {
  const b = Number(bytes) || 0;
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  if (b >= 1024) return `${Math.round(b / 1024)} KB`;
  return `${b} B`;
};

const LocalBridgeSettings = ({ library }) => {
  const [prefs, setPrefs] = useState(() => getLocalBridgePrefs());
  const [tokenInput, setTokenInput] = useState(() => getLocalBridgePrefs().token || '');
  const [showToken, setShowToken] = useState(false);

  const [status, setStatus] = useState('checking'); // 'checking' | 'connected' | 'needs_token' | 'offline'
  const [statusMessage, setStatusMessage] = useState('');
  const [libraryDir, setLibraryDir] = useState('');
  const [slicer, setSlicer] = useState('bambu-studio');
  const [availableSlicers, setAvailableSlicers] = useState([
    { id: 'bambu-studio', label: 'Bambu Studio' },
    { id: 'orca-slicer', label: 'OrcaSlicer' },
    { id: 'prusa-slicer', label: 'PrusaSlicer' },
    { id: 'system', label: 'System Default' },
  ]);
  const [fileCount, setFileCount] = useState(0);
  const [libraryFiles, setLibraryFiles] = useState([]);
  const [cleaningUp, setCleaningUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'ok' | 'err', text }

  const probeBridge = useCallback(async (tokenOverride) => {
    setStatus('checking');
    setFeedback(null);
    const activeToken = tokenOverride !== undefined ? tokenOverride : getLocalBridgePrefs().token;
    const health = await checkLocalBridgeHealth();
    if (!health.ok) {
      setStatus('offline');
      setStatusMessage('Bridge not detected on this computer (http://127.0.0.1:4789).');
      return;
    }

    if (!activeToken || !activeToken.trim()) {
      setStatus('needs_token');
      setStatusMessage('Bridge detected! Paste your Pairing Token below to connect.');
      return;
    }

    const cfg = await fetchLocalBridgeConfig({ token: activeToken.trim() });
    if (!cfg.ok) {
      setStatus('needs_token');
      setStatusMessage(cfg.data?.error || 'Pairing token rejected — double-check your token.');
      return;
    }

    setLibraryDir(cfg.data.libraryDir || '');
    setSlicer(cfg.data.slicer || 'bambu-studio');
    if (Array.isArray(cfg.data.availableSlicers) && cfg.data.availableSlicers.length > 0) {
      setAvailableSlicers(cfg.data.availableSlicers);
    }
    setFileCount(cfg.data.fileCount || 0);
    setStatus('connected');
    setStatusMessage(`Connected on 127.0.0.1:4789 • ${cfg.data.fileCount || 0} saved print files`);

    const filesRes = await listLocalLibraryFiles();
    if (filesRes.ok && Array.isArray(filesRes.data?.files)) {
      setLibraryFiles(filesRes.data.files);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      probeBridge();
    }, 0);
    return () => clearTimeout(t);
  }, [probeBridge]);

  const handleSaveToken = async (e) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    const updated = saveLocalBridgePrefs({ token: cleaned });
    setPrefs(updated);
    await probeBridge(cleaned);
  };

  const handleSaveBridgeSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const res = await updateLocalBridgeConfig({ libraryDir: libraryDir.trim(), slicer });
    setSaving(false);
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.data?.error || res.error || 'Could not update bridge config.' });
      return;
    }
    setLibraryDir(res.data.libraryDir || libraryDir);
    setSlicer(res.data.slicer || slicer);
    setFileCount(res.data.fileCount ?? fileCount);
    setFeedback({ type: 'ok', text: 'Saved! Local folder & slicer updated.' });
  };

  const handleTogglePref = (field, value) => {
    const next = saveLocalBridgePrefs({ [field]: value });
    setPrefs(next);
  };

  const handleOpenFolder = async () => {
    const res = await openLocalLibraryFolder();
    if (!res.ok) {
      setFeedback({ type: 'err', text: res.data?.error || res.error || 'Could not open folder.' });
    }
  };

  // Detect files sitting in the local library folder that are no longer referenced in Queue or Print Log
  const referencedNames = new Set();
  for (const q of library?.printQueue || []) {
    if (q.libraryFileName) referencedNames.add(q.libraryFileName);
    if (q.fileName) referencedNames.add(q.fileName);
  }
  const unusedFiles = libraryFiles.filter(f => !referencedNames.has(f.fileName));
  const unusedBytes = unusedFiles.reduce((sum, f) => sum + (Number(f.size) || 0), 0);

  const handleCleanUnusedFiles = async () => {
    if (unusedFiles.length === 0) return;
    const sample = unusedFiles.slice(0, 5).map(f => `• ${f.fileName}`).join('\n');
    const extra = unusedFiles.length > 5 ? `\n...and ${unusedFiles.length - 5} more` : '';
    if (
      !window.confirm(
        `Delete ${unusedFiles.length} unused ${unusedFiles.length === 1 ? 'file' : 'files'} (${formatFileSize(unusedBytes)}) from your local library folder?\n\n${sample}${extra}`
      )
    ) {
      return;
    }

    setCleaningUp(true);
    setFeedback(null);
    let deletedCount = 0;
    for (const f of unusedFiles) {
      const res = await deleteFileFromLocalBridge(f.fileName);
      if (res.ok && res.data?.deleted) deletedCount += 1;
    }
    setCleaningUp(false);
    await probeBridge();
    setFeedback({
      type: 'ok',
      text: `Cleaned up ${deletedCount} unused ${deletedCount === 1 ? 'file' : 'files'} (${formatFileSize(unusedBytes)}).`,
    });
  };

  return (
    <div className="space-y-5">
      {/* CONNECTION STATUS BANNER */}
      <div className={`p-4 rounded-2xl border flex flex-wrap items-center justify-between gap-3 ${
        status === 'connected'
          ? 'bg-emerald-50/70 border-emerald-200'
          : status === 'needs_token'
            ? 'bg-amber-50/70 border-amber-200'
            : 'bg-slate-50 border-slate-200'
      }`}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
            status === 'connected'
              ? 'bg-emerald-600 text-white'
              : status === 'needs_token'
                ? 'bg-amber-500 text-white'
                : 'bg-slate-200 text-slate-500'
          }`}>
            {status === 'connected' ? <Wifi size={17} /> : <WifiOff size={17} />}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-black text-slate-800 flex items-center gap-2">
              {status === 'connected'
                ? 'Local Print Bridge Connected'
                : status === 'needs_token'
                  ? 'Local Print Bridge Detected — Pairing Required'
                  : status === 'checking'
                    ? 'Checking Local Print Bridge...'
                    : 'Local Print Bridge Not Detected'}
            </div>
            <div className="text-[11px] font-semibold text-slate-500 truncate">
              {statusMessage || 'Run the bridge on this PC to auto-archive .3mf files and open them in your slicer in 1 click.'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => probeBridge()}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-600 text-[10px] font-black uppercase tracking-wider transition-colors shrink-0"
        >
          <RefreshCw size={12} className={status === 'checking' ? 'animate-spin' : ''} /> Test
        </button>
      </div>

      {/* PAIRING TOKEN FORM */}
      <form onSubmit={handleSaveToken} className="space-y-2">
        <label className="!text-[10px] font-black uppercase tracking-widest text-slate-500 block !mb-1">
          Local Bridge Pairing Token (Stored only on this browser)
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <input
              type={showToken ? 'text' : 'password'}
              placeholder="Paste the 48-char pairing token from bridge startup logs..."
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              className="w-full !h-10 !pr-10 !px-3 !text-xs font-mono bg-white border border-slate-200 rounded-xl font-bold text-slate-700"
            />
            <button
              type="button"
              onClick={() => setShowToken(prev => !prev)}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              title={showToken ? 'Hide token' : 'Show token'}
            >
              {showToken ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-slate-900 text-white hover:bg-blue-600 text-[11px] font-black uppercase tracking-wider transition-colors shrink-0"
          >
            <Check size={13} /> Pair Device
          </button>
        </div>
        <p className="text-[11px] text-slate-400 font-medium">
          Find your token anytime in Linux logs:{' '}
          <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px]">
            journalctl --user -u bambu-bridge.service | grep &quot;Pairing Token&quot;
          </code>
        </p>
      </form>

      {/* FOLDER & SLICER SETTINGS (SHOWN WHEN CONNECTED) */}
      {status === 'connected' && (
        <form onSubmit={handleSaveBridgeSettings} className="p-4 bg-slate-50/80 rounded-2xl border border-slate-200/80 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-7">
              <label className="!text-[10px] font-black uppercase tracking-widest text-slate-500 block !mb-1">
                Print File Library Folder (on this PC)
              </label>
              <input
                type="text"
                value={libraryDir}
                onChange={(e) => setLibraryDir(e.target.value)}
                placeholder="~/3DPrints/Library"
                className="w-full !h-10 !px-3 !text-xs font-mono bg-white border border-slate-200 rounded-xl font-bold text-slate-700"
              />
            </div>

            <div className="md:col-span-3">
              <label className="!text-[10px] font-black uppercase tracking-widest text-slate-500 block !mb-1">
                Preferred Slicer
              </label>
              <select
                value={slicer}
                onChange={(e) => setSlicer(e.target.value)}
                className="w-full !h-10 !px-3 !text-xs bg-white border border-slate-200 rounded-xl font-bold text-slate-700"
              >
                {availableSlicers.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full h-10 px-3 rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 text-[11px] font-black uppercase tracking-wider transition-colors"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
            <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
              <FolderOpen size={13} className="text-blue-500" />
              {fileCount} {fileCount === 1 ? '3D print file' : '3D print files'} saved in library
              {unusedFiles.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black">
                  {unusedFiles.length} unused ({formatFileSize(unusedBytes)})
                </span>
              )}
            </span>
            <div className="flex items-center gap-2">
              {unusedFiles.length > 0 && (
                <button
                  type="button"
                  disabled={cleaningUp}
                  onClick={handleCleanUnusedFiles}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-800 hover:bg-amber-100 text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50"
                >
                  <Trash2 size={11} /> {cleaningUp ? 'Cleaning...' : 'Clean Up Unused'}
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenFolder}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-600 text-[10px] font-black uppercase tracking-wider transition-colors"
              >
                <ExternalLink size={11} /> Open Folder
              </button>
            </div>
          </div>

          {feedback && (
            <div className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-red-50 text-red-700 border border-red-200'
            }`}>
              {feedback.type === 'ok' && <CheckCircle2 size={13} />}
              {feedback.text}
            </div>
          )}
        </form>
      )}

      {/* AUTO-SAVE PREFERENCES */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer !mb-0 !normal-case !tracking-normal">
          <input
            type="checkbox"
            checked={Boolean(prefs.autoSaveOnQueue)}
            onChange={(e) => handleTogglePref('autoSaveOnQueue', e.target.checked)}
            className="!w-4 !h-4 !p-0 rounded"
          />
          Auto-save dropped .3mf / .gcode files to local library when adding to Print Queue
        </label>
        <div />
        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer !mb-0 !normal-case !tracking-normal">
          <input
            type="checkbox"
            checked={Boolean(prefs.autoSaveOnCalc)}
            onChange={(e) => handleTogglePref('autoSaveOnCalc', e.target.checked)}
            className="!w-4 !h-4 !p-0 rounded"
          />
          Also auto-save when dropping files into Calculator (leave off to avoid archiving one-off quotes)
        </label>
      </div>

      {/* SECURITY GUARDRAILS SUMMARY */}
      <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200/70 text-[11px] font-semibold text-slate-500 flex items-center gap-2">
        <ShieldCheck size={15} className="text-emerald-600 shrink-0" />
        <span>
          Secured automatically: loopback <span className="font-mono">127.0.0.1</span> only, pairing token required, allowlisted slicers (no shell), and <span className="font-mono">.3mf/.stl/.gcode</span> files only inside your home directory.
        </span>
      </div>
    </div>
  );
};

export default LocalBridgeSettings;
