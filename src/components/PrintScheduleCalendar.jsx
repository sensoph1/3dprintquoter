import React, { useState } from 'react';
import {
  ChevronLeft, ChevronRight, Calendar, Clock, Printer, Play,
  CheckCircle2, XCircle, RotateCcw, FileBox, Moon, X, Inbox, Pencil
} from 'lucide-react';
import PrintTimeEditor from './PrintTimeEditor';
import {
  buildTimelineWindow,
  computeOffHourBands,
  buildDayAgenda,
  evaluateEventDeadline,
  formatHoursShort,
  formatScheduleTime,
} from '../utils/printScheduler';
import { formatFilamentLabel } from '../utils/filamentPresets';

const PRINTER_DOT_COLORS = [
  '#2563eb', // blue
  '#7c3aed', // violet
  '#0d9488', // teal
  '#d97706', // amber
  '#e11d48', // rose
  '#0891b2', // cyan
];

const formatShortTime = (date) => {
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

const PrintScheduleCalendar = ({
  boards = [],
  backlogCount = 0,
  backlogHours = 0,
  onJumpToBoard,
  events = [],
  filaments = [],
  settings,
  now,
  viewMode = 'timeline', // 'timeline' | 'calendar'
  onStartPrint,
  onCompletePrint,
  onFailPrint,
  onUnstartPrint,
  onUpdateTiming,
}) => {
  const [rangeDays, setRangeDays] = useState(3);
  const [timelineOffset, setTimelineOffset] = useState(0);
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [showInspectorTimeEdit, setShowInspectorTimeEdit] = useState(false);

  // Resolve currently selected scheduled item (live from current boards)
  let selectedItem = null;
  let selectedPrinterName = '';
  if (selectedItemId !== null) {
    for (const board of boards) {
      const found = (board.items || []).find(i => i.id === selectedItemId);
      if (found) {
        selectedItem = found;
        selectedPrinterName = board.printer?.name || 'Unassigned';
        break;
      }
    }
  }

  const timeline = buildTimelineWindow(now, rangeDays, timelineOffset);
  const offHourBands = computeOffHourBands(timeline.windowStart, timeline.windowEnd, settings);

  // Events whose 8:00 AM morning deadline falls inside the timeline window
  const timelineEvents = (events || [])
    .map((ev) => {
      if (!ev?.date) return null;
      const parts = String(ev.date).split('-').map(Number);
      if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
      const evTime = new Date(parts[0], parts[1] - 1, parts[2], 8, 0, 0, 0).getTime();
      if (evTime < timeline.windowStart.getTime() || evTime > timeline.windowEnd.getTime()) return null;
      const leftPct = ((evTime - timeline.windowStart.getTime()) / Math.max(1, timeline.totalMs)) * 100;
      return { ...ev, leftPct };
    })
    .filter(Boolean);

  const weekDays = buildDayAgenda(boards, events, now, 7, weekOffset);
  const weekRangeLabel = weekDays.length > 0
    ? `${weekDays[0].monthShort} ${weekDays[0].dayNumber} – ${weekDays[weekDays.length - 1].monthShort} ${weekDays[weekDays.length - 1].dayNumber}`
    : '';

  const renderInspector = () => {
    if (!selectedItem) return null;
    const isPrinting = selectedItem.status === 'printing';
    const linkedEvent = selectedItem.eventId ? events.find(e => e.id === selectedItem.eventId) : null;
    const deadline = linkedEvent ? evaluateEventDeadline(selectedItem.scheduledEnd, linkedEvent) : null;

    return (
      <div className="bg-white rounded-2xl border border-blue-200 shadow-sm p-4 space-y-3 animate-in fade-in duration-200">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {isPrinting ? (
                <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[9px] font-black uppercase tracking-wider">
                  Printing {selectedItem.progressPct}%
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 text-[9px] font-black uppercase tracking-wider">
                  Queued
                </span>
              )}
              <h4 className="font-black text-slate-800 text-sm truncate">{selectedItem.title}</h4>
              {selectedItem.qty > 1 && (
                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-black">
                  ×{selectedItem.qty}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Printer size={12} className="text-slate-400" /> {selectedPrinterName}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock size={12} className="text-slate-400" />
                {formatHoursShort(selectedItem.hours)} ({formatScheduleTime(selectedItem.scheduledStart, now)} → {formatScheduleTime(selectedItem.scheduledEnd, now)})
              </span>
              {onUpdateTiming && (
                <button
                  type="button"
                  onClick={() => setShowInspectorTimeEdit(prev => !prev)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black transition-colors ${
                    showInspectorTimeEdit
                      ? (isPrinting ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white')
                      : (isPrinting
                        ? 'bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                        : 'bg-slate-50 border border-slate-200 text-slate-600 hover:border-blue-300 hover:text-blue-600')
                  }`}
                >
                  <Pencil size={9} /> {isPrinting ? 'Edit Time' : 'Edit Duration'}
                </button>
              )}
              {selectedItem.fileName && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                  <FileBox size={11} className="text-blue-500" /> {selectedItem.fileName}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => { setSelectedItemId(null); setShowInspectorTimeEdit(false); }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            title="Close details"
          >
            <X size={15} />
          </button>
        </div>

        {showInspectorTimeEdit && onUpdateTiming && (
          <PrintTimeEditor
            key={selectedItem.id}
            item={selectedItem}
            onApplyTiming={onUpdateTiming}
            onClose={() => setShowInspectorTimeEdit(false)}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {(selectedItem.materials || []).map((m, idx) => {
              const spool = filaments.find(f => String(f.id) === String(m.filamentId));
              return (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[10px] font-semibold text-slate-600"
                >
                  {spool?.color && (
                    <span
                      className="w-2 h-2 rounded-full border border-slate-300 shrink-0"
                      style={{ backgroundColor: spool.color }}
                    />
                  )}
                  {spool ? formatFilamentLabel(spool) : 'Filament'} • {m.grams}g
                </span>
              );
            })}
            {deadline && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black ${
                  deadline.status === 'late'
                    ? 'bg-red-100 text-red-700'
                    : deadline.status === 'tight'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                <Calendar size={10} /> {deadline.eventName}: {deadline.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {isPrinting ? (
              <>
                <button
                  type="button"
                  onClick={() => onCompletePrint(selectedItem)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] font-black uppercase tracking-wider transition-colors"
                >
                  <CheckCircle2 size={10} /> Complete
                </button>
                <button
                  type="button"
                  onClick={() => onFailPrint(selectedItem)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 text-[10px] font-black uppercase tracking-wider transition-colors"
                >
                  <XCircle size={10} /> Failed
                </button>
                <button
                  type="button"
                  onClick={() => onUnstartPrint(selectedItem)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 text-[10px] font-black uppercase tracking-wider transition-colors"
                >
                  <RotateCcw size={10} /> Cancel
                </button>
              </>
            ) : selectedItem.canStart ? (
              <>
                <button
                  type="button"
                  onClick={() => onStartPrint(selectedItem)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-[10px] font-black uppercase tracking-wider transition-colors"
                >
                  <Play size={10} /> Start Print
                </button>
                <button
                  type="button"
                  onClick={() => onCompletePrint(selectedItem)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] font-black uppercase tracking-wider transition-colors"
                >
                  <CheckCircle2 size={10} /> Complete
                </button>
              </>
            ) : (
              <span className="text-[10px] font-bold text-slate-400 italic">
                Waiting in queue (#{(selectedItem.slotIndex ?? 1) + 1})
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderBacklogNotice = () => {
    if (!backlogCount) return null;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-indigo-50 border border-indigo-200/80 text-indigo-800 text-xs font-bold">
        <span className="inline-flex items-center gap-2">
          <Inbox size={14} className="text-indigo-600 shrink-0" />
          <span>
            <span className="font-black">{backlogCount} {backlogCount === 1 ? 'plate' : 'plates'}</span> ({formatHoursShort(backlogHours)}) still in <span className="font-black">To Be Printed</span> — assign them to a printer to schedule on this view.
          </span>
        </span>
        {onJumpToBoard && (
          <button
            type="button"
            onClick={onJumpToBoard}
            className="px-3 py-1 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 text-[10px] font-black uppercase tracking-wider transition-colors"
          >
            Assign on Board
          </button>
        )}
      </div>
    );
  };

  if (viewMode === 'calendar') {
    return (
      <div className="space-y-4">
        {renderBacklogNotice()}
        {/* WEEK NAVIGATION BAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWeekOffset(prev => prev - 7)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-600 transition-colors"
              title="Previous 7 days"
            >
              <ChevronLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-colors ${
                weekOffset === 0
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset(prev => prev + 7)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-600 transition-colors"
              title="Next 7 days"
            >
              <ChevronRight size={15} />
            </button>
            <span className="text-xs font-black text-slate-700 ml-1">{weekRangeLabel}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold text-slate-500">
            {boards.map((b, idx) => (
              <span key={String(b.printer.id ?? 'unassigned')} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: PRINTER_DOT_COLORS[idx % PRINTER_DOT_COLORS.length] }}
                />
                {b.printer.name}
              </span>
            ))}
          </div>
        </div>

        {/* 7-DAY AGENDA GRID */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          {weekDays.map((day) => (
            <div
              key={day.dateKey}
              className={`rounded-2xl border flex flex-col min-h-[240px] overflow-hidden ${
                day.isToday
                  ? 'bg-blue-50/30 border-blue-300 shadow-xs'
                  : 'bg-white border-slate-200/80'
              }`}
            >
              {/* Day Header */}
              <div className={`px-3 py-2.5 border-b flex items-center justify-between gap-1 ${
                day.isToday ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50/80 border-slate-100'
              }`}>
                <div>
                  <div className={`text-[10px] font-black uppercase tracking-wider ${
                    day.isToday ? 'text-blue-100' : 'text-slate-400'
                  }`}>
                    {day.isToday ? 'Today' : day.isTomorrow ? 'Tomorrow' : day.weekday}
                  </div>
                  <div className={`text-sm font-black leading-tight ${
                    day.isToday ? 'text-white' : 'text-slate-800'
                  }`}>
                    {day.monthShort} {day.dayNumber}
                  </div>
                </div>
                {day.totalHours > 0 && (
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-black ${
                    day.isToday ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'
                  }`}>
                    {formatHoursShort(day.totalHours)}
                  </span>
                )}
              </div>

              {/* Day Content */}
              <div className="p-2 space-y-2 flex-1">
                {/* Event Deadlines on this day */}
                {day.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-2 py-1.5 rounded-xl bg-amber-100/90 border border-amber-300 text-amber-900 text-[10px] font-black flex items-center gap-1.5"
                    title={`Event: ${ev.name}`}
                  >
                    <Calendar size={11} className="text-amber-700 shrink-0" />
                    <span className="truncate">{ev.name}</span>
                  </div>
                ))}

                {day.items.length === 0 ? (
                  <div className="py-6 text-center text-[10px] font-semibold text-slate-300 italic">
                    Open
                  </div>
                ) : (
                  day.items.map((item) => {
                    const isPrinting = item.status === 'printing';
                    const isSelected = selectedItemId === item.id;
                    const dotColor = PRINTER_DOT_COLORS[item.printerColorIndex % PRINTER_DOT_COLORS.length];

                    let timeLabel = '';
                    if (item.startsToday && item.endsToday) {
                      timeLabel = `${formatShortTime(item.scheduledStart)} → ${formatShortTime(item.scheduledEnd)}`;
                    } else if (item.startsToday && !item.endsToday) {
                      timeLabel = `Starts ${formatShortTime(item.scheduledStart)} → overnight`;
                    } else if (!item.startsToday && item.endsToday) {
                      timeLabel = `Cont. → done ${formatShortTime(item.scheduledEnd)}`;
                    } else {
                      timeLabel = 'Running all day';
                    }

                    return (
                      <button
                        key={`${day.dateKey}-${item.id}`}
                        type="button"
                        onClick={() => setSelectedItemId(isSelected ? null : item.id)}
                        className={`w-full text-left p-2 rounded-xl border transition-all space-y-1 ${
                          isSelected
                            ? 'ring-2 ring-blue-500 border-blue-400 bg-blue-50/70'
                            : isPrinting
                              ? 'bg-emerald-50/80 border-emerald-200 hover:border-emerald-400'
                              : 'bg-slate-50/80 border-slate-200/80 hover:border-blue-300 hover:bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-slate-500 truncate">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: isPrinting ? '#10b981' : dotColor }}
                            />
                            <span className="truncate">{item.printerName}</span>
                          </span>
                          {isPrinting && (
                            <span className="text-[8px] font-black uppercase px-1.5 py-0.5 rounded bg-emerald-600 text-white shrink-0">
                              {item.progressPct}%
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-black text-slate-800 leading-snug line-clamp-2">
                          {item.title}
                        </div>
                        <div className="text-[9px] font-semibold text-slate-500">
                          {timeLabel}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ))}
        </div>

        {renderInspector()}
      </div>
    );
  }

  // --- TIMELINE (GANTT) VIEW ---
  return (
    <div className="space-y-4">
      {renderBacklogNotice()}
      {/* TIMELINE CONTROLS BAR */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-3 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-slate-100 p-0.5 rounded-xl">
            {[
              { days: 1, label: '24h' },
              { days: 3, label: '3 Days' },
              { days: 7, label: '7 Days' },
            ].map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => {
                  setRangeDays(opt.days);
                  setTimelineOffset(0);
                }}
                className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                  rangeDays === opt.days
                    ? 'bg-white text-blue-600 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 ml-1">
            <button
              type="button"
              onClick={() => setTimelineOffset(prev => prev - rangeDays)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-600 transition-colors"
              title={`Previous ${rangeDays} ${rangeDays === 1 ? 'day' : 'days'}`}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => setTimelineOffset(0)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-colors ${
                timelineOffset === 0
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setTimelineOffset(prev => prev + rangeDays)}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:border-blue-400 hover:text-blue-600 transition-colors"
              title={`Next ${rangeDays} ${rangeDays === 1 ? 'day' : 'days'}`}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[10px] font-bold text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Printing
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" /> Queued
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-500" /> Now
          </span>
          {settings?.useActiveHours && (
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Moon size={11} /> Shaded = off-hours
            </span>
          )}
        </div>
      </div>

      {/* GANTT CHART CONTAINER */}
      <div className="bg-white rounded-[2rem] border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[720px]">
            {/* Day & Hour Header Row */}
            <div className="flex border-b border-slate-200 bg-slate-50/80">
              <div className="w-44 shrink-0 px-4 py-3 border-r border-slate-200 text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center">
                Printer
              </div>
              <div className="flex-1 relative">
                {/* Day Headers */}
                <div className="relative h-7 border-b border-slate-200/80">
                  {timeline.days.map((day) => (
                    <div
                      key={day.dateKey}
                      style={{ left: `${day.leftPct}%`, width: `${day.widthPct}%` }}
                      className={`absolute top-0 bottom-0 px-2 flex items-center border-r border-slate-200/70 text-[11px] font-black truncate ${
                        day.isToday ? 'bg-blue-50/70 text-blue-700' : 'text-slate-600'
                      }`}
                    >
                      {day.isToday ? `Today • ${day.shortLabel}` : day.label}
                    </div>
                  ))}
                </div>

                {/* Hour Tick Labels */}
                <div className="relative h-6">
                  {timeline.hourTicks.map((tick) => (
                    <span
                      key={tick.hourOffset}
                      style={{ left: `${tick.leftPct}%` }}
                      className={`absolute top-1 text-[9px] font-bold pl-1 select-none ${
                        tick.isMidnight ? 'text-slate-600 font-black' : 'text-slate-400'
                      }`}
                    >
                      {tick.label}
                    </span>
                  ))}
                </div>

                {/* Event Deadline Pills */}
                {timelineEvents.map((ev) => (
                  <div
                    key={ev.id}
                    style={{ left: `${ev.leftPct}%` }}
                    className="absolute top-0.5 -translate-x-1/2 z-20 pointer-events-none"
                  >
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500 text-white text-[9px] font-black shadow-xs whitespace-nowrap">
                      <Calendar size={9} /> {ev.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Printer Rows */}
            <div className="divide-y divide-slate-100">
              {boards.map((board, boardIdx) => {
                const winStartMs = timeline.windowStart.getTime();
                const winEndMs = timeline.windowEnd.getTime();
                const dotColor = PRINTER_DOT_COLORS[boardIdx % PRINTER_DOT_COLORS.length];

                return (
                  <div key={String(board.printer.id ?? 'unassigned')} className="flex min-h-[76px]">
                    {/* Left Printer Info Cell */}
                    <div className="w-44 shrink-0 px-4 py-3 border-r border-slate-200/80 bg-slate-50/40 flex flex-col justify-center">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: board.printingCount > 0 ? '#10b981' : dotColor }}
                        />
                        <span className="font-black text-slate-800 text-xs truncate">{board.printer.name}</span>
                      </div>
                      <span className="text-[10px] font-semibold text-slate-400 mt-0.5">
                        {board.activeCount > 0
                          ? `${board.activeCount} ${board.activeCount === 1 ? 'plate' : 'plates'} • ${formatHoursShort(board.remainingHours)}`
                          : 'Idle'}
                      </span>
                    </div>

                    {/* Timeline Track */}
                    <div className="flex-1 relative py-3">
                      {/* Off-hour shading bands */}
                      {offHourBands.map((band, bIdx) => (
                        <div
                          key={bIdx}
                          style={{ left: `${band.leftPct}%`, width: `${band.widthPct}%` }}
                          className="absolute inset-y-0 bg-slate-100/80 pointer-events-none"
                        />
                      ))}

                      {/* Vertical hour & midnight gridlines */}
                      {timeline.hourTicks.map((tick) => (
                        <div
                          key={tick.hourOffset}
                          style={{ left: `${tick.leftPct}%` }}
                          className={`absolute inset-y-0 pointer-events-none ${
                            tick.isMidnight
                              ? 'border-l border-slate-300/80'
                              : 'border-l border-slate-100'
                          }`}
                        />
                      ))}

                      {/* Event Deadline Vertical Dashed Lines */}
                      {timelineEvents.map((ev) => (
                        <div
                          key={ev.id}
                          style={{ left: `${ev.leftPct}%` }}
                          className="absolute inset-y-0 border-l-2 border-dashed border-amber-400 z-10 pointer-events-none"
                        />
                      ))}

                      {/* Live "Now" Vertical Line */}
                      {timeline.nowPct !== null && (
                        <div
                          style={{ left: `${timeline.nowPct}%` }}
                          className="absolute inset-y-0 border-l-2 border-red-500 z-20 pointer-events-none"
                        >
                          <span className="w-2 h-2 rounded-full bg-red-500 block -ml-[5px] -mt-0.5" />
                        </div>
                      )}

                      {/* Plate Bars */}
                      <div className="relative h-12">
                        {(() => {
                          const visibleBars = (board.items || [])
                            .filter(item => item.scheduledStart && item.scheduledEnd)
                            .map((item) => {
                              const startMs = item.scheduledStart.getTime();
                              const endMs = item.scheduledEnd.getTime();
                              if (endMs <= winStartMs || startMs >= winEndMs) return null;
                              const clampedStart = Math.max(winStartMs, startMs);
                              const clampedEnd = Math.min(winEndMs, endMs);
                              const rawLeftPct = ((clampedStart - winStartMs) / Math.max(1, timeline.totalMs)) * 100;
                              const rawWidthPct = ((clampedEnd - clampedStart) / Math.max(1, timeline.totalMs)) * 100;
                              return {
                                item,
                                startMs,
                                endMs,
                                rawLeftPct,
                                rawWidthPct,
                              };
                            })
                            .filter(Boolean);

                          return visibleBars.map((bar, barIdx) => {
                            const { item, startMs, endMs, rawLeftPct, rawWidthPct } = bar;
                            const nextBar = visibleBars[barIdx + 1];
                            const leftPct = rawLeftPct;

                            // Keep a tiny visibility floor for very short prints without ever overlapping the next plate
                            let widthPct = Math.max(0.45, rawWidthPct);
                            if (nextBar) {
                              const maxSpan = Math.max(0.25, nextBar.rawLeftPct - rawLeftPct - 0.12);
                              widthPct = Math.min(widthPct, maxSpan);
                            } else {
                              widthPct = Math.min(widthPct, Math.max(0.25, 100 - leftPct));
                            }

                            const isPrinting = item.status === 'printing';
                            const isSelected = selectedItemId === item.id;
                            const startsBefore = startMs < winStartMs;
                            const endsAfter = endMs > winEndMs;
                            const isNarrow = widthPct < 3.5;
                            const firstSpool = item.materials?.[0]
                              ? filaments.find(f => String(f.id) === String(item.materials[0].filamentId))
                              : null;

                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setSelectedItemId(isSelected ? null : item.id)}
                                title={`${item.title} • ${formatHoursShort(item.hours)} (${formatScheduleTime(item.scheduledStart, now)} → ${formatScheduleTime(item.scheduledEnd, now)})`}
                                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                className={`absolute top-1 bottom-1 z-10 overflow-hidden text-left flex flex-col justify-center transition-all border ${
                                  isNarrow ? 'px-0.5' : 'px-2'
                                } ${
                                  startsBefore ? 'rounded-l-none' : 'rounded-l-lg'
                                } ${
                                  endsAfter ? 'rounded-r-none' : 'rounded-r-lg'
                                } ${
                                  isSelected
                                    ? 'ring-2 ring-slate-900 shadow-md z-30'
                                    : 'hover:brightness-95 shadow-xs'
                                } ${
                                  isPrinting
                                    ? 'bg-emerald-500 border-emerald-600 text-white'
                                    : 'bg-blue-600 border-blue-700 text-white'
                                }`}
                              >
                                {/* Subtle progress overlay for printing items */}
                                {isPrinting && item.progressPct > 0 && (
                                  <div
                                    className="absolute inset-y-0 left-0 bg-emerald-700/35 pointer-events-none"
                                    style={{ width: `${item.progressPct}%` }}
                                  />
                                )}
                                {!isNarrow && (
                                  <>
                                    <div className="relative flex items-center gap-1 min-w-0">
                                      {firstSpool?.color && (
                                        <span
                                          className="w-2 h-2 rounded-full border border-white/70 shrink-0"
                                          style={{ backgroundColor: firstSpool.color }}
                                        />
                                      )}
                                      <span className="text-[10px] font-black truncate leading-tight">
                                        {item.title}
                                      </span>
                                    </div>
                                    <div className="relative text-[9px] font-semibold text-white/85 truncate leading-tight">
                                      {formatHoursShort(item.hours)}
                                    </div>
                                  </>
                                )}
                              </button>
                            );
                          });
                        })()}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {!selectedItem && (
        <div className="text-[11px] font-semibold text-slate-400 text-center">
          Click any plate bar on the timeline to inspect filaments, file name, or mark Start / Complete / Failed.
        </div>
      )}

      {renderInspector()}
    </div>
  );
};

export default PrintScheduleCalendar;
