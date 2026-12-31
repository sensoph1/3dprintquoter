import React, { useState } from 'react';
import {
  CheckCircle2, XCircle, RotateCcw, Trash2, Download, Printer,
  FileBox, Clock, Search, AlertTriangle, ExternalLink, MessageSquare, Check, X, FileX2
} from 'lucide-react';
import {
  FAILURE_REASONS,
  computeItemFilamentMetrics,
  computePrintLogStats,
  formatHoursShort,
  formatPrintLogCSV,
  isSlicedGcodeFile,
} from '../utils/printScheduler';

const PrintLogView = ({
  queue = [],
  finishedItems = [],
  printers = [],
  filaments = [],
  settings,
  bridgePaired = false,
  onOpenInSlicer,
  onDeleteLibraryFile,
  onToggleTrackWaste,
  onUpdateLogItem,
  onRequeueToBacklog,
  onDeleteItem,
  onClearFinished,
}) => {
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'completed' | 'failed'
  const [printerFilter, setPrinterFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteDraft, setNoteDraft] = useState('');

  const trackWaste = Boolean(settings?.trackFilamentWaste);
  const logStats = computePrintLogStats(queue, printers, filaments);

  const filteredItems = finishedItems.filter((item) => {
    if (statusFilter !== 'all' && item.status !== statusFilter) return false;
    if (printerFilter !== 'all' && String(item.printerId ?? '') !== String(printerFilter)) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      const hay = `${item.title || ''} ${item.fileName || ''} ${item.failureReason || ''} ${item.notes || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const startEditNote = (item) => {
    setEditingNoteId(item.id);
    setNoteDraft(item.notes || '');
  };

  const saveNote = (itemId) => {
    onUpdateLogItem(itemId, { notes: noteDraft.trim() });
    setEditingNoteId(null);
    setNoteDraft('');
  };

  const handleExportCSV = () => {
    const csv = formatPrintLogCSV(filteredItems, printers, filaments, trackWaste);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `print-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* SUMMARY KPI CARDS */}
      <div className={`grid grid-cols-2 ${trackWaste ? 'md:grid-cols-4' : 'md:grid-cols-3'} gap-3.5`}>
        <div className="bg-emerald-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest block mb-1">
            Completed Prints
          </span>
          <span className="text-2xl font-black text-emerald-700">{logStats.totalCompleted}</span>
          <span className="block text-[10px] font-bold text-emerald-500">
            {logStats.successRatePct !== null ? `${logStats.successRatePct}% success rate` : 'No prints logged yet'}
          </span>
        </div>

        <div className="bg-red-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-red-400 uppercase tracking-widest block mb-1">
            Failed Prints
          </span>
          <span className="text-2xl font-black text-red-600">{logStats.totalFailed}</span>
          <span className="block text-[10px] font-bold text-red-400">
            {logStats.totalFinished > 0 ? `of ${logStats.totalFinished} total runs` : '0 logged'}
          </span>
        </div>

        <div className="bg-slate-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">
            Logged Print Hours
          </span>
          <span className="text-2xl font-black text-slate-800">
            {formatHoursShort(logStats.totalLoggedHours)}
          </span>
          <span className="block text-[10px] font-bold text-slate-400">
            {logStats.totalFilamentGrams > 0 ? `${logStats.totalFilamentGrams}g used` : 'Printer odometer'}
          </span>
        </div>

        {trackWaste && (
          <div className="bg-amber-50 p-4 rounded-2xl text-center">
            <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest block mb-1">
              Est. Wasted Filament
            </span>
            <span className="text-2xl font-black text-amber-800">{logStats.wastedGrams}g</span>
            <span className="block text-[10px] font-bold text-amber-600">
              ${logStats.wastedCost.toFixed(2)} est. material
            </span>
          </div>
        )}
      </div>

      {/* PER-PRINTER ODOMETER & SUCCESS RATE */}
      {logStats.perPrinter.length > 0 && logStats.totalFinished > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {logStats.perPrinter.map((p) => (
            <div
              key={String(p.printerId)}
              className="p-3.5 bg-white rounded-2xl border border-slate-200/80 shadow-xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-slate-800 text-xs flex items-center gap-1.5 truncate">
                  <Printer size={13} className="text-blue-500 shrink-0" />
                  <span className="truncate">{p.printerName}</span>
                </span>
                <span className="text-[10px] font-black text-slate-500 shrink-0">
                  {formatHoursShort(p.loggedHours)} logged
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                <span>
                  <span className="text-emerald-600 font-black">{p.completed}</span> ok •{' '}
                  <span className="text-red-500 font-black">{p.failed}</span> failed
                </span>
                <span className="font-black text-slate-700">
                  {p.successRatePct !== null ? `${p.successRatePct}%` : '—'}
                </span>
              </div>
              {p.successRatePct !== null && (
                <div className="w-full h-1.5 bg-red-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all"
                    style={{ width: `${p.successRatePct}%` }}
                  />
                </div>
              )}
              {trackWaste && p.wastedGrams > 0 && (
                <div className="text-[10px] font-bold text-amber-700">
                  Est. waste: {p.wastedGrams}g (${p.wastedCost.toFixed(2)})
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* FILTER & CONTROLS BAR */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 min-w-[160px] max-w-[260px]">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              placeholder="Search title, .3mf, reason, notes..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full !h-9 !pl-8 !pr-3 !py-0 !text-xs !rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-700"
            />
          </div>

          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl">
            {[
              { id: 'all', label: 'All' },
              { id: 'completed', label: 'Completed' },
              { id: 'failed', label: 'Failed' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                  statusFilter === opt.id
                    ? 'bg-white text-blue-600 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {printers.length > 0 && (
            <select
              value={printerFilter}
              onChange={(e) => setPrinterFilter(e.target.value)}
              className="!h-9 !py-0 !px-2.5 !text-xs !rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-700"
            >
              <option value="all">All Printers</option>
              {printers.map((p) => (
                <option key={p.id} value={String(p.id)}>{p.name}</option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600 cursor-pointer !mb-0 !normal-case !tracking-normal">
            <input
              type="checkbox"
              checked={trackWaste}
              onChange={(e) => onToggleTrackWaste(e.target.checked)}
              className="!w-3.5 !h-3.5 !p-0 rounded"
            />
            Track filament waste
          </label>

          {filteredItems.length > 0 && (
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white hover:bg-blue-600 text-[10px] font-black uppercase tracking-wider transition-colors"
            >
              <Download size={12} /> CSV
            </button>
          )}

          {finishedItems.length > 0 && (
            <button
              type="button"
              onClick={onClearFinished}
              className="text-[10px] font-black uppercase tracking-wider text-red-500 hover:underline"
            >
              Clear Log
            </button>
          )}
        </div>
      </div>

      {/* LOG LIST */}
      <div className="bg-white rounded-[2rem] border border-slate-200/80 shadow-xs overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-1">
            <div className="text-sm font-black text-slate-500">
              {finishedItems.length === 0 ? 'No prints logged yet' : 'No matching log entries'}
            </div>
            <div className="text-xs font-medium text-slate-400">
              {finishedItems.length === 0
                ? 'When you mark a plate Complete or Failed, it is logged here automatically.'
                : 'Try adjusting your search or filter.'}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredItems.map((item) => {
              const isFailed = item.status === 'failed';
              const printerName = printers.find(p => String(p.id) === String(item.printerId))?.name || 'Unassigned';
              const { totalGrams, totalCost } = computeItemFilamentMetrics(item, filaments);
              const failedPct = Math.max(0, Math.min(100, Number(item.failedAtPct ?? 50)));
              const wastedGrams = Math.round((totalGrams * (failedPct / 100)) * 10) / 10;
              const wastedCost = Math.round((totalCost * (failedPct / 100)) * 100) / 100;
              const slicedReady = item.isSlicedGcode || isSlicedGcodeFile(item.fileName, item.accuracy);

              return (
                <div
                  key={item.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {isFailed ? (
                      <XCircle size={18} className="text-red-500 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                    )}

                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-slate-800 text-sm truncate">{item.title}</span>
                        {item.qty > 1 && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-black">
                            ×{item.qty}
                          </span>
                        )}
                        <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${
                          isFailed ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {isFailed ? 'Failed' : 'Completed'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Printer size={11} className="text-slate-400" /> {printerName}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock size={11} className="text-slate-400" /> {formatHoursShort(item.hours)}
                        </span>
                        {totalGrams > 0 && <span>{totalGrams}g</span>}
                        {item.completedAt && (
                          <span className="text-slate-400">
                            {new Date(item.completedAt).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {item.fileName && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-mono truncate max-w-[260px] ${
                              slicedReady
                                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                                : 'bg-slate-50 border-slate-200 text-slate-600'
                            }`}
                          >
                            <FileBox size={10} className={slicedReady ? 'text-emerald-600 shrink-0' : 'text-slate-400 shrink-0'} />
                            <span className="truncate">{item.libraryFileName || item.fileName}</span>
                          </span>
                        )}

                        {bridgePaired && onDeleteLibraryFile && item.libraryFileName && (
                          <button
                            type="button"
                            onClick={() => onDeleteLibraryFile(item)}
                            title={`Delete "${item.libraryFileName}" from local library folder (keeps log entry)`}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-400 hover:border-red-300 hover:text-red-600 text-[10px] font-bold transition-colors"
                          >
                            <FileX2 size={10} /> Delete File
                          </button>
                        )}

                        {isFailed && (
                          <select
                            value={item.failureReason || ''}
                            onChange={(e) => onUpdateLogItem(item.id, { failureReason: e.target.value })}
                            className="!h-7 !py-0 !px-2 !text-[10px] !rounded-lg bg-red-50/70 border border-red-200 font-bold text-red-700"
                            title="Optional failure reason"
                          >
                            <option value="">Reason (optional)...</option>
                            {FAILURE_REASONS.map((r) => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </select>
                        )}

                        {isFailed && trackWaste && (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800">
                            <AlertTriangle size={10} className="text-amber-600" />
                            <span>Failed at</span>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={failedPct}
                              onChange={(e) => {
                                const val = Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0));
                                onUpdateLogItem(item.id, { failedAtPct: val });
                              }}
                              className="!w-14 !h-6 !px-1.5 !py-0 !text-[10px] !rounded bg-white border border-amber-300 font-black text-amber-900 text-center"
                              aria-label="Failed percentage"
                            />
                            <span>% ({wastedGrams}g • ${wastedCost.toFixed(2)})</span>
                          </span>
                        )}

                        {editingNoteId !== item.id && !item.notes && (
                          <button
                            type="button"
                            onClick={() => startEditNote(item)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-dashed border-slate-300 text-slate-400 hover:border-blue-400 hover:text-blue-600 text-[10px] font-bold transition-colors"
                          >
                            <MessageSquare size={10} /> + Add note
                          </button>
                        )}
                      </div>

                      {/* INLINE PRINT NOTES */}
                      {editingNoteId === item.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            saveNote(item.id);
                          }}
                          className="flex flex-wrap items-center gap-1.5 pt-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder='e.g. "Good print — needed 5mm brim & glue stick"'
                            className="flex-1 min-w-[200px] !h-8 !px-2.5 !py-0 !text-xs !rounded-lg bg-white border border-blue-300 font-medium text-slate-700"
                          />
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-[10px] font-black uppercase tracking-wider"
                          >
                            <Check size={11} /> Save
                          </button>
                          <button
                            type="button"
                            onClick={() => { setEditingNoteId(null); setNoteDraft(''); }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                            title="Cancel"
                          >
                            <X size={13} />
                          </button>
                        </form>
                      ) : item.notes ? (
                        <button
                          type="button"
                          onClick={() => startEditNote(item)}
                          title="Click to edit note"
                          className="mt-1 inline-flex items-start gap-1.5 text-left px-2.5 py-1 rounded-lg bg-amber-50/70 border border-amber-200/70 text-[11px] font-medium text-slate-700 hover:border-amber-400 transition-colors"
                        >
                          <MessageSquare size={11} className="text-amber-600 shrink-0 mt-0.5" />
                          <span>{item.notes}</span>
                        </button>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-end md:self-center">
                    {bridgePaired && onOpenInSlicer && (item.libraryFileName || item.fileName) && (
                      <button
                        type="button"
                        onClick={() => onOpenInSlicer(item)}
                        title="Open saved file in your local slicer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-[10px] font-black uppercase tracking-wider transition-colors"
                      >
                        <ExternalLink size={11} /> Open in Slicer
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRequeueToBacklog(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-600 text-[10px] font-black uppercase tracking-wider transition-colors"
                    >
                      <RotateCcw size={11} /> Add to To Be Printed
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      title="Delete log entry"
                      className="p-1.5 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default PrintLogView;
