/**
 * Pure scheduling engine for the Print Queue & .3mf Print Scheduler.
 * Chains queued plates per printer with changeover buffer and optional active swap hours
 * (prints already running continue overnight; plate swaps wait for the morning active window).
 */

import { formatFilamentLabel } from './filamentPresets.js';

export const DEFAULT_QUEUE_SETTINGS = {
  swapBufferMinutes: 15,
  useActiveHours: false,
  activeStartHour: 7,
  activeEndHour: 22,
  localPrintFolder: '',
  trackFilamentWaste: false,
};

export const FAILURE_REASONS = [
  'Bed Adhesion',
  'Spaghetti',
  'Clog / Jam',
  'Filament Runout',
  'Power / Crash',
  'Layer Shift',
  'Other',
];

/**
 * Determine whether a queue item is linked to a sliced G-code file ready for a printer / LAN bridge.
 */
export const isSlicedGcodeFile = (fileName = '', accuracy = '') => {
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.gcode.3mf') || lower.endsWith('.gcode') || lower.endsWith('.gco')) {
    return true;
  }
  return accuracy === 'exact' && lower.endsWith('.3mf');
};

export const getQueueSettings = (library) => ({
  ...DEFAULT_QUEUE_SETTINGS,
  ...(library?.queueSettings || {}),
});

/**
 * Advance a candidate start Date into the active swap window [activeStartHour, activeEndHour).
 * Prints already running finish overnight; only new plate starts wait for the active window.
 */
export const advanceToActiveWindow = (dateInput, settings = DEFAULT_QUEUE_SETTINGS) => {
  const d = new Date(dateInput.getTime());
  if (!settings?.useActiveHours) return d;

  const rawStart = Number(settings.activeStartHour);
  const rawEnd = Number(settings.activeEndHour);
  const startH = Math.max(0, Math.min(23, Number.isFinite(rawStart) ? rawStart : 7));
  const endH = Math.max(1, Math.min(24, Number.isFinite(rawEnd) ? rawEnd : 22));
  if (startH >= endH) return d;

  const hourFloat = d.getHours() + d.getMinutes() / 60;
  if (hourFloat < startH) {
    d.setHours(startH, 0, 0, 0);
  } else if (hourFloat >= endH) {
    d.setDate(d.getDate() + 1);
    d.setHours(startH, 0, 0, 0);
  }
  return d;
};

/**
 * Format duration hours as "4h 30m" / "45m".
 */
export const formatHoursShort = (hours) => {
  const totalMins = Math.round(Math.max(0, Number(hours) || 0) * 60);
  if (totalMins <= 0) return '0m';
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

/**
 * Format a Date into a human-friendly schedule timestamp like "Today 4:30 PM", "Tomorrow 9:15 AM", or "Thu 2:00 PM".
 */
export const formatScheduleTime = (date, now = new Date()) => {
  if (!date || Number.isNaN(date.getTime())) return '—';
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfTarget = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayDiff = Math.round((startOfTarget - startOfToday) / 86400000);
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  if (dayDiff === 0) return `Today ${timeStr}`;
  if (dayDiff === 1) return `Tomorrow ${timeStr}`;
  if (dayDiff > 1 && dayDiff <= 6) {
    const weekday = date.toLocaleDateString([], { weekday: 'short' });
    return `${weekday} ${timeStr}`;
  }
  const dateStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateStr}, ${timeStr}`;
};

/**
 * Compare a scheduled finish Date against an Event's date (morning of event at 8 AM).
 */
export const evaluateEventDeadline = (scheduledEnd, event) => {
  if (!scheduledEnd || !event?.date) return null;
  const parts = String(event.date).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  // Event starts morning of event.date (8:00 AM local)
  const deadline = new Date(parts[0], parts[1] - 1, parts[2], 8, 0, 0, 0);
  const diffHours = (deadline.getTime() - scheduledEnd.getTime()) / 3600000;

  if (diffHours < 0) {
    const lateHours = Math.abs(diffHours);
    const label = lateHours >= 24
      ? `${Math.ceil(lateHours / 24)}d late`
      : `${Math.ceil(lateHours)}h late`;
    return { status: 'late', label, eventName: event.name };
  }
  if (diffHours < 24) {
    return { status: 'tight', label: `${Math.max(1, Math.floor(diffHours))}h buffer`, eventName: event.name };
  }
  const daysEarly = Math.floor(diffHours / 24);
  return { status: 'on-track', label: `Ready ${daysEarly}d early`, eventName: event.name };
};

/**
 * Check whether a printer_live_status row from the local LAN bridge is online and fresh (within 3 minutes).
 */
export const isLiveStatusFresh = (liveRow, now = new Date(), maxAgeMs = 180000) => {
  if (!liveRow || !liveRow.online || !liveRow.updated_at) return false;
  const updatedMs = new Date(liveRow.updated_at).getTime();
  if (Number.isNaN(updatedMs)) return false;
  return (now.getTime() - updatedMs) <= maxAgeMs;
};

/**
 * Compute per-printer schedules for all active (`printing` and `queued`) print queue items.
 * When live telemetry from the local Bambu LAN bridge is fresh and RUNNING, Slot #1 automatically
 * uses the printer's exact progress % and remaining minutes so downstream ETAs stay accurate.
 */
export const computePrinterSchedules = (
  queueItems = [],
  printers = [],
  settings = DEFAULT_QUEUE_SETTINGS,
  now = new Date(),
  liveStatusMap = {}
) => {
  const swapMs = Math.max(0, Number(settings?.swapBufferMinutes) || 0) * 60000;
  const activeItems = (queueItems || []).filter(
    item => item.status === 'printing' || item.status === 'queued'
  );

  // Build map of printerId -> items (preserving printing first, then queue order)
  const printerIds = new Set((printers || []).map(p => String(p.id)));
  const buckets = new Map();
  for (const p of printers || []) {
    buckets.set(String(p.id), []);
  }
  const unassigned = [];

  for (const item of activeItems) {
    const pid = item.printerId !== null && item.printerId !== undefined ? String(item.printerId) : null;
    if (pid && printerIds.has(pid)) {
      buckets.get(pid).push(item);
    } else {
      unassigned.push(item);
    }
  }

  const scheduleList = (items, liveRow = null) => {
    const printing = items.filter(i => i.status === 'printing');
    const queued = items.filter(i => i.status === 'queued');
    // Enforce at most one active printing plate at Slot #1; any extra stay ordered behind it
    const activeTop = printing.slice(0, 1);
    const overflowPrinting = printing.slice(1).map(i => ({ ...i, status: 'queued', startedAt: null }));
    const ordered = [...activeTop, ...overflowPrinting, ...queued];
    const hasActivePrint = activeTop.length > 0;
    const isLiveOnline = isLiveStatusFresh(liveRow, now);
    const liveState = String(liveRow?.gcode_state || '').toUpperCase();
    const isLiveRunning = isLiveOnline && (liveState === 'RUNNING' || liveState === 'PREPARE' || liveState === 'PAUSE');

    let cursor = new Date(now.getTime());
    let totalRemainingHours = 0;
    let totalHours = 0;
    const scheduled = [];

    ordered.forEach((item, idx) => {
      const durationHours = Math.max(0.05, Number(item.hours) || 0);
      const durationMs = durationHours * 3600000;
      totalHours += durationHours;

      let scheduledStart;
      let scheduledEnd;
      let progressPct = 0;
      let remainingHours = durationHours;
      let isLiveSynced = false;

      if (item.status === 'printing') {
        const started = item.startedAt ? new Date(item.startedAt) : new Date(now.getTime());
        scheduledStart = Number.isNaN(started.getTime()) ? new Date(now.getTime()) : started;
        if (idx === 0 && isLiveRunning && typeof liveRow.remaining_minutes === 'number') {
          const liveRemMs = Math.max(0, liveRow.remaining_minutes) * 60000;
          scheduledEnd = new Date(now.getTime() + liveRemMs);
          remainingHours = liveRemMs / 3600000;
          progressPct = Math.max(0, Math.min(100, Math.round(Number(liveRow.progress_pct) || 0)));
          isLiveSynced = true;
        } else {
          const rawEnd = new Date(scheduledStart.getTime() + durationMs);
          scheduledEnd = rawEnd > now ? rawEnd : new Date(now.getTime());
          const elapsedMs = Math.max(0, now.getTime() - scheduledStart.getTime());
          progressPct = Math.min(100, Math.round((elapsedMs / Math.max(1, durationMs)) * 100));
          remainingHours = Math.max(0, (scheduledEnd.getTime() - now.getTime()) / 3600000);
        }
        cursor = new Date(scheduledEnd.getTime());
      } else {
        const candidateStart = idx === 0
          ? new Date(cursor.getTime())
          : new Date(cursor.getTime() + swapMs);
        scheduledStart = advanceToActiveWindow(candidateStart, settings);
        scheduledEnd = new Date(scheduledStart.getTime() + durationMs);
        cursor = new Date(scheduledEnd.getTime());
      }

      totalRemainingHours += remainingHours;
      scheduled.push({
        ...item,
        slotIndex: idx,
        canStart: idx === 0 && !hasActivePrint && item.status === 'queued',
        isLiveSynced,
        scheduledStart,
        scheduledEnd,
        progressPct,
        remainingHours: Math.round(remainingHours * 100) / 100,
      });
    });

    return {
      items: scheduled,
      activeCount: scheduled.length,
      printingCount: activeTop.length,
      queuedCount: scheduled.length - activeTop.length,
      totalHours: Math.round(totalHours * 100) / 100,
      remainingHours: Math.round(totalRemainingHours * 100) / 100,
      estimatedFinish: scheduled.length > 0 ? scheduled[scheduled.length - 1].scheduledEnd : null,
      liveStatus: liveRow || null,
      isLiveOnline,
    };
  };

  const liveRows = Object.values(liveStatusMap || {});
  const findLiveRowForPrinter = (printer) => {
    const byKey = liveStatusMap ? liveStatusMap[String(printer.id)] : null;
    if (byKey) return byKey;
    const normName = String(printer.name || '').trim().toLowerCase();
    if (!normName) return null;
    return liveRows.find(
      row => String(row?.printer_name || '').trim().toLowerCase() === normName
    ) || null;
  };

  const printerBoards = (printers || []).map((printer) => {
    const liveRow = findLiveRowForPrinter(printer);
    return {
      printer,
      ...scheduleList(buckets.get(String(printer.id)) || [], liveRow),
    };
  });

  const backlogHours = Math.round(
    unassigned.reduce((sum, item) => sum + Math.max(0.05, Number(item.hours) || 0), 0) * 100
  ) / 100;

  const unassignedBoard = unassigned.length > 0
    ? {
        printer: { id: null, name: 'To Be Printed' },
        ...scheduleList(unassigned),
      }
    : null;

  // Overall finish reflects assigned printers (backlog items aren't scheduled onto a printer yet)
  const printerFinishes = printerBoards.map(b => b.estimatedFinish).filter(Boolean);
  const overallFinish = printerFinishes.length > 0
    ? new Date(Math.max(...printerFinishes.map(d => d.getTime())))
    : null;

  const totalPrinting = printerBoards.reduce((sum, b) => sum + b.printingCount, 0);
  const totalWaiting = printerBoards.reduce((sum, b) => sum + b.queuedCount, 0);
  const totalPrinterRemainingHours = Math.round(
    printerBoards.reduce((sum, b) => sum + b.remainingHours, 0) * 100
  ) / 100;

  return {
    printerBoards,
    backlog: unassigned,
    unassignedBoard,
    summary: {
      totalPrinting,
      totalWaiting,
      totalQueued: totalWaiting + unassigned.length,
      backlogCount: unassigned.length,
      backlogHours,
      totalActive: activeItems.length,
      totalRemainingHours: Math.round((totalPrinterRemainingHours + backlogHours) * 100) / 100,
      printerRemainingHours: totalPrinterRemainingHours,
      overallFinish,
    },
  };
};

/**
 * Aggregate total filament grams required across all active (`printing` + `queued`) queue items.
 */
export const computeQueueFilamentTotals = (queueItems = [], filaments = []) => {
  const activeItems = (queueItems || []).filter(
    item => item.status === 'printing' || item.status === 'queued'
  );
  const byId = new Map();

  for (const item of activeItems) {
    for (const mat of item.materials || []) {
      const grams = Math.max(0, Number(mat.grams) || 0);
      if (grams <= 0) continue;
      const key = String(mat.filamentId ?? '');
      if (!byId.has(key)) {
        const spool = (filaments || []).find(f => String(f.id) === key);
        byId.set(key, {
          filamentId: mat.filamentId,
          label: spool ? formatFilamentLabel(spool) : 'Unknown Spool',
          color: spool?.color || '#94a3b8',
          spoolGrams: spool ? (parseFloat(spool.grams) || 0) : 0,
          totalGrams: 0,
        });
      }
      byId.get(key).totalGrams += grams;
    }
  }

  return Array.from(byId.values())
    .map(entry => ({
      ...entry,
      totalGrams: Math.round(entry.totalGrams * 10) / 10,
      exceedsSpool: entry.spoolGrams > 0 && entry.totalGrams > entry.spoolGrams,
    }))
    .sort((a, b) => b.totalGrams - a.totalGrams);
};

/**
 * Pick the printer with the earliest estimated finish time (for auto load balancing).
 */
export const findLeastBusyPrinterId = (printerBoards = []) => {
  if (!Array.isArray(printerBoards) || printerBoards.length === 0) return null;
  let best = printerBoards[0];
  for (const board of printerBoards) {
    const bestTime = best.estimatedFinish ? best.estimatedFinish.getTime() : 0;
    const currTime = board.estimatedFinish ? board.estimatedFinish.getTime() : 0;
    if (currTime < bestTime) {
      best = board;
    }
  }
  return best.printer.id;
};

/**
 * Format a local Date as YYYY-MM-DD for matching Event dates.
 */
export const toLocalDateKey = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Format a Date or ISO string as local YYYY-MM-DDTHH:mm for <input type="datetime-local" />.
 */
export const toDatetimeLocalValue = (dateInput) => {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (!d || Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
};

/**
 * Compute updated { startedAt, hours } for a printing item when syncing remaining time (hours left).
 */
export const computeSyncedRemainingTiming = (itemHours, remainingHours, now = new Date()) => {
  const safeTotal = Math.max(0.05, Number(itemHours) || 0);
  const safeRem = Math.max(0, Number(remainingHours) || 0);
  if (safeRem > safeTotal) {
    return {
      startedAt: now.toISOString(),
      hours: Math.round(safeRem * 100) / 100,
    };
  }
  const elapsedMs = (safeTotal - safeRem) * 3600000;
  return {
    startedAt: new Date(now.getTime() - elapsedMs).toISOString(),
    hours: safeTotal,
  };
};

/**
 * Build a timeline window starting at local midnight of (now + offsetDays) spanning `rangeDays`.
 */
export const buildTimelineWindow = (now = new Date(), rangeDays = 3, offsetDays = 0) => {
  const safeRange = Math.max(1, Math.min(14, Number(rangeDays) || 3));
  const windowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays, 0, 0, 0, 0);
  const windowEnd = new Date(windowStart.getTime() + safeRange * 86400000);
  const totalMs = windowEnd.getTime() - windowStart.getTime();
  const todayKey = toLocalDateKey(now);

  const days = [];
  for (let i = 0; i < safeRange; i++) {
    const dayDate = new Date(windowStart.getFullYear(), windowStart.getMonth(), windowStart.getDate() + i, 0, 0, 0, 0);
    const dateKey = toLocalDateKey(dayDate);
    days.push({
      date: dayDate,
      dateKey,
      isToday: dateKey === todayKey,
      leftPct: (i / safeRange) * 100,
      widthPct: (1 / safeRange) * 100,
      label: dayDate.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
      shortLabel: dayDate.toLocaleDateString([], { weekday: 'short', day: 'numeric' }),
    });
  }

  const stepHours = safeRange === 1 ? 2 : safeRange <= 3 ? 6 : 12;
  const hourTicks = [];
  for (let h = 0; h < safeRange * 24; h += stepHours) {
    const tickDate = new Date(windowStart.getTime() + h * 3600000);
    const hr = tickDate.getHours();
    const label = hr === 0 ? '12a' : hr === 12 ? '12p' : hr < 12 ? `${hr}a` : `${hr - 12}p`;
    hourTicks.push({
      hourOffset: h,
      leftPct: (h / (safeRange * 24)) * 100,
      isMidnight: hr === 0,
      label,
    });
  }

  const nowMs = now.getTime();
  const nowPct = nowMs >= windowStart.getTime() && nowMs <= windowEnd.getTime()
    ? ((nowMs - windowStart.getTime()) / totalMs) * 100
    : null;

  return { windowStart, windowEnd, totalMs, rangeDays: safeRange, days, hourTicks, nowPct };
};

/**
 * Compute shaded off-hours percentage bands for the Gantt timeline when useActiveHours is enabled.
 */
export const computeOffHourBands = (windowStart, windowEnd, settings = DEFAULT_QUEUE_SETTINGS) => {
  if (!settings?.useActiveHours) return [];
  const rawStart = Number(settings.activeStartHour);
  const rawEnd = Number(settings.activeEndHour);
  const startH = Math.max(0, Math.min(23, Number.isFinite(rawStart) ? rawStart : 7));
  const endH = Math.max(1, Math.min(24, Number.isFinite(rawEnd) ? rawEnd : 22));
  if (startH >= endH) return [];

  const winStartMs = windowStart.getTime();
  const winEndMs = windowEnd.getTime();
  const totalMs = Math.max(1, winEndMs - winStartMs);
  const bands = [];

  const dayCursor = new Date(windowStart.getFullYear(), windowStart.getMonth(), windowStart.getDate(), 0, 0, 0, 0);
  while (dayCursor.getTime() < winEndMs) {
    const y = dayCursor.getFullYear();
    const m = dayCursor.getMonth();
    const d = dayCursor.getDate();

    const segments = [];
    if (startH > 0) {
      segments.push([
        new Date(y, m, d, 0, 0, 0, 0).getTime(),
        new Date(y, m, d, startH, 0, 0, 0).getTime(),
      ]);
    }
    if (endH < 24) {
      segments.push([
        new Date(y, m, d, endH, 0, 0, 0).getTime(),
        new Date(y, m, d + 1, 0, 0, 0, 0).getTime(),
      ]);
    }

    for (const [segStart, segEnd] of segments) {
      const clampedStart = Math.max(winStartMs, segStart);
      const clampedEnd = Math.min(winEndMs, segEnd);
      if (clampedEnd > clampedStart) {
        bands.push({
          leftPct: ((clampedStart - winStartMs) / totalMs) * 100,
          widthPct: ((clampedEnd - clampedStart) / totalMs) * 100,
        });
      }
    }

    dayCursor.setDate(dayCursor.getDate() + 1);
  }

  return bands;
};

/**
 * Build a multi-day calendar agenda grouping overlapping scheduled plates and Events per day.
 */
export const buildDayAgenda = (boards = [], events = [], now = new Date(), numDays = 7, offsetDays = 0) => {
  const safeDays = Math.max(1, Math.min(14, Number(numDays) || 7));
  const todayKey = toLocalDateKey(now);
  const tomorrowKey = toLocalDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

  const flatItems = [];
  (boards || []).forEach((board, boardIdx) => {
    for (const item of board.items || []) {
      flatItems.push({
        ...item,
        printerName: board.printer?.name || 'Unassigned',
        printerColorIndex: boardIdx,
      });
    }
  });

  const days = [];
  for (let i = 0; i < safeDays; i++) {
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offsetDays + i, 0, 0, 0, 0);
    const dayEnd = new Date(dayStart.getTime() + 86400000);
    const dateKey = toLocalDateKey(dayStart);

    const dayEvents = (events || []).filter(e => String(e.date || '') === dateKey);
    const dayItems = [];
    let dayPrintMs = 0;

    for (const item of flatItems) {
      if (!item.scheduledStart || !item.scheduledEnd) continue;
      const startMs = item.scheduledStart.getTime();
      const endMs = item.scheduledEnd.getTime();
      if (endMs <= dayStart.getTime() || startMs >= dayEnd.getTime()) continue;

      const overlapStart = Math.max(startMs, dayStart.getTime());
      const overlapEnd = Math.min(endMs, dayEnd.getTime());
      dayPrintMs += Math.max(0, overlapEnd - overlapStart);

      dayItems.push({
        ...item,
        startsToday: startMs >= dayStart.getTime() && startMs < dayEnd.getTime(),
        endsToday: endMs > dayStart.getTime() && endMs <= dayEnd.getTime(),
        overlapHours: Math.round(((overlapEnd - overlapStart) / 3600000) * 100) / 100,
      });
    }

    dayItems.sort((a, b) => a.scheduledStart.getTime() - b.scheduledStart.getTime());

    days.push({
      date: dayStart,
      dateKey,
      isToday: dateKey === todayKey,
      isTomorrow: dateKey === tomorrowKey,
      weekday: dayStart.toLocaleDateString([], { weekday: 'short' }),
      dayNumber: dayStart.getDate(),
      monthShort: dayStart.toLocaleDateString([], { month: 'short' }),
      events: dayEvents,
      items: dayItems,
      totalHours: Math.round((dayPrintMs / 3600000) * 10) / 10,
    });
  }

  return days;
};

/**
 * Compute grams & filament cost for a single queue item using current filament library prices.
 */
export const computeItemFilamentMetrics = (item, filaments = []) => {
  let totalGrams = 0;
  let totalCost = 0;
  for (const mat of item?.materials || []) {
    const grams = Math.max(0, Number(mat.grams) || 0);
    if (grams <= 0) continue;
    totalGrams += grams;
    const spool = (filaments || []).find(f => String(f.id) === String(mat.filamentId));
    if (spool) {
      const spoolPrice = Math.max(0, parseFloat(spool.price) || 0);
      const spoolGrams = Math.max(1, parseFloat(spool.grams) || 1000);
      totalCost += grams * (spoolPrice / spoolGrams);
    }
  }
  return {
    totalGrams: Math.round(totalGrams * 10) / 10,
    totalCost: Math.round(totalCost * 100) / 100,
  };
};

/**
 * Aggregate Print Log analytics (success rates, per-printer hours odometer, optional waste metrics).
 */
export const computePrintLogStats = (queueItems = [], printers = [], filaments = []) => {
  const finished = (queueItems || []).filter(
    i => i.status === 'completed' || i.status === 'failed'
  );

  let totalCompleted = 0;
  let totalFailed = 0;
  let totalLoggedHours = 0;
  let totalFilamentGrams = 0;
  let wastedGrams = 0;
  let wastedCost = 0;

  const printerMap = new Map();
  for (const p of printers || []) {
    printerMap.set(String(p.id), {
      printerId: p.id,
      printerName: p.name,
      completed: 0,
      failed: 0,
      loggedHours: 0,
      wastedGrams: 0,
      wastedCost: 0,
    });
  }

  for (const item of finished) {
    const isCompleted = item.status === 'completed';
    const estHours = Math.max(0, Number(item.hours) || 0);
    const actualHours = Number.isFinite(Number(item.actualHours)) && Number(item.actualHours) > 0
      ? Number(item.actualHours)
      : estHours;
    const { totalGrams, totalCost } = computeItemFilamentMetrics(item, filaments);

    const pid = item.printerId !== null && item.printerId !== undefined ? String(item.printerId) : null;
    const pStats = pid && printerMap.has(pid) ? printerMap.get(pid) : null;

    if (isCompleted) {
      totalCompleted += 1;
      totalLoggedHours += actualHours;
      totalFilamentGrams += totalGrams;
      if (pStats) {
        pStats.completed += 1;
        pStats.loggedHours += actualHours;
      }
    } else {
      totalFailed += 1;
      const pct = Math.max(0, Math.min(100, Number(item.failedAtPct ?? 50)));
      const ratio = pct / 100;
      const failHours = Number.isFinite(Number(item.actualHours)) && Number(item.actualHours) > 0
        ? Number(item.actualHours)
        : estHours * ratio;
      const itemWastedG = totalGrams * ratio;
      const itemWastedCost = totalCost * ratio;

      totalLoggedHours += failHours;
      wastedGrams += itemWastedG;
      wastedCost += itemWastedCost;
      if (pStats) {
        pStats.failed += 1;
        pStats.loggedHours += failHours;
        pStats.wastedGrams += itemWastedG;
        pStats.wastedCost += itemWastedCost;
      }
    }
  }

  const totalFinished = totalCompleted + totalFailed;
  const successRatePct = totalFinished > 0 ? Math.round((totalCompleted / totalFinished) * 100) : null;

  const perPrinter = Array.from(printerMap.values()).map(p => {
    const total = p.completed + p.failed;
    return {
      ...p,
      loggedHours: Math.round(p.loggedHours * 10) / 10,
      wastedGrams: Math.round(p.wastedGrams * 10) / 10,
      wastedCost: Math.round(p.wastedCost * 100) / 100,
      successRatePct: total > 0 ? Math.round((p.completed / total) * 100) : null,
    };
  });

  return {
    totalCompleted,
    totalFailed,
    totalFinished,
    successRatePct,
    totalLoggedHours: Math.round(totalLoggedHours * 10) / 10,
    totalFilamentGrams: Math.round(totalFilamentGrams * 10) / 10,
    wastedGrams: Math.round(wastedGrams * 10) / 10,
    wastedCost: Math.round(wastedCost * 100) / 100,
    perPrinter,
  };
};

/**
 * Format Print Log items into CSV text.
 */
export const formatPrintLogCSV = (logItems = [], printers = [], filaments = [], includeWaste = false) => {
  const esc = (val) => {
    const str = String(val ?? '');
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const headers = [
    'Date',
    'Status',
    'Title',
    'Printer',
    'File',
    'Plate',
    'Estimated Hours',
    'Qty',
    'Filament Grams',
    'Failure Reason',
    'Notes',
    ...(includeWaste ? ['Failed At %', 'Wasted Grams', 'Wasted Cost'] : []),
  ];

  const rows = (logItems || []).map((item) => {
    const printerName = (printers || []).find(p => String(p.id) === String(item.printerId))?.name || 'Unassigned';
    const { totalGrams, totalCost } = computeItemFilamentMetrics(item, filaments);
    const pct = item.status === 'failed' ? Math.max(0, Math.min(100, Number(item.failedAtPct ?? 50))) : 0;
    const wastedG = item.status === 'failed' ? Math.round((totalGrams * (pct / 100)) * 10) / 10 : 0;
    const wastedC = item.status === 'failed' ? Math.round((totalCost * (pct / 100)) * 100) / 100 : 0;
    const dateStr = item.completedAt ? new Date(item.completedAt).toLocaleString() : '';

    return [
      dateStr,
      item.status,
      item.title,
      printerName,
      item.fileName || '',
      item.plateName || `Plate ${item.plateIndex || 1}`,
      Number(item.hours || 0).toFixed(2),
      item.qty || 1,
      totalGrams,
      item.status === 'failed' ? (item.failureReason || '') : '',
      item.notes || '',
      ...(includeWaste ? [item.status === 'failed' ? `${pct}%` : '', wastedG, wastedC.toFixed(2)] : []),
    ].map(esc).join(',');
  });

  return [headers.map(esc).join(','), ...rows].join('\n');
};
