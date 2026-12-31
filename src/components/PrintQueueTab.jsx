import React, { useState, useEffect, useRef } from 'react';
import {
  ListOrdered, Upload, Play, CheckCircle2, XCircle, RotateCcw,
  Trash2, ArrowUp, ArrowDown, Clock, Printer, Layers, Calendar,
  Settings, Plus, RefreshCw, AlertTriangle, FileBox, Sparkles, Box, X,
  LayoutGrid, Inbox, ArrowRight, Undo2, Wand2, Pencil, ClipboardList, Link2,
  Wifi, WifiOff, Thermometer, ExternalLink, MessageSquare
} from 'lucide-react';
import { supabase } from '../supabaseClient';
import {
  getLocalBridgePrefs,
  isLocalBridgeConfigured,
  saveFileToLocalBridge,
  openFileInSlicer,
  deleteFileFromLocalBridge,
} from '../utils/localBridgeClient';
import PrintScheduleCalendar from './PrintScheduleCalendar';
import PrintTimeEditor from './PrintTimeEditor';
import PrintLogView from './PrintLogView';
import generateUniqueId from '../utils/idGenerator';
import {
  parsePrintFile,
  matchFilamentToLibrary,
} from '../utils/printFileParser';
import {
  getQueueSettings,
  computePrinterSchedules,
  computeQueueFilamentTotals,
  computeSyncedRemainingTiming,
  evaluateEventDeadline,
  findLeastBusyPrinterId,
  formatHoursShort,
  formatScheduleTime,
  isSlicedGcodeFile,
} from '../utils/printScheduler';
import { formatFilamentLabel } from '../utils/filamentPresets';
import { getJobPlates, getTotalJobHours } from '../utils/plateUtils';

const formatHourOption = (h) => {
  if (h === 0) return '12:00 AM';
  if (h === 12) return '12:00 PM';
  return h < 12 ? `${h}:00 AM` : `${h - 12}:00 PM`;
};

const getDurationBadgeStyle = (hours) => {
  const h = Number(hours) || 0;
  if (h >= 8) return 'bg-indigo-100 text-indigo-800 border-indigo-200'; // overnight / long
  if (h >= 3) return 'bg-blue-100 text-blue-800 border-blue-200'; // medium
  return 'bg-teal-100 text-teal-800 border-teal-200'; // quick print
};

const PrintQueueTab = ({ library, saveToDisk, showToast, session }) => {
  const queue = library.printQueue || [];
  const printers = library.printers || [];
  const filaments = library.filaments || [];
  const events = library.events || [];
  const printedParts = library.printedParts || [];
  const settings = getQueueSettings(library);

  const [now, setNow] = useState(() => new Date());
  const [liveStatusMap, setLiveStatusMap] = useState({});
  const [viewMode, setViewMode] = useState('board'); // 'board' | 'timeline' | 'calendar' | 'log'
  const [backlogSort, setBacklogSort] = useState('added'); // 'added' | 'shortest' | 'longest' | 'event'
  const [editingTimeItemId, setEditingTimeItemId] = useState(null);
  const [linkingItemId, setLinkingItemId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [addMode, setAddMode] = useState('file'); // 'file' | 'manual'
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseError, setParseError] = useState(null);
  const [stagedFile, setStagedFile] = useState(null);
  const [stagedRawFile, setStagedRawFile] = useState(null);
  const [splitPlates, setSplitPlates] = useState(true);
  const [stagePrinterId, setStagePrinterId] = useState(''); // Default: To Be Printed backlog
  const [stageEventId, setStageEventId] = useState('');
  const [stageInventoryId, setStageInventoryId] = useState('');
  const [addStockOnComplete, setAddStockOnComplete] = useState(true);

  const [manualForm, setManualForm] = useState({
    title: '',
    hours: '',
    qty: 1,
    printerId: '', // Default: To Be Printed backlog
    eventId: '',
    inventoryId: '',
    filamentId: filaments[0]?.id ?? '',
    grams: '',
    notes: '',
  });

  const fileInputRef = useRef(null);
  const linkFileInputRef = useRef(null);

  // Refresh live progress / ETAs every 60 seconds
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  // Fetch & subscribe to real-time Bambu LAN bridge telemetry (printer_live_status)
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return undefined;

    let cancelled = false;

    const loadLiveStatus = async () => {
      try {
        const { data, error } = await supabase
          .from('printer_live_status')
          .select('*')
          .eq('user_id', userId);
        if (error || cancelled || !Array.isArray(data)) return;
        const map = {};
        for (const row of data) {
          map[String(row.printer_key)] = row;
        }
        setLiveStatusMap(map);
      } catch {
        // Table not migrated yet or offline — stay silent and use manual mode
      }
    };

    loadLiveStatus();

    const channel = supabase
      .channel(`printer-live-${userId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'printer_live_status',
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (cancelled) return;
          if (payload.eventType === 'DELETE' && payload.old?.printer_key) {
            setLiveStatusMap(prev => {
              const next = { ...prev };
              delete next[String(payload.old.printer_key)];
              return next;
            });
          } else if (payload.new?.printer_key) {
            setLiveStatusMap(prev => ({
              ...prev,
              [String(payload.new.printer_key)]: payload.new,
            }));
            setNow(new Date());
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

  // Auto-repair any duplicate plate IDs already saved in printQueue
  useEffect(() => {
    const savedQueue = library.printQueue;
    if (!Array.isArray(savedQueue) || !savedQueue.length) return;
    const seen = new Set();
    let hasDuplicate = false;
    const repaired = savedQueue.map((item) => {
      const key = String(item.id);
      if (seen.has(key)) {
        hasDuplicate = true;
        const freshId = generateUniqueId();
        seen.add(String(freshId));
        return { ...item, id: freshId };
      }
      seen.add(key);
      return item;
    });
    if (hasDuplicate) {
      saveToDisk({ ...library, printQueue: repaired });
    }
  }, [library, saveToDisk]);

  const upcomingEvents = events
    .filter(e => e.date)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const { printerBoards, backlog, summary } = computePrinterSchedules(
    queue,
    printers,
    settings,
    now,
    liveStatusMap
  );
  const liveConnectedCount = printerBoards.filter(b => b.isLiveOnline).length;
  const offlinePrinterNames = printerBoards.filter(b => !b.isLiveOnline).map(b => b.printer.name);
  const bridgePaired = isLocalBridgeConfigured();
  const filamentTotals = computeQueueFilamentTotals(queue, filaments);
  const finishedItems = queue
    .filter(i => i.status === 'completed' || i.status === 'failed')
    .sort((a, b) => String(b.completedAt || b.createdAt || '').localeCompare(String(a.completedAt || a.createdAt || '')));

  // Sort "To Be Printed" backlog for quick 2pm (shortest) vs 10pm (longest) picking
  const sortedBacklog = [...backlog].sort((a, b) => {
    if (backlogSort === 'shortest') return (Number(a.hours) || 0) - (Number(b.hours) || 0);
    if (backlogSort === 'longest') return (Number(b.hours) || 0) - (Number(a.hours) || 0);
    if (backlogSort === 'event') {
      const evA = a.eventId ? (events.find(e => e.id === a.eventId)?.date || '9999-99-99') : '9999-99-99';
      const evB = b.eventId ? (events.find(e => e.id === b.eventId)?.date || '9999-99-99') : '9999-99-99';
      return String(evA).localeCompare(String(evB));
    }
    return 0;
  });

  const persistQueue = (nextQueue, extraLibUpdates = {}) => {
    saveToDisk({ ...library, ...extraLibUpdates, printQueue: nextQueue });
  };

  const updateSettings = (patch) => {
    saveToDisk({
      ...library,
      queueSettings: { ...settings, ...patch },
    });
  };

  // --- Step 1: File Drop & Staging (defaults to To Be Printed backlog) ---
  const handleFile = async (file) => {
    if (!file) return;
    setParseError(null);
    setIsParsing(true);
    try {
      const parsed = await parsePrintFile(file);
      setStagedFile(parsed);
      setStagedRawFile(file);
      setSplitPlates((parsed.plates?.length || 1) > 1);
      setStagePrinterId(''); // Always default to "To Be Printed" backlog
      setStageEventId('');
      setStageInventoryId('');
    } catch (err) {
      setParseError(err?.message || 'Could not parse 3D print file.');
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmStagedFile = async () => {
    if (!stagedFile) return;
    const defaultFilamentId = filaments[0]?.id || 1;
    const chosenPrinterId = stagePrinterId !== '' ? Number(stagePrinterId) || stagePrinterId : null;
    const chosenEventId = stageEventId ? parseInt(stageEventId, 10) : null;
    const chosenInvId = stageInventoryId ? (printedParts.find(p => String(p.id) === String(stageInventoryId))?.id ?? null) : null;
    const createdAt = new Date().toISOString();

    // Auto-archive to local file library if bridge is paired and auto-save is enabled
    let archivedFileName = '';
    const bridgePrefs = getLocalBridgePrefs();
    if (stagedRawFile && bridgePrefs.token && bridgePrefs.autoSaveOnQueue) {
      const saved = await saveFileToLocalBridge(stagedRawFile);
      if (saved.ok && saved.data?.fileName) {
        archivedFileName = saved.data.fileName;
      }
    }

    const mapPlateMaterials = (plate) => {
      if (plate.filaments && plate.filaments.length > 0) {
        return plate.filaments.map((f) => ({
          filamentId: matchFilamentToLibrary(filaments, f).filamentId,
          grams: Math.round((parseFloat(f.grams) || 0) * 10) / 10,
        }));
      }
      return [{ filamentId: defaultFilamentId, grams: Math.round((parseFloat(plate.totalGrams) || 0) * 10) / 10 }];
    };

    const plates = stagedFile.plates || [];
    const newItems = [];
    const slicedReady = isSlicedGcodeFile(stagedFile.fileName, stagedFile.accuracy);

    if (splitPlates && plates.length > 1) {
      plates.forEach((plate, idx) => {
        const plateNum = plate.index || idx + 1;
        newItems.push({
          id: generateUniqueId(),
          title: `${stagedFile.projectName} — ${plate.name || `Plate ${idx + 1}`}`,
          projectName: stagedFile.projectName,
          fileName: stagedFile.fileName,
          libraryFileName: archivedFileName,
          plateIndex: plateNum,
          plateName: plate.name || `Plate ${idx + 1}`,
          plateGcodePath: slicedReady && stagedFile.fileName.toLowerCase().endsWith('.3mf')
            ? `Metadata/plate_${plateNum}.gcode`
            : '',
          isSlicedGcode: slicedReady,
          hours: Math.max(0.05, parseFloat(plate.hours) || 0),
          qty: idx === plates.length - 1 ? (stagedFile.qty || 1) : 1,
          printerId: chosenPrinterId,
          materials: mapPlateMaterials(plate),
          status: 'queued',
          eventId: chosenEventId,
          inventoryId: idx === plates.length - 1 ? chosenInvId : null,
          accuracy: stagedFile.accuracy,
          notes: '',
          createdAt,
          startedAt: null,
          completedAt: null,
          externalJobId: null,
        });
      });
    } else {
      const combinedMaterials = plates.flatMap(mapPlateMaterials);
      newItems.push({
        id: generateUniqueId(),
        title: stagedFile.projectName,
        projectName: stagedFile.projectName,
        fileName: stagedFile.fileName,
        libraryFileName: archivedFileName,
        plateIndex: 1,
        plateName: plates.length > 1 ? `${plates.length} plates` : (plates[0]?.name || 'Plate 1'),
        plateGcodePath: slicedReady && stagedFile.fileName.toLowerCase().endsWith('.3mf')
          ? 'Metadata/plate_1.gcode'
          : '',
        isSlicedGcode: slicedReady,
        hours: Math.max(0.05, parseFloat(stagedFile.totalHours) || 0),
        qty: stagedFile.qty || 1,
        printerId: chosenPrinterId,
        materials: combinedMaterials.length > 0 ? combinedMaterials : [{ filamentId: defaultFilamentId, grams: stagedFile.totalGrams || 0 }],
        status: 'queued',
        eventId: chosenEventId,
        inventoryId: chosenInvId,
        accuracy: stagedFile.accuracy,
        notes: '',
        createdAt,
        startedAt: null,
        completedAt: null,
        externalJobId: null,
      });
    }

    persistQueue([...queue, ...newItems]);
    setStagedFile(null);
    setStagedRawFile(null);
    if (showToast) {
      const dest = chosenPrinterId
        ? (printers.find(p => String(p.id) === String(chosenPrinterId))?.name || 'printer queue')
        : 'To Be Printed';
      showToast(
        archivedFileName
          ? `Added ${newItems.length} ${newItems.length === 1 ? 'plate' : 'plates'} to ${dest} & saved to local library!`
          : `Added ${newItems.length} ${newItems.length === 1 ? 'plate' : 'plates'} to ${dest}!`
      );
    }
  };

  // --- Step 1: Manual / Product Quick Add ---
  const handleSelectProductForManual = (invId) => {
    const part = printedParts.find(p => String(p.id) === String(invId));
    if (!part) {
      setManualForm(prev => ({ ...prev, inventoryId: '' }));
      return;
    }
    const details = part.details || {};
    const partHours = details.plates || details.hours ? getTotalJobHours(details) : '';
    const partPlates = details.plates || details.materials ? getJobPlates(details, filaments[0]?.id || 1) : [];
    const firstMat = partPlates[0]?.materials?.[0];
    const totalGrams = partPlates
      .flatMap(p => p.materials || [])
      .reduce((s, m) => s + (parseFloat(m.grams) || 0), 0);

    setManualForm(prev => ({
      ...prev,
      inventoryId: String(part.id),
      title: part.name,
      hours: partHours ? String(partHours) : prev.hours,
      qty: details.qty || 1,
      filamentId: firstMat?.filamentId || prev.filamentId || filaments[0]?.id || '',
      grams: totalGrams > 0 ? String(Math.round(totalGrams * 10) / 10) : prev.grams,
    }));
  };

  const handleAddManual = (e) => {
    e.preventDefault();
    if (!manualForm.title.trim() || !(parseFloat(manualForm.hours) > 0)) return;
    const chosenPrinterId = manualForm.printerId !== '' ? Number(manualForm.printerId) || manualForm.printerId : null;
    const chosenEventId = manualForm.eventId ? parseInt(manualForm.eventId, 10) : null;
    const chosenInvId = manualForm.inventoryId
      ? (printedParts.find(p => String(p.id) === String(manualForm.inventoryId))?.id ?? null)
      : null;
    const grams = Math.max(0, parseFloat(manualForm.grams) || 0);
    const matId = manualForm.filamentId ? (filaments.find(f => String(f.id) === String(manualForm.filamentId))?.id ?? filaments[0]?.id) : null;

    const entry = {
      id: generateUniqueId(),
      title: manualForm.title.trim(),
      projectName: manualForm.title.trim(),
      fileName: '',
      plateIndex: 1,
      plateName: 'Plate 1',
      hours: Math.max(0.05, parseFloat(manualForm.hours) || 0),
      qty: Math.max(1, parseInt(manualForm.qty, 10) || 1),
      printerId: chosenPrinterId,
      materials: grams > 0 && matId ? [{ filamentId: matId, grams }] : [],
      status: 'queued',
      eventId: chosenEventId,
      inventoryId: chosenInvId,
      accuracy: 'manual',
      notes: manualForm.notes.trim(),
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      externalJobId: null,
    };

    persistQueue([...queue, entry]);
    setManualForm({
      title: '',
      hours: '',
      qty: 1,
      printerId: '',
      eventId: '',
      inventoryId: '',
      filamentId: filaments[0]?.id ?? '',
      grams: '',
      notes: '',
    });
    if (showToast) {
      const dest = chosenPrinterId
        ? (printers.find(p => String(p.id) === String(chosenPrinterId))?.name || 'printer queue')
        : 'To Be Printed';
      showToast(`Added "${entry.title}" to ${dest}!`);
    }
  };

  // --- Step 2: Assign / Move Between Backlog & Printers ---
  const handleAssignToPrinter = (itemId, targetPrinterIdRaw) => {
    const targetPrinterId = targetPrinterIdRaw === '' || targetPrinterIdRaw === null
      ? null
      : (Number(targetPrinterIdRaw) || targetPrinterIdRaw);

    // Move item to the end of the target printer's queue (or back to To Be Printed)
    const targetItem = queue.find(q => q.id === itemId);
    if (!targetItem) return;

    const updatedItem = {
      ...targetItem,
      printerId: targetPrinterId,
      status: 'queued',
      startedAt: null,
    };
    const nextQueue = [...queue.filter(q => q.id !== itemId), updatedItem];
    persistQueue(nextQueue);
  };

  const handleAutoAssignBacklog = () => {
    if (sortedBacklog.length === 0 || printers.length === 0) return;
    let simQueue = [...queue];
    const assignments = new Map();

    for (const item of sortedBacklog) {
      const { printerBoards: simBoards } = computePrinterSchedules(simQueue, printers, settings, now);
      const bestPrinterId = findLeastBusyPrinterId(simBoards);
      assignments.set(item.id, bestPrinterId);
      simQueue = simQueue.map(q => (q.id === item.id ? { ...q, printerId: bestPrinterId } : q));
    }

    persistQueue(simQueue);
    if (showToast) {
      showToast(`Auto-assigned ${sortedBacklog.length} ${sortedBacklog.length === 1 ? 'plate' : 'plates'} across printers!`);
    }
  };

  // --- Step 3: Start / Complete / Fail / Cancel on Printer Slot #1 ---
  const handleStartPrint = (item) => {
    if (item.printerId === null || item.printerId === undefined) return;
    const pid = String(item.printerId);
    const alreadyPrinting = queue.some(
      q => q.status === 'printing' && String(q.printerId) === pid && q.id !== item.id
    );
    if (alreadyPrinting) {
      if (showToast) showToast('Finish or cancel the active print on this printer first.');
      return;
    }
    const nextQueue = queue.map(q =>
      q.id === item.id
        ? { ...q, status: 'printing', startedAt: new Date().toISOString(), completedAt: null }
        : q
    );
    persistQueue(nextQueue);
  };

  const handleStartAndSyncLive = (item, liveStatus) => {
    if (!item || item.printerId === null || item.printerId === undefined) return;
    const remHours = Math.max(0, (Number(liveStatus?.remaining_minutes) || 0) / 60);
    const synced = remHours > 0
      ? computeSyncedRemainingTiming(item.hours, remHours, new Date())
      : { startedAt: new Date().toISOString(), hours: item.hours };
    const nextQueue = queue.map(q =>
      q.id === item.id
        ? { ...q, status: 'printing', ...synced, completedAt: null }
        : q
    );
    setNow(new Date());
    persistQueue(nextQueue);
    if (showToast) showToast(`Started "${item.title}" & synced ETA from live printer!`);
  };

  const handleUnstartPrint = (item) => {
    const nextQueue = queue.map(q =>
      q.id === item.id
        ? { ...q, status: 'queued', startedAt: null }
        : q
    );
    if (editingTimeItemId === item.id) setEditingTimeItemId(null);
    persistQueue(nextQueue);
  };

  const handleUpdatePrintTiming = (itemId, updates) => {
    const nextQueue = queue.map(q =>
      q.id === itemId ? { ...q, ...updates } : q
    );
    setNow(new Date());
    persistQueue(nextQueue);
    if (showToast) showToast('Updated print timing & recalculated queue!');
  };

  const handleCompletePrint = (item) => {
    const nowDate = new Date();
    let actualHours = null;
    if (item.startedAt) {
      const startedMs = new Date(item.startedAt).getTime();
      if (!Number.isNaN(startedMs) && nowDate.getTime() > startedMs) {
        actualHours = Math.round(((nowDate.getTime() - startedMs) / 3600000) * 100) / 100;
      }
    }
    const nextQueue = queue.map(q =>
      q.id === item.id
        ? { ...q, status: 'completed', completedAt: nowDate.toISOString(), ...(actualHours ? { actualHours } : {}) }
        : q
    );
    let extraUpdates = {};
    if (addStockOnComplete && item.inventoryId) {
      const addQty = Math.max(1, parseInt(item.qty, 10) || 1);
      extraUpdates.printedParts = printedParts.map(p =>
        String(p.id) === String(item.inventoryId)
          ? { ...p, qty: (parseInt(p.qty, 10) || 0) + addQty }
          : p
      );
      if (showToast) showToast(`Completed & added +${addQty} to Products stock!`);
    } else if (showToast) {
      showToast(`Marked "${item.title}" complete!`);
    }
    persistQueue(nextQueue, extraUpdates);
  };

  const handleFailPrint = (item) => {
    const nowDate = new Date();
    const nowIso = nowDate.toISOString();
    let actualHours = null;
    if (item.startedAt) {
      const startedMs = new Date(item.startedAt).getTime();
      if (!Number.isNaN(startedMs) && nowDate.getTime() > startedMs) {
        actualHours = Math.round(((nowDate.getTime() - startedMs) / 3600000) * 100) / 100;
      }
    }
    const failedRecord = {
      ...item,
      id: generateUniqueId(),
      status: 'failed',
      completedAt: nowIso,
      failedAtPct: typeof item.progressPct === 'number' && item.progressPct > 0 ? item.progressPct : 50,
      failureReason: '',
      ...(actualHours ? { actualHours } : {}),
    };
    const requeuedPlate = {
      ...item,
      status: 'queued',
      startedAt: null,
      completedAt: null,
    };
    const nextQueue = queue.flatMap(q =>
      q.id === item.id ? [requeuedPlate, failedRecord] : [q]
    );
    persistQueue(nextQueue);
    if (showToast) {
      showToast(`Logged failed print — "${item.title}" is back at Ready to Start (or move to backlog)`);
    }
  };

  const handleUpdateLogItem = (itemId, patch) => {
    const nextQueue = queue.map(q => (q.id === itemId ? { ...q, ...patch } : q));
    persistQueue(nextQueue);
  };

  const handleStartLinkFile = (itemId) => {
    setLinkingItemId(itemId);
    if (linkFileInputRef.current) {
      linkFileInputRef.current.value = '';
      linkFileInputRef.current.click();
    }
  };

  const handleLinkFileSelected = async (file) => {
    const targetId = linkingItemId;
    setLinkingItemId(null);
    if (!file || !targetId) return;
    try {
      const parsed = await parsePrintFile(file);
      const targetItem = queue.find(q => q.id === targetId);
      const targetPlateIdx = targetItem?.plateIndex || 1;
      const matchedPlate = parsed.plates?.find(p => p.index === targetPlateIdx) || parsed.plates?.[0];
      const defaultFilamentId = filaments[0]?.id || 1;
      const slicedReady = isSlicedGcodeFile(parsed.fileName, parsed.accuracy);

      let nextMaterials = targetItem?.materials || [];
      if (matchedPlate?.filaments?.length > 0) {
        nextMaterials = matchedPlate.filaments.map((f) => ({
          filamentId: matchFilamentToLibrary(filaments, f).filamentId,
          grams: Math.round((parseFloat(f.grams) || 0) * 10) / 10,
        }));
      } else if (matchedPlate?.totalGrams > 0) {
        nextMaterials = [{ filamentId: defaultFilamentId, grams: Math.round(matchedPlate.totalGrams * 10) / 10 }];
      }

      const nextHours = matchedPlate?.hours > 0
        ? Math.max(0.05, parseFloat(matchedPlate.hours) || 0)
        : (parsed.totalHours > 0 ? Math.max(0.05, parseFloat(parsed.totalHours) || 0) : targetItem?.hours || 1);
      const nextPlateNum = matchedPlate?.index || 1;

      let archivedFileName = targetItem?.libraryFileName || '';
      const bridgePrefs = getLocalBridgePrefs();
      if (bridgePrefs.token && bridgePrefs.autoSaveOnQueue) {
        const saved = await saveFileToLocalBridge(file);
        if (saved.ok && saved.data?.fileName) {
          archivedFileName = saved.data.fileName;
        }
      }

      const nextQueue = queue.map(q =>
        q.id === targetId
          ? {
              ...q,
              fileName: parsed.fileName,
              libraryFileName: archivedFileName,
              plateIndex: nextPlateNum,
              plateGcodePath: slicedReady && parsed.fileName.toLowerCase().endsWith('.3mf')
                ? `Metadata/plate_${nextPlateNum}.gcode`
                : '',
              isSlicedGcode: slicedReady,
              accuracy: parsed.accuracy,
              hours: nextHours,
              materials: nextMaterials,
            }
          : q
      );
      persistQueue(nextQueue);
      if (showToast) {
        showToast(
          archivedFileName
            ? `Linked "${parsed.fileName}" (${formatHoursShort(nextHours)}) & saved to local library!`
            : slicedReady
              ? `Linked sliced file "${parsed.fileName}" (${formatHoursShort(nextHours)}) — bridge ready!`
              : `Linked "${parsed.fileName}" (${formatHoursShort(nextHours)})`
        );
      }
    } catch (err) {
      if (showToast) showToast(err?.message || 'Could not read that 3D print file.');
    }
  };

  const handleOpenInSlicer = async (item) => {
    const targetName = item?.libraryFileName || item?.fileName;
    if (!targetName) return;
    const res = await openFileInSlicer(targetName);
    if (res.ok) {
      if (showToast) showToast(`Opening "${targetName}" in your slicer...`);
    } else if (showToast) {
      showToast(res.data?.error || res.error || 'Could not open file — check Local Print Bridge in Settings.');
    }
  };

  const handleRequeueToBacklog = (item) => {
    const clone = {
      ...item,
      id: generateUniqueId(),
      printerId: null,
      status: 'queued',
      startedAt: null,
      completedAt: null,
      createdAt: new Date().toISOString(),
    };
    persistQueue([...queue, clone]);
    if (showToast) showToast(`Added "${item.title}" back to To Be Printed!`);
  };

  const handleMoveItem = (item, direction) => {
    const pid = item.printerId === null || item.printerId === undefined ? null : String(item.printerId);
    const siblingIndices = [];
    queue.forEach((q, idx) => {
      const qPid = q.printerId === null || q.printerId === undefined ? null : String(q.printerId);
      if (q.status === 'queued' && qPid === pid) {
        siblingIndices.push(idx);
      }
    });
    const pos = siblingIndices.findIndex(idx => queue[idx].id === item.id);
    if (pos === -1) return;
    const swapPos = direction === 'up' ? pos - 1 : pos + 1;
    if (swapPos < 0 || swapPos >= siblingIndices.length) return;

    const a = siblingIndices[pos];
    const b = siblingIndices[swapPos];
    const nextQueue = [...queue];
    [nextQueue[a], nextQueue[b]] = [nextQueue[b], nextQueue[a]];
    persistQueue(nextQueue);
  };

  const handleDeleteItem = async (itemId) => {
    const targetItem = queue.find(q => q.id === itemId);
    const nextQueue = queue.filter(q => q.id !== itemId);
    persistQueue(nextQueue);

    // If this was the LAST remaining queue/log item referencing a locally saved file, offer to delete it from disk
    const libName = targetItem?.libraryFileName;
    if (libName && bridgePaired) {
      const stillReferenced = nextQueue.some(q => q.libraryFileName === libName);
      if (
        !stillReferenced &&
        window.confirm(`No other queue or log items use "${libName}". Also delete it from your local library folder?`)
      ) {
        const res = await deleteFileFromLocalBridge(libName);
        if (res.ok && showToast) {
          showToast(`Deleted "${libName}" from local library folder.`);
        } else if (!res.ok && showToast) {
          showToast(res.data?.error || res.error || 'Could not delete local file.');
        }
      }
    }
  };

  const handleDeleteLibraryFileOnly = async (item) => {
    const libName = item?.libraryFileName;
    if (!libName || !bridgePaired) return;
    const otherRefs = queue.filter(q => q.id !== item.id && q.libraryFileName === libName);
    const promptMsg = otherRefs.length > 0
      ? `"${libName}" is also linked to ${otherRefs.length} other plate/log ${otherRefs.length === 1 ? 'entry' : 'entries'}. Delete it from your local library folder anyway?`
      : `Delete "${libName}" from your local library folder? (Your Print Log entry will be kept.)`;
    if (!window.confirm(promptMsg)) return;

    const res = await deleteFileFromLocalBridge(libName);
    if (!res.ok) {
      if (showToast) showToast(res.data?.error || res.error || 'Could not delete local file.');
      return;
    }

    const nextQueue = queue.map(q =>
      q.libraryFileName === libName ? { ...q, libraryFileName: '' } : q
    );
    persistQueue(nextQueue);
    if (showToast) showToast(`Deleted "${libName}" from local library folder.`);
  };

  const handleClearFinished = () => {
    if (window.confirm(`Clear ${finishedItems.length} completed/failed items from history?`)) {
      persistQueue(queue.filter(q => q.status === 'queued' || q.status === 'printing'));
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-6">
      {/* Hidden input for linking a sliced .gcode.3mf / .3mf to an existing queued plate */}
      <input
        ref={linkFileInputRef}
        type="file"
        accept=".3mf,.gcode,.gco"
        className="hidden"
        onChange={(e) => handleLinkFileSelected(e.target.files?.[0])}
      />

      {/* HEADER */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tight text-slate-800 flex items-center gap-3">
            <ListOrdered className="text-blue-600" size={28} /> Print Queue &amp; Scheduler
          </h2>
          <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">
            1. Add to &ldquo;To Be Printed&rdquo; &nbsp;→&nbsp; 2. Assign to a Printer Queue &nbsp;→&nbsp; 3. Start Slot #1
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowSettings(prev => !prev)}
          className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${
            showSettings
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-600 border-slate-200 hover:border-blue-400 hover:text-blue-600'
          }`}
        >
          <Settings size={14} /> Schedule Rules
        </button>
      </div>

      {/* SCHEDULE SETTINGS BAR */}
      {showSettings && (
        <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
          <div>
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 block mb-1.5">
              Plate Swap Buffer (mins)
            </label>
            <input
              type="number"
              min="0"
              max="240"
              value={settings.swapBufferMinutes}
              onChange={(e) => updateSettings({ swapBufferMinutes: Math.max(0, parseInt(e.target.value, 10) || 0) })}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-sm"
            />
          </div>

          <div className="flex items-center gap-2.5 py-2.5">
            <input
              id="queue-active-hours-toggle"
              type="checkbox"
              checked={Boolean(settings.useActiveHours)}
              onChange={(e) => updateSettings({ useActiveHours: e.target.checked })}
              className="!w-4 !h-4 !p-0 rounded"
            />
            <label htmlFor="queue-active-hours-toggle" className="text-xs font-bold text-slate-700 cursor-pointer !mb-0 !normal-case !tracking-normal">
              Only start plate swaps during active hours
              <span className="block text-[10px] text-slate-400 font-medium">
                Running prints still finish overnight
              </span>
            </label>
          </div>

          {settings.useActiveHours && (
            <>
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 block mb-1.5">
                  Earliest Swap Start
                </label>
                <select
                  value={settings.activeStartHour}
                  onChange={(e) => updateSettings({ activeStartHour: parseInt(e.target.value, 10) })}
                  className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-sm"
                >
                  {Array.from({ length: 24 }, (_, h) => (
                    <option key={h} value={h}>{formatHourOption(h)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 block mb-1.5">
                  Latest Swap Start
                </label>
                <select
                  value={settings.activeEndHour}
                  onChange={(e) => updateSettings({ activeEndHour: parseInt(e.target.value, 10) })}
                  className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl font-bold text-sm"
                >
                  {Array.from({ length: 24 }, (_, i) => i + 1).map((h) => (
                    <option key={h} value={h}>{h === 24 ? '12:00 AM (Midnight)' : formatHourOption(h)}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="sm:col-span-2 pt-3 border-t border-slate-200/70">
            <label className="text-[10px] font-black uppercase tracking-widest text-slate-500 block mb-1.5">
              Local Sliced Files Folder (Optional — for future LAN Bridge)
            </label>
            <input
              type="text"
              placeholder="e.g. C:\3DPrints\Sliced or ~/3DPrints/Sliced"
              value={settings.localPrintFolder || ''}
              onChange={(e) => updateSettings({ localPrintFolder: e.target.value })}
              className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl font-mono font-bold text-xs text-slate-700"
            />
          </div>

          <div className="sm:col-span-2 flex items-center gap-2.5 pt-3 border-t border-slate-200/70">
            <input
              id="queue-track-waste-toggle"
              type="checkbox"
              checked={Boolean(settings.trackFilamentWaste)}
              onChange={(e) => updateSettings({ trackFilamentWaste: e.target.checked })}
              className="!w-4 !h-4 !p-0 rounded"
            />
            <label htmlFor="queue-track-waste-toggle" className="text-xs font-bold text-slate-700 cursor-pointer !mb-0 !normal-case !tracking-normal">
              Track estimated filament waste in Print Log
              <span className="block text-[10px] text-slate-400 font-medium">
                Optional: logs estimated wasted grams &amp; material cost on failed prints
              </span>
            </label>
          </div>

          {printers.length > 0 && (
            <div className="sm:col-span-2 lg:col-span-4 pt-3 border-t border-slate-200/70">
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500 mb-1.5">
                LAN Bridge Printer IDs (for <span className="font-mono normal-case">bridge/printers.json</span>)
              </div>
              <div className="flex flex-wrap gap-2">
                {printers.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700"
                  >
                    <span>{p.name}:</span>
                    <code className="px-1.5 py-0.5 rounded bg-slate-100 text-blue-700 font-mono text-[10px]">
                      &quot;printerId&quot;: &quot;{String(p.id)}&quot;
                    </code>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUMMARY STRIP */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="bg-indigo-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest block mb-1">To Be Printed</span>
          <span className="text-2xl font-black text-indigo-700">{summary.backlogCount}</span>
          <span className="block text-[10px] font-bold text-indigo-400">
            {summary.backlogCount > 0 ? formatHoursShort(summary.backlogHours) : 'All assigned'}
          </span>
        </div>
        <div className="bg-emerald-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest block mb-1">Printing Now</span>
          <span className="text-2xl font-black text-emerald-700">
            {summary.totalPrinting}<span className="text-sm font-bold text-emerald-400">/{printers.length}</span>
          </span>
          <span className="block text-[10px] font-bold text-emerald-500">
            {summary.totalPrinting === 1 ? 'Active printer' : 'Active printers'}
          </span>
        </div>
        <div className="bg-blue-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest block mb-1">Queued on Printers</span>
          <span className="text-2xl font-black text-blue-600">{summary.totalWaiting}</span>
          <span className="block text-[10px] font-bold text-blue-400">
            {summary.printerRemainingHours > 0 ? `${formatHoursShort(summary.printerRemainingHours)} total left` : 'Printers open'}
          </span>
        </div>
        <div className="bg-amber-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest block mb-1">Printers Done By</span>
          <span className="text-sm sm:text-base font-black text-amber-800 block mt-1.5">
            {summary.overallFinish ? formatScheduleTime(summary.overallFinish, now) : 'Idle'}
          </span>
        </div>
      </div>

      {/* STEP 1: ADD TO "TO BE PRINTED" (.3mf Drop or Manual/Product) */}
      <div className="bg-slate-50/80 rounded-[2rem] p-5 border border-slate-200/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex bg-white p-1 rounded-xl border border-slate-200 shadow-xs">
            <button
              type="button"
              onClick={() => setAddMode('file')}
              className={`px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                addMode === 'file' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Drop .3mf / .gcode
            </button>
            <button
              type="button"
              onClick={() => setAddMode('manual')}
              className={`px-3.5 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                addMode === 'manual' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Manual / From Product
            </button>
          </div>
          {printedParts.length > 0 && (
            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 cursor-pointer">
              <input
                type="checkbox"
                checked={addStockOnComplete}
                onChange={(e) => setAddStockOnComplete(e.target.checked)}
                className="!w-3.5 !h-3.5 !p-0 rounded"
              />
              Auto-add qty to Products stock on Complete
            </label>
          )}
        </div>

        {addMode === 'file' ? (
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".3mf,.stl,.gcode,.gco"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />

            {!stagedFile ? (
              <div
                onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer?.files?.[0];
                  if (file) handleFile(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`cursor-pointer rounded-2xl border-2 border-dashed px-5 py-5 transition-all flex flex-wrap items-center justify-between gap-4 ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-slate-200 bg-white hover:border-blue-400 hover:bg-blue-50/30'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                    {isParsing ? <RefreshCw size={18} className="animate-spin" /> : <Upload size={18} />}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-slate-800">
                      {isParsing ? 'Reading 3D file...' : 'Drop a .gcode.3mf, .3mf, .stl, or .gcode to add to "To Be Printed"'}
                    </div>
                    <div className="text-xs text-slate-500 font-medium">
                      Multi-plate Bambu files split into individual plates so you can assign each one when the timing fits
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold text-xs uppercase tracking-wider hover:bg-blue-600 transition-colors shrink-0"
                >
                  Browse File
                </button>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-blue-200 p-4 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                      <FileBox size={18} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-slate-800 text-sm truncate">{stagedFile.projectName}</span>
                        {stagedFile.accuracy === 'exact' ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-100 text-emerald-700">
                            <CheckCircle2 size={10} /> Exact Slicer
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-amber-100 text-amber-700">
                            <Sparkles size={10} /> Mesh Estimate
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500 font-semibold mt-0.5">
                        {stagedFile.fileName} • {stagedFile.plates.length} {stagedFile.plates.length === 1 ? 'plate' : 'plates'} • {formatHoursShort(stagedFile.totalHours)} • {stagedFile.totalGrams}g
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStagedFile(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                  >
                    <X size={15} />
                  </button>
                </div>

                {stagedFile.plates.length > 1 && (
                  <div className="flex flex-wrap gap-2">
                    {stagedFile.plates.map((p) => (
                      <span
                        key={p.index}
                        className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-700"
                      >
                        <span className="font-black">{p.name}:</span> {formatHoursShort(p.hours)} • {p.totalGrams}g
                      </span>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                      Add To
                    </label>
                    <select
                      value={stagePrinterId}
                      onChange={(e) => setStagePrinterId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
                    >
                      <option value="">To Be Printed (Backlog)</option>
                      {printers.map(p => (
                        <option key={p.id} value={p.id}>Directly to {p.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                      Event Deadline (Optional)
                    </label>
                    <select
                      value={stageEventId}
                      onChange={(e) => setStageEventId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
                    >
                      <option value="">No Event Deadline</option>
                      {upcomingEvents.map(ev => (
                        <option key={ev.id} value={ev.id}>{ev.name} ({ev.date})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                      Link Product (Optional)
                    </label>
                    <select
                      value={stageInventoryId}
                      onChange={(e) => setStageInventoryId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
                    >
                      <option value="">None</option>
                      {printedParts.map(part => (
                        <option key={part.id} value={part.id}>{part.name} ({part.qty ?? 0} in stock)</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div>
                    {stagedFile.plates.length > 1 && (
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={splitPlates}
                          onChange={(e) => setSplitPlates(e.target.checked)}
                          className="!w-3.5 !h-3.5 !p-0 rounded"
                        />
                        Split into {stagedFile.plates.length} separate plates
                      </label>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleConfirmStagedFile}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-xs font-black uppercase tracking-wider shadow-xs transition-colors"
                  >
                    <Plus size={14} /> {stagePrinterId ? 'Add to Printer Queue' : 'Add to To Be Printed'}
                  </button>
                </div>
              </div>
            )}

            {parseError && (
              <div className="flex items-center justify-between gap-2 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
                <span className="flex items-center gap-2"><AlertTriangle size={14} /> {parseError}</span>
                <button type="button" onClick={() => setParseError(null)}><X size={14} /></button>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleAddManual} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              {printedParts.length > 0 && (
                <div className="sm:col-span-4">
                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                    Prefill From Product (Optional)
                  </label>
                  <select
                    value={manualForm.inventoryId}
                    onChange={(e) => handleSelectProductForManual(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
                  >
                    <option value="">Custom print job...</option>
                    {printedParts.map(p => (
                      <option key={p.id} value={p.id}>{p.name} ({p.qty ?? 0} in stock)</option>
                    ))}
                  </select>
                </div>
              )}
              <div className={printedParts.length > 0 ? 'sm:col-span-4' : 'sm:col-span-6'}>
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                  Print Job Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Crystal Dragon — Plate 1"
                  value={manualForm.title}
                  onChange={(e) => setManualForm({ ...manualForm, title: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                  Hours *
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  placeholder="3.5"
                  value={manualForm.hours}
                  onChange={(e) => setManualForm({ ...manualForm, hours: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">
                  Qty Produced
                </label>
                <input
                  type="number"
                  min="1"
                  value={manualForm.qty}
                  onChange={(e) => setManualForm({ ...manualForm, qty: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Add To</label>
                <select
                  value={manualForm.printerId}
                  onChange={(e) => setManualForm({ ...manualForm, printerId: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
                >
                  <option value="">To Be Printed (Backlog)</option>
                  {printers.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Filament (Optional)</label>
                <select
                  value={manualForm.filamentId}
                  onChange={(e) => setManualForm({ ...manualForm, filamentId: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
                >
                  {filaments.map(f => (
                    <option key={f.id} value={f.id}>{formatFilamentLabel(f)}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Grams</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="85"
                  value={manualForm.grams}
                  onChange={(e) => setManualForm({ ...manualForm, grams: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Event Deadline</label>
                <select
                  value={manualForm.eventId}
                  onChange={(e) => setManualForm({ ...manualForm, eventId: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-700"
                >
                  <option value="">None</option>
                  {upcomingEvents.map(ev => (
                    <option key={ev.id} value={ev.id}>{ev.name}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-xs font-black uppercase tracking-wider transition-colors"
                >
                  + Add
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* QUEUE-WIDE FILAMENT REQUIREMENTS */}
      {filamentTotals.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1.5 mr-1">
            <Layers size={12} className="text-blue-500" /> Total Filament Needed:
          </span>
          {filamentTotals.map((ft) => (
            <span
              key={String(ft.filamentId)}
              title={ft.exceedsSpool ? `Exceeds listed spool weight (${ft.spoolGrams}g)` : `${ft.label}`}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-bold ${
                ft.exceedsSpool
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                style={{ backgroundColor: ft.color }}
              />
              <span>{ft.label}:</span>
              <span className="font-black">{ft.totalGrams}g</span>
              {ft.exceedsSpool && <AlertTriangle size={11} className="text-amber-600" />}
            </span>
          ))}
        </div>
      )}

      {/* VIEW SWITCHER: BOARD / TIMELINE / WEEK CALENDAR / PRINT LOG */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap bg-slate-100 p-1 rounded-2xl border border-slate-200/80">
          {[
            { id: 'board', label: 'Queue Board', icon: LayoutGrid },
            { id: 'timeline', label: 'Timeline (Gantt)', icon: Clock },
            { id: 'calendar', label: 'Week Calendar', icon: Calendar },
            { id: 'log', label: 'Print Log', icon: ClipboardList, badge: finishedItems.length || null },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all ${
                  viewMode === tab.id
                    ? 'bg-white text-blue-600 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon size={13} /> {tab.label}
                {tab.badge && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-black ${
                    viewMode === tab.id ? 'bg-blue-100 text-blue-700' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <span className="text-[11px] font-semibold text-slate-400">
          {viewMode === 'board'
            ? 'Assign from To Be Printed onto a printer, then Start Slot #1'
            : viewMode === 'timeline'
              ? 'Hour-by-hour printer load & overnight runs'
              : viewMode === 'calendar'
                ? '7-day printer schedule & upcoming Event deadlines'
                : 'Completed & failed print history, printer hours & success rates'}
        </span>
      </div>

      {/* SCHEDULE VIEW CONTENT */}
      {viewMode === 'log' ? (
        <PrintLogView
          queue={queue}
          finishedItems={finishedItems}
          printers={printers}
          filaments={filaments}
          settings={settings}
          bridgePaired={bridgePaired}
          onOpenInSlicer={handleOpenInSlicer}
          onDeleteLibraryFile={handleDeleteLibraryFileOnly}
          onToggleTrackWaste={(val) => updateSettings({ trackFilamentWaste: val })}
          onUpdateLogItem={handleUpdateLogItem}
          onRequeueToBacklog={handleRequeueToBacklog}
          onDeleteItem={handleDeleteItem}
          onClearFinished={handleClearFinished}
        />
      ) : viewMode !== 'board' ? (
        <PrintScheduleCalendar
          boards={printerBoards}
          backlogCount={summary.backlogCount}
          backlogHours={summary.backlogHours}
          onJumpToBoard={() => setViewMode('board')}
          events={events}
          filaments={filaments}
          settings={settings}
          now={now}
          viewMode={viewMode}
          onStartPrint={handleStartPrint}
          onCompletePrint={handleCompletePrint}
          onFailPrint={handleFailPrint}
          onUnstartPrint={handleUnstartPrint}
          onUpdateTiming={handleUpdatePrintTiming}
        />
      ) : (
        <div className="space-y-6">
          {/* STEP 1 POOL: "TO BE PRINTED" BACKLOG */}
          <div className="bg-white rounded-[2rem] border border-indigo-200/80 shadow-xs overflow-hidden">
            <div className="px-5 py-4 bg-indigo-50/60 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <Inbox size={16} />
                </div>
                <div>
                  <h3 className="font-black text-slate-800 text-sm flex items-center gap-2">
                    To Be Printed
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-black">
                      {backlog.length}
                    </span>
                  </h3>
                  <div className="text-[10px] font-bold text-slate-500">
                    {backlog.length > 0
                      ? `${formatHoursShort(summary.backlogHours)} unassigned — pick a short print for daytime or long print for overnight`
                      : 'All plates assigned to printers'}
                  </div>
                </div>
              </div>

              {backlog.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={backlogSort}
                    onChange={(e) => setBacklogSort(e.target.value)}
                    className="!h-8 !py-0 !px-2.5 !text-[10px] font-black uppercase tracking-wider bg-white border border-indigo-200 rounded-xl text-slate-600"
                    title="Sort To Be Printed list"
                  >
                    <option value="added">Sort: Added Order</option>
                    <option value="shortest">Sort: Shortest First</option>
                    <option value="longest">Sort: Longest First</option>
                    <option value="event">Sort: Event Deadline</option>
                  </select>
                  {printers.length > 0 && (
                    <button
                      type="button"
                      onClick={handleAutoAssignBacklog}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 text-[10px] font-black uppercase tracking-wider transition-colors"
                    >
                      <Wand2 size={12} /> Auto-Assign All
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="p-4">
              {sortedBacklog.length === 0 ? (
                <div className="py-6 text-center text-xs font-semibold text-slate-400 italic">
                  Nothing waiting in To Be Printed — drop a .3mf above or click &ldquo;Add to Print Queue&rdquo; from the Calculator.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sortedBacklog.map((item) => {
                    const linkedEvent = item.eventId ? events.find(e => e.id === item.eventId) : null;
                    const linkedProduct = item.inventoryId
                      ? printedParts.find(p => String(p.id) === String(item.inventoryId))
                      : null;

                    return (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-2xl bg-slate-50/70 border border-slate-200/80 flex flex-col justify-between gap-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setEditingTimeItemId(editingTimeItemId === item.id ? null : item.id)}
                                title="Click to edit duration"
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-black hover:brightness-95 transition-all ${getDurationBadgeStyle(item.hours)}`}
                              >
                                <Clock size={10} /> {formatHoursShort(item.hours)} <Pencil size={9} className="opacity-60" />
                              </button>
                              <span className="font-black text-slate-800 text-sm truncate">{item.title}</span>
                              {item.qty > 1 && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 text-[10px] font-black">
                                  ×{item.qty}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.fileName ? (
                                (() => {
                                  const slicedReady = item.isSlicedGcode || isSlicedGcodeFile(item.fileName, item.accuracy);
                                  return (
                                    <span
                                      title={item.plateGcodePath ? `${item.fileName} (${item.plateGcodePath})` : item.fileName}
                                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[10px] truncate max-w-[240px] ${
                                        slicedReady
                                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                          : 'bg-amber-50 border-amber-200 text-amber-800'
                                      }`}
                                    >
                                      <FileBox size={10} className={slicedReady ? 'text-emerald-600 shrink-0' : 'text-amber-600 shrink-0'} />
                                      <span className="truncate">{item.fileName}</span>
                                      {slicedReady && <CheckCircle2 size={9} className="text-emerald-600 shrink-0" />}
                                    </span>
                                  );
                                })()
                              ) : null}
                              <button
                                type="button"
                                onClick={() => handleStartLinkFile(item.id)}
                                title="Attach or update sliced .gcode.3mf file for exact time & future LAN bridge"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-500 hover:border-blue-400 hover:text-blue-600 text-[10px] font-bold transition-colors"
                              >
                                <Link2 size={10} /> {item.fileName ? 'Swap .3mf' : 'Link .gcode.3mf'}
                              </button>
                              {bridgePaired && (item.libraryFileName || item.fileName) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenInSlicer(item)}
                                  title="Open saved file in your local slicer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-600 hover:text-white text-[10px] font-black transition-colors"
                                >
                                  <ExternalLink size={10} /> Open in Slicer
                                </button>
                              )}
                              {linkedEvent && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-black">
                                  <Calendar size={10} /> {linkedEvent.name} ({linkedEvent.date})
                                </span>
                              )}
                              {linkedProduct && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[10px] font-bold">
                                  <Box size={10} /> +{item.qty || 1} {linkedProduct.name}
                                </span>
                              )}
                              {(item.materials || []).map((m, mIdx) => {
                                const spool = filaments.find(f => String(f.id) === String(m.filamentId));
                                return (
                                  <span
                                    key={mIdx}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200/80 text-[10px] font-semibold text-slate-600"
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
                            </div>
                            {item.notes && (
                              <div className="inline-flex items-start gap-1.5 px-2 py-1 rounded-lg bg-amber-50/70 border border-amber-200/70 text-[10px] font-medium text-slate-700 mt-1">
                                <MessageSquare size={10} className="text-amber-600 shrink-0 mt-0.5" />
                                <span>{item.notes}</span>
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => handleDeleteItem(item.id)}
                            title="Remove from To Be Printed"
                            className="p-1 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50 shrink-0"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>

                        {editingTimeItemId === item.id && (
                          <PrintTimeEditor
                            key={item.id}
                            item={item}
                            onApplyTiming={handleUpdatePrintTiming}
                            onClose={() => setEditingTimeItemId(null)}
                          />
                        )}

                        {/* Quick-assign to printer buttons */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/60">
                          <span className="text-[9px] font-black uppercase tracking-wider text-slate-400 mr-0.5">
                            Send to:
                          </span>
                          {printers.length <= 4 ? (
                            printers.map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handleAssignToPrinter(item.id, p.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 hover:border-blue-500 hover:bg-blue-50 hover:text-blue-700 text-[10px] font-black transition-colors"
                              >
                                <ArrowRight size={10} className="text-blue-500" /> {p.name}
                              </button>
                            ))
                          ) : (
                            <select
                              value=""
                              onChange={(e) => {
                                if (e.target.value) handleAssignToPrinter(item.id, e.target.value);
                              }}
                              className="!h-7 !py-0 !px-2 !text-[10px] font-bold bg-white border border-slate-200 rounded-lg text-slate-700"
                            >
                              <option value="">Assign to printer...</option>
                              {printers.map(p => (
                                <option key={p.id} value={p.id}>{p.name}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* STEP 2 & 3: PER-PRINTER QUEUES (SLOT #1 TOP + WAITING LIST) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {printerBoards.map((board) => {
              const isPrinting = board.printingCount > 0;
              const hasQueue = board.activeCount > 0;
              const topItem = board.items[0] || null;
              const waitingItems = board.items.slice(1);
              const queuedSiblings = board.items.filter(i => i.status === 'queued');

              const renderPrinterPlateCard = (item, isTopSlot) => {
                const linkedEvent = item.eventId ? events.find(e => e.id === item.eventId) : null;
                const deadline = linkedEvent ? evaluateEventDeadline(item.scheduledEnd, linkedEvent) : null;
                const linkedProduct = item.inventoryId
                  ? printedParts.find(p => String(p.id) === String(item.inventoryId))
                  : null;
                const queuedIdx = queuedSiblings.findIndex(i => i.id === item.id);
                const isItemPrinting = item.status === 'printing';

                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-2xl border transition-all space-y-2.5 ${
                      isItemPrinting
                        ? 'bg-emerald-50/50 border-emerald-300 shadow-xs'
                        : isTopSlot
                          ? 'bg-blue-50/40 border-blue-200 shadow-xs'
                          : 'bg-slate-50/70 border-slate-200/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isItemPrinting ? (
                            <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[9px] font-black uppercase tracking-wider">
                              Printing {item.progressPct}%
                            </span>
                          ) : isTopSlot ? (
                            <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[9px] font-black uppercase tracking-wider">
                              Up Next • Ready to Start
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-600 text-[9px] font-black uppercase tracking-wider">
                              Waiting #{item.slotIndex + 1}
                            </span>
                          )}
                          <span className="font-black text-slate-800 text-sm truncate">{item.title}</span>
                          {item.qty > 1 && (
                            <span className="px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 text-[10px] font-black">
                              ×{item.qty}
                            </span>
                          )}
                        </div>

                        {/* Timing row */}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-[11px] font-semibold text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock size={11} className="text-slate-400" />
                            {isItemPrinting
                              ? `${formatHoursShort(item.remainingHours)} left of ${formatHoursShort(item.hours)}`
                              : formatHoursShort(item.hours)}
                          </span>
                          <span className="text-slate-400">
                            {isItemPrinting
                              ? `Finishes ${formatScheduleTime(item.scheduledEnd, now)}`
                              : `${formatScheduleTime(item.scheduledStart, now)} → ${formatScheduleTime(item.scheduledEnd, now)}`}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingTimeItemId(editingTimeItemId === item.id ? null : item.id)}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-black transition-colors ${
                              editingTimeItemId === item.id
                                ? (isItemPrinting ? 'bg-emerald-600 text-white' : 'bg-blue-600 text-white')
                                : (isItemPrinting
                                  ? 'bg-white border border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                  : 'bg-white border border-slate-200 text-slate-500 hover:border-blue-300 hover:text-blue-600')
                            }`}
                            title={isItemPrinting ? 'Edit duration, start time, or sync time left' : 'Edit duration'}
                          >
                            <Pencil size={9} /> {isItemPrinting ? 'Edit Time' : 'Duration'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[10px] font-bold">
                          {item.fileName && (() => {
                            const slicedReady = item.isSlicedGcode || isSlicedGcodeFile(item.fileName, item.accuracy);
                            return (
                              <span
                                title={item.plateGcodePath ? `${item.fileName} (${item.plateGcodePath})` : item.fileName}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono truncate max-w-[260px] ${
                                  slicedReady
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-amber-50 border-amber-200 text-amber-800'
                                }`}
                              >
                                <FileBox size={10} className={slicedReady ? 'text-emerald-600 shrink-0' : 'text-amber-600 shrink-0'} />
                                <span className="truncate">{item.fileName}</span>
                                {slicedReady && <CheckCircle2 size={9} className="text-emerald-600 shrink-0" />}
                              </span>
                            );
                          })()}
                          {!isItemPrinting && (
                            <button
                              type="button"
                              onClick={() => handleStartLinkFile(item.id)}
                              title="Attach or update sliced .gcode.3mf file for exact time & future LAN bridge"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-500 hover:border-blue-400 hover:text-blue-600 text-[10px] font-bold transition-colors"
                            >
                              <Link2 size={10} /> {item.fileName ? 'Swap .3mf' : 'Link .gcode.3mf'}
                            </button>
                          )}
                          {bridgePaired && (item.libraryFileName || item.fileName) && (
                            <button
                              type="button"
                              onClick={() => handleOpenInSlicer(item)}
                              title="Open saved file in your local slicer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-600 hover:text-white text-[10px] font-black transition-colors"
                            >
                              <ExternalLink size={10} /> Open in Slicer
                            </button>
                          )}
                          {linkedProduct && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700">
                              <Box size={10} /> +{item.qty || 1} {linkedProduct.name}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Reorder & Delete */}
                      <div className="flex items-center gap-0.5 shrink-0">
                        {!isItemPrinting && queuedIdx > 0 && (
                          <button
                            type="button"
                            onClick={() => handleMoveItem(item, 'up')}
                            title={queuedIdx === 1 && !isPrinting ? 'Promote to Up Next (Slot #1)' : 'Move earlier'}
                            className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-white"
                          >
                            <ArrowUp size={13} />
                          </button>
                        )}
                        {!isItemPrinting && queuedIdx >= 0 && queuedIdx < queuedSiblings.length - 1 && (
                          <button
                            type="button"
                            onClick={() => handleMoveItem(item, 'down')}
                            title="Move later"
                            className="p-1 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-white"
                          >
                            <ArrowDown size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id)}
                          title="Remove completely"
                          className="p-1 rounded-lg text-slate-300 hover:text-red-500 hover:bg-red-50"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Live progress bar */}
                    {isItemPrinting && (
                      <div className="w-full h-1.5 bg-emerald-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all"
                          style={{ width: `${item.progressPct}%` }}
                        />
                      </div>
                    )}

                    {/* Inline Duration / Start Time / Remaining Time Editor */}
                    {editingTimeItemId === item.id && (
                      <PrintTimeEditor
                        key={item.id}
                        item={item}
                        onApplyTiming={handleUpdatePrintTiming}
                        onClose={() => setEditingTimeItemId(null)}
                      />
                    )}

                        {item.notes && (
                          <div className="inline-flex items-start gap-1.5 px-2 py-1 rounded-lg bg-amber-50/70 border border-amber-200/70 text-[10px] font-medium text-slate-700">
                            <MessageSquare size={10} className="text-amber-600 shrink-0 mt-0.5" />
                            <span>{item.notes}</span>
                          </div>
                        )}

                        {/* Filaments & Event Deadline */}
                    {((item.materials && item.materials.length > 0) || deadline) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(item.materials || []).map((m, mIdx) => {
                          const spool = filaments.find(f => String(f.id) === String(m.filamentId));
                          return (
                            <span
                              key={mIdx}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-slate-200/80 text-[10px] font-semibold text-slate-600"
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
                    )}

                    {/* Action Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-200/60">
                      <div className="flex items-center gap-1.5">
                        {!isItemPrinting && (
                          <button
                            type="button"
                            onClick={() => handleAssignToPrinter(item.id, null)}
                            title="Move back to To Be Printed backlog"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-slate-500 hover:border-indigo-400 hover:text-indigo-600 text-[10px] font-bold transition-colors"
                          >
                            <Undo2 size={10} /> Backlog
                          </button>
                        )}
                        {!isItemPrinting && printers.length > 1 && (
                          <select
                            value={item.printerId ?? ''}
                            onChange={(e) => handleAssignToPrinter(item.id, e.target.value)}
                            className="!h-7 !py-0 !px-2 !text-[10px] font-bold bg-white border border-slate-200 rounded-lg text-slate-600"
                            title="Move to another printer"
                          >
                            {printers.map(p => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isItemPrinting ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleCompletePrint(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] font-black uppercase tracking-wider transition-colors"
                            >
                              <CheckCircle2 size={10} /> Complete
                            </button>
                            <button
                              type="button"
                              onClick={() => handleFailPrint(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 text-[10px] font-black uppercase tracking-wider transition-colors"
                            >
                              <XCircle size={10} /> Failed
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUnstartPrint(item)}
                              title="Cancel & reset to Ready to Start"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 text-[10px] font-black uppercase tracking-wider transition-colors"
                            >
                              <RotateCcw size={10} /> Cancel
                            </button>
                          </>
                        ) : item.canStart ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStartPrint(item)}
                              className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-[10px] font-black uppercase tracking-wider shadow-xs transition-colors"
                            >
                              <Play size={10} /> Start Print
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCompletePrint(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[10px] font-black uppercase tracking-wider transition-colors"
                            >
                              <CheckCircle2 size={10} /> Complete
                            </button>
                          </>
                        ) : (
                          <span className="text-[10px] font-bold text-slate-400 italic">
                            Waiting in queue
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              };

              return (
                <div
                  key={String(board.printer.id)}
                  className="bg-white rounded-[2rem] border border-slate-200/80 shadow-xs overflow-hidden flex flex-col"
                >
                  {/* Printer Header */}
                  <div className={`px-5 py-4 border-b flex flex-wrap items-center justify-between gap-2 ${
                    isPrinting
                      ? 'bg-emerald-50/70 border-emerald-100'
                      : hasQueue
                        ? 'bg-blue-50/50 border-blue-100'
                        : 'bg-slate-50/70 border-slate-100'
                  }`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        isPrinting
                          ? 'bg-emerald-600 text-white'
                          : hasQueue
                            ? 'bg-blue-600 text-white'
                            : 'bg-slate-200 text-slate-500'
                      }`}>
                        <Printer size={16} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-black text-slate-800 text-sm truncate">{board.printer.name}</h3>
                        <div className="text-[10px] font-bold text-slate-500">
                          {hasQueue
                            ? `${board.activeCount} ${board.activeCount === 1 ? 'plate' : 'plates'} • ${formatHoursShort(board.remainingHours)} left`
                            : 'Idle — assign a plate from To Be Printed'}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {isPrinting ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[9px] font-black uppercase tracking-wider">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> {topItem?.isLiveSynced ? 'Printing • Live' : 'Printing'}
                        </span>
                      ) : hasQueue ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-700 text-[9px] font-black uppercase tracking-wider">
                          Ready to Start
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-200/80 text-slate-500 text-[9px] font-black uppercase tracking-wider">
                          Idle
                        </span>
                      )}
                      {board.estimatedFinish && (
                        <div className="text-[10px] font-bold text-slate-500 mt-1">
                          Done {formatScheduleTime(board.estimatedFinish, now)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* LIVE BAMBU LAN BRIDGE TELEMETRY STRIP */}
                  {board.liveStatus && (() => {
                    const live = board.liveStatus;
                    const liveState = String(live.gcode_state || 'IDLE').toUpperCase();
                    const isOnline = board.isLiveOnline;
                    const isLiveRunning = isOnline && (liveState === 'RUNNING' || liveState === 'PREPARE' || liveState === 'PAUSE');
                    const amsTrays = Array.isArray(live.ams_trays) ? live.ams_trays : [];

                    return (
                      <div className={`px-4 py-2.5 border-b text-[11px] space-y-2 ${
                        isOnline ? 'bg-slate-900 text-slate-100 border-slate-800' : 'bg-slate-100 text-slate-500 border-slate-200/80'
                      }`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            {isOnline ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-black uppercase tracking-wider">
                                <Wifi size={10} /> Live • {liveState}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-500 text-[9px] font-black uppercase tracking-wider">
                                <WifiOff size={10} /> Bridge Offline
                              </span>
                            )}
                            {isOnline && (live.nozzle_temp !== null || live.bed_temp !== null) && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-300">
                                <Thermometer size={10} className="text-amber-400" />
                                {live.nozzle_temp !== null ? `${Math.round(live.nozzle_temp)}°` : '—'} / {live.bed_temp !== null ? `${Math.round(live.bed_temp)}°C` : '—'}
                              </span>
                            )}
                            {isOnline && live.total_layer_num > 0 && (
                              <span className="text-[10px] font-bold text-slate-300">
                                Layer {live.layer_num ?? 0}/{live.total_layer_num}
                              </span>
                            )}
                            {isLiveRunning && (
                              <span className="text-[10px] font-black text-emerald-300">
                                {live.progress_pct}% • {formatHoursShort((live.remaining_minutes || 0) / 60)} left
                              </span>
                            )}
                          </div>

                          {isOnline && amsTrays.length > 0 && (
                            <div className="flex items-center gap-1 shrink-0" title="Live AMS slots">
                              <span className="text-[9px] font-bold text-slate-400 mr-0.5">AMS</span>
                              {amsTrays.map((t) => (
                                <span
                                  key={t.slot}
                                  title={`AMS Slot ${t.slot}: ${t.subBrand || t.type} (${t.color})`}
                                  className="w-3 h-3 rounded-full border border-white/40 shrink-0"
                                  style={{ backgroundColor: t.color }}
                                />
                              ))}
                            </div>
                          )}
                        </div>

                        {isOnline && (live.subtask_name || live.current_file) && isLiveRunning && (
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            Printer running: <span className="text-slate-200">{live.subtask_name || live.current_file}</span>
                          </div>
                        )}

                        {/* Smart 1-click Live Sync Prompts */}
                        {isLiveRunning && topItem && topItem.canStart && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-700/80">
                            <span className="text-[10px] font-bold text-blue-300">
                              Printer is running — sync with Slot #1?
                            </span>
                            <button
                              type="button"
                              onClick={() => handleStartAndSyncLive(topItem, live)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-[10px] font-black uppercase tracking-wider transition-colors"
                            >
                              <Play size={10} /> Start Slot #1 &amp; Sync
                            </button>
                          </div>
                        )}

                        {isOnline && liveState === 'FINISH' && topItem && topItem.status === 'printing' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-700/80">
                            <span className="text-[10px] font-bold text-emerald-300">
                              Printer reported Finished!
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCompletePrint(topItem)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-white text-[10px] font-black uppercase tracking-wider transition-colors"
                            >
                              <CheckCircle2 size={10} /> Mark Slot #1 Complete
                            </button>
                          </div>
                        )}

                        {isOnline && liveState === 'FAILED' && topItem && topItem.status === 'printing' && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-slate-700/80">
                            <span className="text-[10px] font-bold text-red-300">
                              Printer reported a Failed print!
                            </span>
                            <button
                              type="button"
                              onClick={() => handleFailPrint(topItem)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500 hover:bg-red-400 text-white text-[10px] font-black uppercase tracking-wider transition-colors"
                            >
                              <XCircle size={10} /> Log Failure &amp; Reset
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Printer Queue Body */}
                  <div className="p-4 space-y-3 flex-1">
                    {!topItem ? (
                      <div className="py-8 text-center text-xs text-slate-400 font-semibold italic">
                        No prints queued on this printer yet.
                      </div>
                    ) : (
                      <>
                        {/* Slot #1: Active / Up Next */}
                        {renderPrinterPlateCard(topItem, true)}

                        {/* Slots #2+: Waiting Queue */}
                        {waitingItems.length > 0 && (
                          <div className="space-y-2.5 pt-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                                Waiting Queue ({waitingItems.length})
                              </span>
                              <div className="flex-1 h-px bg-slate-200/70" />
                            </div>
                            {waitingItems.map((wItem) => renderPrinterPlateCard(wItem, false))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LAN BRIDGE STATUS FOOTER */}
      <div className="px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200/70 text-[11px] font-medium text-slate-500 flex flex-wrap items-center justify-between gap-2">
        <span>
          <span className="font-black text-slate-700">
            {liveConnectedCount > 0 ? 'Bambu LAN Bridge: Live Sync Active' : 'Dispatch Mode: Manual (Bambu Studio / Handy)'}
          </span>{' '}
          — {liveConnectedCount > 0
            ? 'Progress, remaining minutes, temps & AMS slots sync automatically from your local bridge.'
            : 'Run the local bridge/ daemon for live progress & ETA sync (see bridge/README.md).'}
          {settings.localPrintFolder ? (
            <> Folder: <span className="font-mono text-slate-600">{settings.localPrintFolder}</span></>
          ) : null}
        </span>
        {liveConnectedCount > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {offlinePrinterNames.length > 0 && (
              <span className="text-[10px] font-bold text-slate-400">
                Not live: <span className="text-slate-600">{offlinePrinterNames.join(', ')}</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full">
              <Wifi size={11} /> {liveConnectedCount}/{printers.length} Live
            </span>
          </div>
        ) : (
          <span className="text-[10px] font-black uppercase tracking-wider text-blue-600 bg-blue-50 px-2.5 py-1 rounded-full">
            LAN Bridge Ready
          </span>
        )}
      </div>
    </div>
  );
};

export default PrintQueueTab;
