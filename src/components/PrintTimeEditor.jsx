import React, { useState } from 'react';
import { Clock, Check, X } from 'lucide-react';
import {
  toDatetimeLocalValue,
  computeSyncedRemainingTiming,
} from '../utils/printScheduler';

const PrintTimeEditor = ({ item, onApplyTiming, onClose }) => {
  const isPrinting = item.status === 'printing';
  const initialTotalMins = Math.max(1, Math.round((Number(item.hours) || 0) * 60));
  const initialRemMins = Math.max(0, Math.round((Number(item.remainingHours) || 0) * 60));

  const [durHours, setDurHours] = useState(() => String(Math.floor(initialTotalMins / 60)));
  const [durMins, setDurMins] = useState(() => String(initialTotalMins % 60));
  const [startedLocal, setStartedLocal] = useState(() =>
    toDatetimeLocalValue(item.startedAt || new Date())
  );
  const [remHours, setRemHours] = useState(() => String(Math.floor(initialRemMins / 60)));
  const [remMins, setRemMins] = useState(() => String(initialRemMins % 60));

  const handleSaveDuration = (e) => {
    e.preventDefault();
    const h = Math.max(0, parseInt(durHours, 10) || 0);
    const m = Math.max(0, parseInt(durMins, 10) || 0);
    const totalHours = Math.max(0.05, Math.round((h + m / 60) * 100) / 100);
    onApplyTiming(item.id, { hours: totalHours });
    if (onClose) onClose();
  };

  const handleSaveStartTime = (e) => {
    e.preventDefault();
    if (!startedLocal) return;
    const parsed = new Date(startedLocal);
    if (Number.isNaN(parsed.getTime())) return;
    onApplyTiming(item.id, { startedAt: parsed.toISOString() });
    if (onClose) onClose();
  };

  const handleSyncRemaining = (e) => {
    e.preventDefault();
    const h = Math.max(0, parseInt(remHours, 10) || 0);
    const m = Math.max(0, parseInt(remMins, 10) || 0);
    const totalRemHours = h + m / 60;
    const updates = computeSyncedRemainingTiming(item.hours, totalRemHours, new Date());
    onApplyTiming(item.id, updates);
    if (onClose) onClose();
  };

  const handleNudge = (deltaMinutes) => {
    const base = item.startedAt ? new Date(item.startedAt) : new Date();
    const baseMs = Number.isNaN(base.getTime()) ? new Date().getTime() : base.getTime();
    const nextStart = new Date(baseMs + deltaMinutes * 60000);
    setStartedLocal(toDatetimeLocalValue(nextStart));
    onApplyTiming(item.id, { startedAt: nextStart.toISOString() });
  };

  return (
    <div className={`p-3 rounded-xl bg-white border shadow-xs space-y-2.5 animate-in fade-in duration-150 ${
      isPrinting ? 'border-emerald-200/90' : 'border-blue-200/90'
    }`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-[10px] font-black uppercase tracking-widest flex items-center gap-1 ${
          isPrinting ? 'text-emerald-700' : 'text-blue-700'
        }`}>
          <Clock size={11} /> {isPrinting ? 'Adjust Print Timing' : 'Edit Print Duration'}
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-0.5 rounded text-slate-400 hover:text-slate-600"
            title="Close"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {/* Total Duration (Available on all plates: To Be Printed, Queued, and Printing) */}
      <form onSubmit={handleSaveDuration} className="flex flex-wrap items-end gap-2">
        <div>
          <label className="!text-[9px] font-black uppercase tracking-widest text-slate-400 block !mb-1">
            Total Duration
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min="0"
              max="240"
              value={durHours}
              onChange={(e) => setDurHours(e.target.value)}
              className="!w-20 !h-9 !px-2.5 !py-0 !text-sm !rounded-lg bg-slate-50 border border-slate-200 font-bold text-slate-800 text-center"
              aria-label="Duration hours"
            />
            <span className="text-xs font-bold text-slate-500">h</span>
            <input
              type="number"
              min="0"
              max="59"
              value={durMins}
              onChange={(e) => setDurMins(e.target.value)}
              className="!w-20 !h-9 !px-2.5 !py-0 !text-sm !rounded-lg bg-slate-50 border border-slate-200 font-bold text-slate-800 text-center"
              aria-label="Duration minutes"
            />
            <span className="text-xs font-bold text-slate-500">m</span>
          </div>
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-slate-900 text-white hover:bg-blue-600 text-[10px] font-black uppercase tracking-wider transition-colors shrink-0"
        >
          <Check size={11} /> Set Duration
        </button>
      </form>

      {isPrinting && (
        <>
          {/* Actual Start Time */}
          <form onSubmit={handleSaveStartTime} className="flex flex-wrap items-end gap-2 pt-2 border-t border-slate-100">
            <div className="flex-1 min-w-[200px] max-w-[250px]">
              <label className="!text-[9px] font-black uppercase tracking-widest text-slate-400 block !mb-1">
                Actual Start Time
              </label>
              <input
                type="datetime-local"
                value={startedLocal}
                onChange={(e) => setStartedLocal(e.target.value)}
                className="w-full !h-9 !px-2.5 !py-0 !text-xs !rounded-lg bg-slate-50 border border-slate-200 font-bold text-slate-700"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] font-black uppercase tracking-wider transition-colors shrink-0"
            >
              <Check size={11} /> Set Start
            </button>
          </form>

          {/* Sync Remaining Time (from Bambu Studio / Handy) */}
          <form onSubmit={handleSyncRemaining} className="flex flex-wrap items-end gap-2 pt-2 border-t border-slate-100">
            <div>
              <label className="!text-[9px] font-black uppercase tracking-widest text-slate-400 block !mb-1">
                Or Sync Time Left (Bambu Handy)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min="0"
                  max="240"
                  value={remHours}
                  onChange={(e) => setRemHours(e.target.value)}
                  className="!w-20 !h-9 !px-2.5 !py-0 !text-sm !rounded-lg bg-slate-50 border border-slate-200 font-bold text-slate-800 text-center"
                  aria-label="Remaining hours"
                />
                <span className="text-xs font-bold text-slate-500">h</span>
                <input
                  type="number"
                  min="0"
                  max="59"
                  value={remMins}
                  onChange={(e) => setRemMins(e.target.value)}
                  className="!w-20 !h-9 !px-2.5 !py-0 !text-sm !rounded-lg bg-slate-50 border border-slate-200 font-bold text-slate-800 text-center"
                  aria-label="Remaining minutes"
                />
                <span className="text-xs font-bold text-slate-500">m left</span>
              </div>
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1 h-9 px-3 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-[10px] font-black uppercase tracking-wider transition-colors shrink-0"
            >
              <Check size={11} /> Sync
            </button>
          </form>

          {/* Quick Nudge */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 mr-1">
              Nudge Finish:
            </span>
            {[-30, -15, 15, 30].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => handleNudge(mins)}
                className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-black transition-colors"
              >
                {mins > 0 ? `+${mins}m` : `${mins}m`}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default PrintTimeEditor;
