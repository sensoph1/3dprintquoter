import React, { useState, useRef } from 'react';
import {
  Upload, FileBox, CheckCircle2, AlertTriangle, X,
  Layers, Clock, Scale, Printer, Sparkles, RefreshCw,
  Plus, Palette, Search, Check, HardDrive, ExternalLink
} from 'lucide-react';
import {
  getLocalBridgePrefs,
  isLocalBridgeConfigured,
  saveFileToLocalBridge,
  openFileInSlicer,
} from '../utils/localBridgeClient';
import {
  parsePrintFile,
  estimateFromMesh,
  matchFilamentToLibrary,
  matchPrinterToLibrary,
  MATERIAL_DENSITIES,
} from '../utils/printFileParser';
import {
  COMMON_BRANDS,
  formatFilamentLabel,
  normalizeHexColor,
  searchFilamentPresets,
  suggestFilamentDefaults,
} from '../utils/filamentPresets';
import generateUniqueId from '../utils/idGenerator';

const formatDuration = (hours) => {
  const totalMins = Math.round((Number(hours) || 0) * 60);
  if (totalMins <= 0) return '0m';
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

const makeDetectedSpoolKey = (f = {}) => {
  const type = String(f.type || 'PLA').toUpperCase().trim();
  const hex = f.color ? normalizeHexColor(f.color, '') : '';
  const profile = String(f.settingsName || '').trim().toLowerCase();
  return `${type}|${hex}|${profile}`;
};

const FileImportCard = ({ job, setJob, library, saveToDisk }) => {
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState(null);
  const [importSummary, setImportSummary] = useState(null);
  const [estOptions, setEstOptions] = useState({
    material: 'PLA',
    density: null,
    supports: 'none',
    speedProfile: 'bambu',
    smoothTimelapse: false,
  });
  // Hybrid quick-add state: null | { mode: 'single' | 'batch', rows: [...] }
  const [quickAdd, setQuickAdd] = useState(null);
  const [presetPickerRowIdx, setPresetPickerRowIdx] = useState(null);
  const [presetQuery, setPresetQuery] = useState('');
  const [lastRawFile, setLastRawFile] = useState(null);
  const [savedLibraryName, setSavedLibraryName] = useState('');
  const [librarySaving, setLibrarySaving] = useState(false);
  const fileInputRef = useRef(null);

  const defaultFilamentId = library.filaments?.[0]?.id || 1;
  const brandSuggestions = Array.from(
    new Set([
      ...(library.filaments || []).map(f => String(f.brand || '').trim()).filter(Boolean),
      ...COMMON_BRANDS,
    ])
  );

  const applyParsedToJob = (parsed, nextEstOptions) => {
    const matchedPrinter = matchPrinterToLibrary(library.printers, parsed.printerModel);

    // Map each plate's detected filaments to the user's library spools and deduplicate across plates
    const detectedByKey = new Map();
    const mappedPlates = parsed.plates.map((plate, plateIdx) => {
      const mats = (plate.filaments && plate.filaments.length > 0)
        ? plate.filaments.map((f, matIdx) => {
            const match = matchFilamentToLibrary(library.filaments, f);
            const key = makeDetectedSpoolKey(f);
            const plateNum = plate.index || plateIdx + 1;

            if (!detectedByKey.has(key)) {
              detectedByKey.set(key, {
                key,
                slot: f.slot,
                type: f.type || 'PLA',
                color: f.color ? normalizeHexColor(f.color, '') : '',
                settingsName: f.settingsName || '',
                vendor: f.vendor || '',
                cost: f.cost ?? null,
                totalGrams: 0,
                plateIndices: [],
                targets: [],
                filamentId: match.filamentId,
                matchedName: match.matchedName,
                confidence: match.confidence,
                addedToLibrary: false,
              });
            }
            const entry = detectedByKey.get(key);
            entry.totalGrams = Math.round((entry.totalGrams + (parseFloat(f.grams) || 0)) * 10) / 10;
            if (!entry.plateIndices.includes(plateNum)) {
              entry.plateIndices.push(plateNum);
            }
            entry.targets.push({ plateIdx, matIdx });

            return {
              filamentId: match.filamentId,
              grams: f.grams,
            };
          })
        : [{ filamentId: defaultFilamentId, grams: plate.totalGrams || 0 }];

      return {
        name: plate.name || `Plate ${plateIdx + 1}`,
        hours: plate.hours || 0,
        materials: mats,
      };
    });

    const detectedSpools = Array.from(detectedByKey.values());
    const flatMaterials = mappedPlates.flatMap(p => p.materials);
    const totalHours = Math.round(
      mappedPlates.reduce((sum, p) => sum + (parseFloat(p.hours) || 0), 0) * 100
    ) / 100;

    setJob({
      ...job,
      name: parsed.projectName || job.name,
      sourceFileName: parsed.fileName || '',
      qty: parsed.qty || 1,
      hours: totalHours,
      plates: mappedPlates,
      materials: flatMaterials,
      ...(matchedPrinter ? { selectedPrinterId: matchedPrinter.id } : {}),
      ...(parsed.specs?.infill ? { infill: parsed.specs.infill } : {}),
      ...(parsed.specs?.walls ? { walls: parsed.specs.walls } : {}),
      ...(parsed.specs?.layerHeight ? { layerHeight: parsed.specs.layerHeight } : {}),
    });

    setQuickAdd(null);
    setPresetPickerRowIdx(null);
    setImportSummary({
      ...parsed,
      matchedPrinterName: matchedPrinter?.name || null,
      detectedSpools,
      estOptions: nextEstOptions,
    });
  };

  const openSingleQuickAdd = (spool) => {
    const defaults = suggestFilamentDefaults(spool, library.filaments);
    setPresetPickerRowIdx(null);
    setPresetQuery('');
    setQuickAdd({
      mode: 'single',
      rows: [
        {
          spoolKey: spool.key,
          ...defaults,
        },
      ],
    });
  };

  const openBatchQuickAdd = (missingSpools) => {
    setPresetPickerRowIdx(null);
    setPresetQuery('');
    setQuickAdd({
      mode: 'batch',
      rows: missingSpools.map((spool) => ({
        spoolKey: spool.key,
        ...suggestFilamentDefaults(spool, library.filaments),
      })),
    });
  };

  const updateQuickAddRow = (idx, field, val) => {
    setQuickAdd(prev => {
      if (!prev) return null;
      const nextRows = prev.rows.map((r, i) => (i === idx ? { ...r, [field]: val } : r));
      return { ...prev, rows: nextRows };
    });
  };

  const removeQuickAddRow = (idx) => {
    setQuickAdd(prev => {
      if (!prev) return null;
      const nextRows = prev.rows.filter((_, i) => i !== idx);
      if (nextRows.length === 0) return null;
      return { ...prev, rows: nextRows };
    });
    if (presetPickerRowIdx === idx) setPresetPickerRowIdx(null);
  };

  const applyPresetToQuickAddRow = (idx, preset) => {
    setQuickAdd(prev => {
      if (!prev) return null;
      const nextRows = prev.rows.map((r, i) =>
        i === idx
          ? { ...r, brand: preset.brand, name: preset.material, colorName: preset.colorName, color: preset.color }
          : r
      );
      return { ...prev, rows: nextRows };
    });
    setPresetPickerRowIdx(null);
    setPresetQuery('');
  };

  const handleSaveQuickAdd = (e) => {
    e.preventDefault();
    if (!quickAdd || !saveToDisk || !importSummary) return;

    const validRows = quickAdd.rows.filter(r => String(r.name || '').trim() && (parseFloat(r.price) || 0) >= 0);
    if (validRows.length === 0) return;

    const createdByKey = new Map();
    const newSpools = validRows.map((row) => {
      const spool = {
        id: generateUniqueId(),
        brand: String(row.brand || '').trim(),
        name: String(row.name || '').trim(),
        colorName: String(row.colorName || '').trim(),
        price: parseFloat(row.price) || 0,
        grams: Math.max(1, parseFloat(row.grams) || 1000),
        color: normalizeHexColor(row.color, '#3b82f6'),
      };
      createdByKey.set(row.spoolKey, spool);
      return spool;
    });

    // Save all newly created spools into library via canonical saveToDisk
    saveToDisk({
      ...library,
      filaments: [...(library.filaments || []), ...newSpools],
    });

    // Assign newly created spool IDs to every matching plate/material slot in the active Calculator job
    const nextJobPlates = (job.plates || []).map(p => ({
      ...p,
      materials: (p.materials || []).map(m => ({ ...m })),
    }));

    const nextDetectedSpools = (importSummary.detectedSpools || []).map((s) => {
      const created = createdByKey.get(s.key);
      if (!created) return s;
      for (const { plateIdx, matIdx } of s.targets || []) {
        if (nextJobPlates[plateIdx]?.materials?.[matIdx]) {
          nextJobPlates[plateIdx].materials[matIdx].filamentId = created.id;
        }
      }
      return {
        ...s,
        filamentId: created.id,
        matchedName: formatFilamentLabel(created),
        confidence: 'high',
        addedToLibrary: true,
        color: created.color,
      };
    });

    setJob({
      ...job,
      plates: nextJobPlates,
      materials: nextJobPlates.flatMap(p => p.materials),
    });

    setImportSummary({
      ...importSummary,
      detectedSpools: nextDetectedSpools,
    });

    setQuickAdd(null);
    setPresetPickerRowIdx(null);
  };

  const handleFile = async (file) => {
    if (!file) return;
    setError(null);
    setIsParsing(true);

    try {
      const parsed = await parsePrintFile(file);

      const initialEst = {
        material: parsed.defaultEstimateOptions?.material || 'PLA',
        density: parsed.defaultEstimateOptions?.density || null,
        supports: parsed.defaultEstimateOptions?.supports || 'none',
        speedProfile: parsed.defaultEstimateOptions?.speedProfile || 'bambu',
        smoothTimelapse: Boolean(parsed.defaultEstimateOptions?.smoothTimelapse),
      };
      setEstOptions(initialEst);

      // If this is a mesh estimate, calculate using the Calculator's current specs (or parsed project specs)
      if (parsed.accuracy === 'estimated' && parsed.meshStats) {
        const effectiveInfill = parsed.specs?.infill || job.infill || '15%';
        const effectiveWalls = parsed.specs?.walls || job.walls || '3';
        const effectiveLayer = parsed.specs?.layerHeight || job.layerHeight || '0.2mm';
        const effectiveQty = parsed.qty || 1;

        const hasPerPlateMeshes = parsed.plates.some(p => p.meshStats);
        if (hasPerPlateMeshes) {
          parsed.plates = parsed.plates.map((plate) => {
            const plateStats = plate.meshStats || parsed.meshStats;
            const est = estimateFromMesh(plateStats, {
              ...initialEst,
              infill: effectiveInfill,
              walls: effectiveWalls,
              layerHeight: effectiveLayer,
              qty: effectiveQty,
            });
            const ratios = plate.extruderRatios?.length > 0
              ? plate.extruderRatios
              : [{ slot: 1, ratio: 1 }];
            const updatedFilaments = (plate.filaments && plate.filaments.length > 0)
              ? plate.filaments.map((f, fIdx) => ({
                  ...f,
                  grams: Math.round(Math.max(0.1, est.grams * (ratios[fIdx]?.ratio ?? (1 / plate.filaments.length))) * 10) / 10,
                }))
              : [{ slot: 1, grams: est.grams, type: initialEst.material, color: '', settingsName: '' }];
            const plateGrams = Math.round(updatedFilaments.reduce((s, f) => s + f.grams, 0) * 10) / 10;
            return {
              ...plate,
              hours: est.hours,
              seconds: Math.round(est.hours * 3600),
              totalGrams: plateGrams,
              filaments: updatedFilaments,
            };
          });
          parsed.totalHours = Math.round(parsed.plates.reduce((s, p) => s + p.hours, 0) * 100) / 100;
          parsed.totalGrams = Math.round(parsed.plates.reduce((s, p) => s + p.totalGrams, 0) * 10) / 10;
        } else {
          const est = estimateFromMesh(parsed.meshStats, {
            ...initialEst,
            infill: effectiveInfill,
            walls: effectiveWalls,
            layerHeight: effectiveLayer,
            qty: effectiveQty,
          });
          parsed.totalHours = est.hours;
          parsed.totalGrams = est.grams;
          if (parsed.plates[0]) {
            parsed.plates[0].hours = est.hours;
            parsed.plates[0].totalGrams = est.grams;
            if (parsed.plates[0].filaments[0]) {
              parsed.plates[0].filaments[0].grams = est.grams;
              parsed.plates[0].filaments[0].type = initialEst.material;
            }
          }
        }
      }

      applyParsedToJob(parsed, initialEst);
      setLastRawFile(file);
      setSavedLibraryName('');

      // Optionally auto-archive to local library if enabled in Settings -> Local Print Bridge
      const bridgePrefs = getLocalBridgePrefs();
      if (bridgePrefs.token && bridgePrefs.autoSaveOnCalc) {
        saveFileToLocalBridge(file).then((saved) => {
          if (saved.ok && saved.data?.fileName) {
            setSavedLibraryName(saved.data.fileName);
          }
        });
      }
    } catch (err) {
      setError(err?.message || 'Failed to parse 3D print file.');
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleEstimatorUpdate = (changes) => {
    if (!importSummary?.meshStats) return;

    const nextEst = {
      material: changes.material ?? estOptions.material,
      density: changes.material ? null : estOptions.density,
      supports: changes.supports ?? estOptions.supports,
      speedProfile: changes.speedProfile ?? estOptions.speedProfile,
      smoothTimelapse: changes.smoothTimelapse ?? estOptions.smoothTimelapse,
    };
    setEstOptions(nextEst);

    const nextInfill = changes.infill ?? job.infill ?? '15%';
    const nextWalls = changes.walls ?? job.walls ?? '3';
    const nextLayer = changes.layerHeight ?? job.layerHeight ?? '0.2mm';
    const nextQty = Math.max(1, parseInt(job.qty, 10) || 1);

    const materialOverrideFilamentId = changes.material
      ? matchFilamentToLibrary(library.filaments, { type: changes.material }).filamentId
      : null;

    const summaryPlates = importSummary.plates || [];
    const hasPerPlateMeshes = summaryPlates.length > 0 && summaryPlates.some(p => p.meshStats);

    let updatedJobPlates;
    let updatedSummaryPlates;

    if (hasPerPlateMeshes) {
      updatedSummaryPlates = summaryPlates.map((plate) => {
        const est = estimateFromMesh(plate.meshStats || importSummary.meshStats, {
          ...nextEst,
          infill: nextInfill,
          walls: nextWalls,
          layerHeight: nextLayer,
          qty: nextQty,
        });
        const ratios = plate.extruderRatios?.length > 0
          ? plate.extruderRatios
          : [{ slot: 1, ratio: 1 }];
        const nextFilaments = (plate.filaments && plate.filaments.length > 0)
          ? plate.filaments.map((f, fIdx) => ({
              ...f,
              type: changes.material || f.type,
              grams: Math.round(Math.max(0.1, est.grams * (ratios[fIdx]?.ratio ?? (1 / plate.filaments.length))) * 10) / 10,
            }))
          : [{ slot: 1, grams: est.grams, type: nextEst.material, color: '', settingsName: '' }];
        const plateGrams = Math.round(nextFilaments.reduce((s, f) => s + f.grams, 0) * 10) / 10;
        return {
          ...plate,
          hours: est.hours,
          seconds: Math.round(est.hours * 3600),
          totalGrams: plateGrams,
          filaments: nextFilaments,
        };
      });

      updatedJobPlates = updatedSummaryPlates.map((plate, pIdx) => {
        const existingJobPlate = job.plates?.[pIdx];
        const mats = plate.filaments.map((f, fIdx) => {
          const existingFilamentId = existingJobPlate?.materials?.[fIdx]?.filamentId;
          const filamentId = materialOverrideFilamentId
            || existingFilamentId
            || matchFilamentToLibrary(library.filaments, f).filamentId
            || defaultFilamentId;
          return { filamentId, grams: f.grams };
        });
        return {
          name: existingJobPlate?.name || plate.name || `Plate ${pIdx + 1}`,
          hours: plate.hours,
          materials: mats,
        };
      });
    } else {
      const est = estimateFromMesh(importSummary.meshStats, {
        ...nextEst,
        infill: nextInfill,
        walls: nextWalls,
        layerHeight: nextLayer,
        qty: nextQty,
      });
      const currentFilamentId = job.plates?.[0]?.materials?.[0]?.filamentId || defaultFilamentId;
      const nextFilamentId = materialOverrideFilamentId || currentFilamentId;

      updatedJobPlates = [
        {
          name: job.plates?.[0]?.name || 'Plate 1',
          hours: est.hours,
          materials: [{ filamentId: nextFilamentId, grams: est.grams }],
        },
      ];
      updatedSummaryPlates = summaryPlates.map((p, idx) =>
        idx === 0 ? { ...p, hours: est.hours, totalGrams: est.grams } : p
      );
    }

    const totalHours = Math.round(
      updatedJobPlates.reduce((sum, p) => sum + (parseFloat(p.hours) || 0), 0) * 100
    ) / 100;
    const totalGrams = Math.round(
      updatedJobPlates.flatMap(p => p.materials).reduce((sum, m) => sum + (parseFloat(m.grams) || 0), 0) * 10
    ) / 10;

    setJob({
      ...job,
      infill: nextInfill,
      walls: nextWalls,
      layerHeight: nextLayer,
      hours: totalHours,
      plates: updatedJobPlates,
      materials: updatedJobPlates.flatMap(p => p.materials),
    });

    const nextDetectedSpools = (importSummary.detectedSpools || []).map((s) => {
      const updatedSum = (s.targets || []).reduce((sum, { plateIdx, matIdx }) => {
        const g = parseFloat(updatedJobPlates[plateIdx]?.materials?.[matIdx]?.grams) || 0;
        return sum + g;
      }, 0);
      return updatedSum > 0
        ? { ...s, totalGrams: Math.round(updatedSum * 10) / 10 }
        : s;
    });

    setImportSummary({
      ...importSummary,
      totalHours,
      totalGrams,
      plates: updatedSummaryPlates,
      detectedSpools: nextDetectedSpools,
    });
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  };

  const triggerPicker = () => fileInputRef.current?.click();

  return (
    <div className="space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept=".3mf,.stl,.gcode,.gco"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />

      {!importSummary ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={triggerPicker}
          className={`group cursor-pointer rounded-2xl border-2 border-dashed px-5 py-4 transition-all flex flex-wrap items-center justify-between gap-4 ${
            isDragging
              ? 'border-blue-500 bg-blue-50/90 scale-[1.005]'
              : 'border-slate-200 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40'
          }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              isDragging ? 'bg-blue-600 text-white' : 'bg-white text-blue-600 shadow-sm border border-slate-100 group-hover:bg-blue-600 group-hover:text-white'
            }`}>
              {isParsing ? <RefreshCw size={18} className="animate-spin" /> : <Upload size={18} />}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black text-slate-800 tracking-tight">
                {isParsing ? 'Reading 3D file...' : 'Import Bambu .3mf, .stl, or .gcode'}
              </div>
              <div className="text-xs text-slate-500 font-medium">
                Drop a sliced <span className="font-bold text-slate-600">.gcode.3mf</span> or <span className="font-bold text-slate-600">.gcode</span> for exact plates, time &amp; AMS grams, or a project <span className="font-bold text-slate-600">.3mf</span> / <span className="font-bold text-slate-600">.stl</span> for a mesh estimate
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              triggerPicker();
            }}
            className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider shadow-sm hover:border-blue-400 hover:text-blue-600 transition-all shrink-0"
          >
            Browse File
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-all ${
            isDragging
              ? 'border-blue-500 bg-blue-50'
              : importSummary.accuracy === 'exact'
                ? 'border-emerald-200 bg-emerald-50/40'
                : 'border-amber-200 bg-amber-50/40'
          }`}
        >
          {/* Top Bar */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                importSummary.accuracy === 'exact'
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
              }`}>
                <FileBox size={18} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-black text-slate-800 truncate max-w-[260px] sm:max-w-[380px]">
                    {importSummary.fileName}
                  </span>
                  {importSummary.accuracy === 'exact' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-700">
                      <CheckCircle2 size={11} /> Exact Slicer Data
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-100 text-amber-700">
                      <Sparkles size={11} /> Mesh Volume Estimate
                    </span>
                  )}
                </div>

                {/* Key Metrics Row */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs font-semibold text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Layers size={12} className="text-slate-400" />
                    {importSummary.plates.length} {importSummary.plates.length === 1 ? 'plate' : 'plates'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock size={12} className="text-slate-400" />
                    {formatDuration(importSummary.totalHours)} ({importSummary.totalHours}h)
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Scale size={12} className="text-slate-400" />
                    {importSummary.totalGrams}g
                  </span>
                  {importSummary.printerModel && (
                    <span className="inline-flex items-center gap-1">
                      <Printer size={12} className="text-slate-400" />
                      {importSummary.matchedPrinterName
                        ? `${importSummary.matchedPrinterName} (matched)`
                        : importSummary.printerModel}
                    </span>
                  )}
                  {importSummary.meshStats && (
                    <span className="text-slate-500">
                      {importSummary.meshStats.dimensionsMm.x} × {importSummary.meshStats.dimensionsMm.y} × {importSummary.meshStats.dimensionsMm.z} mm • {importSummary.meshStats.volumeCm3} cm³
                      {importSummary.meshStats.objectCount > 1 ? ` • ${importSummary.meshStats.objectCount} parts` : ''}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {isLocalBridgeConfigured() && lastRawFile && (
                savedLibraryName ? (
                  <button
                    type="button"
                    onClick={() => openFileInSlicer(savedLibraryName)}
                    title={`Open ${savedLibraryName} in your local slicer`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-[11px] font-bold transition-all"
                  >
                    <ExternalLink size={12} /> Open in Slicer
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={librarySaving}
                    onClick={async () => {
                      setLibrarySaving(true);
                      const saved = await saveFileToLocalBridge(lastRawFile);
                      setLibrarySaving(false);
                      if (saved.ok && saved.data?.fileName) {
                        setSavedLibraryName(saved.data.fileName);
                      }
                    }}
                    title="Save a copy to your Local Print Library folder"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-300 text-[11px] font-bold transition-all disabled:opacity-50"
                  >
                    <HardDrive size={12} /> {librarySaving ? 'Saving...' : 'Save to Library'}
                  </button>
                )
              )}
              <button
                type="button"
                onClick={triggerPicker}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-blue-600 hover:border-blue-300 text-[11px] font-bold transition-all"
              >
                Import Another
              </button>
              <button
                type="button"
                onClick={() => setImportSummary(null)}
                title="Dismiss import summary"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white/70 transition-all"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Bambu Plate Thumbnails (when present) */}
          {importSummary.plates.some(p => p.thumbnailUrl) && (
            <div className="flex gap-3 overflow-x-auto pb-1">
              {importSummary.plates.map((plate) => (
                <div
                  key={plate.index}
                  className="flex items-center gap-2.5 bg-white/90 border border-slate-200/80 rounded-xl p-2 pr-3 shrink-0 shadow-xs"
                >
                  {plate.thumbnailUrl && (
                    <img
                      src={plate.thumbnailUrl}
                      alt={plate.name}
                      className="w-11 h-11 rounded-lg object-contain bg-slate-100 border border-slate-100"
                    />
                  )}
                  <div className="text-[11px] leading-tight">
                    <div className="font-black text-slate-700">{plate.name}</div>
                    <div className="text-slate-500 font-semibold mt-0.5">
                      {formatDuration(plate.hours)} • {plate.totalGrams}g
                    </div>
                    {(plate.objects?.length > 0 || plate.meshStats?.objectCount > 1) && (
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {plate.objects?.length > 0
                          ? `${plate.objects.length} ${plate.objects.length === 1 ? 'object' : 'objects'}`
                          : `${plate.meshStats.objectCount} parts`}
                        {plate.supportUsed ? ' • Supports' : ''}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Detected Spools & Hybrid Quick-Add Missing Spools (works for sliced & project .3mf) */}
          {(() => {
            const spools = importSummary.detectedSpools || [];
            const showSpools = spools.length > 0 && (importSummary.accuracy === 'exact' || spools.some(s => s.color));
            if (!showSpools) return null;

            const missingSpools = spools.filter(s => (s.confidence === 'low' || s.confidence === 'none') && !s.addedToLibrary);
            const presetResults = presetPickerRowIdx !== null ? searchFilamentPresets(presetQuery, 30) : [];

            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Spools:
                  </span>

                  {spools.map((s) => {
                    const isUnmatched = (s.confidence === 'low' || s.confidence === 'none') && !s.addedToLibrary;
                    const platePrefix = importSummary.plates.length > 1 && s.plateIndices.length < importSummary.plates.length
                      ? `P${s.plateIndices.join(',')} `
                      : '';
                    return (
                      <span
                        key={s.key}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-all ${
                          isUnmatched
                            ? 'bg-amber-50 border-amber-300 text-amber-900'
                            : s.addedToLibrary
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : 'bg-white border-slate-200/80 text-slate-700'
                        }`}
                      >
                        {s.color && (
                          <span
                            className="w-3 h-3 rounded-full border border-slate-300 shrink-0 shadow-xs"
                            style={{ backgroundColor: s.color }}
                          />
                        )}
                        <span className={isUnmatched ? 'text-amber-700' : 'text-slate-400'}>
                          {platePrefix}{s.type} {s.totalGrams}g
                        </span>
                        {isUnmatched ? (
                          <>
                            <span className="text-amber-700 text-[10px] font-bold">
                              • Not in inventory{s.matchedName ? ` (using ${s.matchedName})` : ''}
                            </span>
                            {saveToDisk && (
                              <button
                                type="button"
                                onClick={() => openSingleQuickAdd(s)}
                                className="ml-1 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-600 text-white hover:bg-amber-700 text-[10px] font-black uppercase tracking-wider transition-colors"
                              >
                                <Plus size={10} /> Add Spool
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <span className="text-slate-300">→</span>
                            <span className="font-bold text-slate-800">{s.matchedName}</span>
                            {s.addedToLibrary && <Check size={12} className="text-emerald-600 shrink-0" />}
                            {saveToDisk && !s.addedToLibrary && (
                              <button
                                type="button"
                                onClick={() => openSingleQuickAdd(s)}
                                title="Not the right spool? Add this color as a new spool in your inventory"
                                className="ml-0.5 p-0.5 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                              >
                                <Plus size={12} />
                              </button>
                            )}
                          </>
                        )}
                      </span>
                    );
                  })}

                  {saveToDisk && missingSpools.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => openBatchQuickAdd(missingSpools)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white hover:bg-blue-600 text-[10px] font-black uppercase tracking-wider transition-colors shadow-xs"
                    >
                      <Plus size={11} /> Add All Missing ({missingSpools.length})
                    </button>
                  )}
                </div>

                {/* Inline / Batch Quick-Add Spool Form */}
                {quickAdd && (
                  <form
                    onSubmit={handleSaveQuickAdd}
                    className="bg-white rounded-xl border border-blue-200 p-3.5 space-y-3 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-[0.15em] text-blue-600">
                          {quickAdd.mode === 'batch'
                            ? `Add ${quickAdd.rows.length} Missing Spools to Inventory`
                            : 'Add Spool to Filaments Inventory'}
                        </span>
                        <span className="text-[10px] text-slate-400 font-semibold">
                          Brand is optional — saves to Filaments &amp; assigns to this job
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setQuickAdd(null); setPresetPickerRowIdx(null); }}
                        className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <datalist id="import-brand-suggestions">
                      {brandSuggestions.map(b => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>

                    <div className="space-y-2.5">
                      {quickAdd.rows.map((row, rIdx) => (
                        <div key={row.spoolKey} className="space-y-2">
                          <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end bg-slate-50/70 p-2.5 rounded-xl border border-slate-100">
                            <div className="col-span-1 sm:col-span-1 flex flex-col items-center">
                              <label className="!text-[9px] !mb-1 block">Color</label>
                              <input
                                type="color"
                                value={row.color}
                                onChange={(e) => updateQuickAddRow(rIdx, 'color', e.target.value)}
                                className="w-9 h-9 !p-0.5 rounded-lg border border-slate-200 bg-white cursor-pointer"
                              />
                            </div>

                            <div className="col-span-1 sm:col-span-3">
                              <label className="!text-[9px] !mb-1 block">Brand (Optional)</label>
                              <input
                                type="text"
                                list="import-brand-suggestions"
                                placeholder="e.g. Bambu Lab"
                                value={row.brand}
                                onChange={(e) => updateQuickAddRow(rIdx, 'brand', e.target.value)}
                                className="w-full !h-9 !text-xs !py-1 !px-2.5 bg-white border border-slate-200 rounded-lg"
                              />
                            </div>

                            <div className="col-span-1 sm:col-span-2">
                              <label className="!text-[9px] !mb-1 block">Material *</label>
                              <input
                                type="text"
                                required
                                placeholder="PLA, PETG..."
                                value={row.name}
                                onChange={(e) => updateQuickAddRow(rIdx, 'name', e.target.value)}
                                className="w-full !h-9 !text-xs !py-1 !px-2.5 bg-white border border-slate-200 rounded-lg"
                              />
                            </div>

                            <div className="col-span-1 sm:col-span-2">
                              <label className="!text-[9px] !mb-1 block">Color Name</label>
                              <input
                                type="text"
                                placeholder="e.g. Ivory White"
                                value={row.colorName}
                                onChange={(e) => updateQuickAddRow(rIdx, 'colorName', e.target.value)}
                                className="w-full !h-9 !text-xs !py-1 !px-2.5 bg-white border border-slate-200 rounded-lg"
                              />
                            </div>

                            <div className="col-span-1 sm:col-span-2">
                              <label className="!text-[9px] !mb-1 block">Price ($)</label>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                required
                                value={row.price}
                                onChange={(e) => updateQuickAddRow(rIdx, 'price', e.target.value)}
                                className="w-full !h-9 !text-xs !py-1 !px-2.5 bg-white border border-slate-200 rounded-lg"
                              />
                            </div>

                            <div className="col-span-1 sm:col-span-1">
                              <label className="!text-[9px] !mb-1 block">Grams</label>
                              <input
                                type="number"
                                min="1"
                                value={row.grams}
                                onChange={(e) => updateQuickAddRow(rIdx, 'grams', e.target.value)}
                                className="w-full !h-9 !text-xs !py-1 !px-2 bg-white border border-slate-200 rounded-lg"
                              />
                            </div>

                            <div className="col-span-2 sm:col-span-1 flex items-center justify-end gap-1 pb-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setPresetPickerRowIdx(presetPickerRowIdx === rIdx ? null : rIdx);
                                  setPresetQuery(row.brand || row.colorName || '');
                                }}
                                title="Pick from brand/color presets"
                                className={`p-2 rounded-lg border transition-colors ${
                                  presetPickerRowIdx === rIdx
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-white text-slate-500 border-slate-200 hover:border-blue-400 hover:text-blue-600'
                                }`}
                              >
                                <Palette size={13} />
                              </button>
                              {quickAdd.rows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeQuickAddRow(rIdx)}
                                  title="Skip this spool"
                                  className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors"
                                >
                                  <X size={13} />
                                </button>
                              )}
                            </div>
                          </div>

                          {presetPickerRowIdx === rIdx && (
                            <div className="bg-blue-50/40 rounded-xl border border-blue-100 p-2.5 space-y-2">
                              <div className="flex items-center gap-2 px-2.5 py-1.5 bg-white rounded-lg border border-slate-200">
                                <Search size={12} className="text-slate-400 shrink-0" />
                                <input
                                  type="text"
                                  value={presetQuery}
                                  onChange={(e) => setPresetQuery(e.target.value)}
                                  placeholder="Filter brand, material, or color preset..."
                                  className="w-full !h-auto !p-0 !border-0 !bg-transparent !shadow-none text-xs font-semibold outline-none"
                                  autoFocus
                                />
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5 max-h-40 overflow-y-auto">
                                {presetResults.map((preset, pIdx) => (
                                  <button
                                    key={`${preset.brand}-${preset.material}-${preset.colorName}-${pIdx}`}
                                    type="button"
                                    onClick={() => applyPresetToQuickAddRow(rIdx, preset)}
                                    className="flex items-center gap-1.5 p-1.5 rounded-lg bg-white border border-slate-100 hover:border-blue-400 text-left transition-all"
                                  >
                                    <span
                                      className="w-4 h-4 rounded border border-slate-300 shrink-0"
                                      style={{ backgroundColor: preset.color }}
                                    />
                                    <div className="min-w-0 leading-tight">
                                      <div className="text-[10px] font-bold text-slate-800 truncate">{preset.colorName}</div>
                                      <div className="text-[9px] text-slate-400 truncate">{preset.brand} {preset.material}</div>
                                    </div>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => { setQuickAdd(null); setPresetPickerRowIdx(null); }}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-500 hover:bg-slate-100 transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 text-xs font-black uppercase tracking-wider shadow-xs transition-colors"
                      >
                        <Check size={13} />
                        {quickAdd.rows.length > 1
                          ? `Save All & Assign (${quickAdd.rows.length})`
                          : 'Save & Assign'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })()}

          {/* Live Mesh Estimate Controls (for .stl & unsliced .3mf) */}
          {importSummary.accuracy === 'estimated' && importSummary.meshStats && (
            <div className="bg-white/90 rounded-xl border border-amber-200/80 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-[0.15em] text-amber-700">
                  Adjust Mesh Estimate Assumptions
                </span>
                <button
                  type="button"
                  onClick={() => handleEstimatorUpdate({})}
                  className="text-[11px] font-bold text-blue-600 hover:underline inline-flex items-center gap-1"
                >
                  <RefreshCw size={11} /> Recalc with Qty ({job.qty || 1})
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div>
                  <label className="!text-[9px] !mb-1 block">Material</label>
                  <select
                    value={estOptions.material}
                    onChange={(e) => handleEstimatorUpdate({ material: e.target.value })}
                    className="w-full !h-9 !text-xs !py-1 !px-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    {Object.keys(MATERIAL_DENSITIES).map(mat => (
                      <option key={mat} value={mat}>{mat}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="!text-[9px] !mb-1 block">Infill</label>
                  <select
                    value={job.infill || '15%'}
                    onChange={(e) => handleEstimatorUpdate({ infill: e.target.value })}
                    className="w-full !h-9 !text-xs !py-1 !px-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option>10%</option><option>15%</option><option>20%</option><option>40%</option><option>100%</option>
                  </select>
                </div>

                <div>
                  <label className="!text-[9px] !mb-1 block">Walls</label>
                  <select
                    value={job.walls || '3'}
                    onChange={(e) => handleEstimatorUpdate({ walls: e.target.value })}
                    className="w-full !h-9 !text-xs !py-1 !px-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option>2</option><option>3</option><option>4</option><option>6</option>
                  </select>
                </div>

                <div>
                  <label className="!text-[9px] !mb-1 block">Layer</label>
                  <select
                    value={job.layerHeight || '0.2mm'}
                    onChange={(e) => handleEstimatorUpdate({ layerHeight: e.target.value })}
                    className="w-full !h-9 !text-xs !py-1 !px-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option>0.12mm</option><option>0.16mm</option><option>0.2mm</option><option>0.28mm</option>
                  </select>
                </div>

                <div>
                  <label className="!text-[9px] !mb-1 block">Supports</label>
                  <select
                    value={estOptions.supports}
                    onChange={(e) => handleEstimatorUpdate({ supports: e.target.value })}
                    className="w-full !h-9 !text-xs !py-1 !px-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="none">None (0%)</option>
                    <option value="light">Light (+10%)</option>
                    <option value="heavy">Heavy (+25%)</option>
                  </select>
                </div>

                <div>
                  <label className="!text-[9px] !mb-1 block">Speed</label>
                  <select
                    value={estOptions.speedProfile}
                    onChange={(e) => handleEstimatorUpdate({ speedProfile: e.target.value })}
                    className="w-full !h-9 !text-xs !py-1 !px-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="bambu">Bambu Fast</option>
                    <option value="standard">Standard</option>
                  </select>
                </div>
              </div>

              {importSummary.sourceType === '3mf-unsliced' && (
                <p className="text-[11px] text-amber-700 font-medium leading-relaxed">
                  {importSummary.isBambuProject ? (
                    <>
                      <span className="font-bold">Project file (no embedded slice data):</span> Bambu Studio&apos;s <span className="font-bold">Save Project (.3mf)</span> doesn&apos;t include slicing results, even after slicing. For exact print time, plates &amp; AMS filament grams, click <span className="font-bold">Slice All</span> (dropdown next to Slice Plate), then <span className="font-bold">File → Export → Export All Sliced File</span> (or <span className="font-bold">Export Plate Sliced File</span> for one plate) to save a <span className="font-bold">.gcode.3mf</span>.
                    </>
                  ) : (
                    <>
                      <span className="font-bold">Mesh-only .3mf:</span> No embedded slicer time or weight data was found in this file, so time &amp; grams are estimated from the 3D mesh. Export a sliced <span className="font-bold">.gcode.3mf</span> or <span className="font-bold">.gcode</span> from your slicer for exact numbers.
                    </>
                  )}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold">
          <div className="flex items-center gap-2">
            <AlertTriangle size={15} className="shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError(null)}
            className="p-1 rounded-lg hover:bg-red-100 transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
};

export default FileImportCard;
