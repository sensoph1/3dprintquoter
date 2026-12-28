import React, { useState, useRef } from 'react';
import {
  Upload, FileBox, CheckCircle2, AlertTriangle, X,
  Layers, Clock, Scale, Printer, Sparkles, RefreshCw
} from 'lucide-react';
import {
  parsePrintFile,
  estimateFromMesh,
  matchFilamentToLibrary,
  matchPrinterToLibrary,
  MATERIAL_DENSITIES,
} from '../utils/printFileParser';

const formatDuration = (hours) => {
  const totalMins = Math.round((Number(hours) || 0) * 60);
  if (totalMins <= 0) return '0m';
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
};

const FileImportCard = ({ job, setJob, library }) => {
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
  const fileInputRef = useRef(null);

  const defaultFilamentId = library.filaments?.[0]?.id || 1;

  const applyParsedToJob = (parsed, nextEstOptions) => {
    const matchedPrinter = matchPrinterToLibrary(library.printers, parsed.printerModel);

    // Map each plate's detected filaments to the user's library spools
    const filamentMappings = [];
    const mappedPlates = parsed.plates.map((plate, idx) => {
      const mats = (plate.filaments && plate.filaments.length > 0)
        ? plate.filaments.map((f) => {
            const match = matchFilamentToLibrary(library.filaments, f);
            filamentMappings.push({
              plateIndex: plate.index || idx + 1,
              slot: f.slot,
              type: f.type,
              color: f.color,
              grams: f.grams,
              matchedName: match.matchedName,
              confidence: match.confidence,
            });
            return {
              filamentId: match.filamentId,
              grams: f.grams,
            };
          })
        : [{ filamentId: defaultFilamentId, grams: plate.totalGrams || 0 }];

      return {
        name: plate.name || `Plate ${idx + 1}`,
        hours: plate.hours || 0,
        materials: mats,
      };
    });

    const flatMaterials = mappedPlates.flatMap(p => p.materials);
    const totalHours = Math.round(
      mappedPlates.reduce((sum, p) => sum + (parseFloat(p.hours) || 0), 0) * 100
    ) / 100;

    setJob({
      ...job,
      name: parsed.projectName || job.name,
      qty: parsed.qty || 1,
      hours: totalHours,
      plates: mappedPlates,
      materials: flatMaterials,
      ...(matchedPrinter ? { selectedPrinterId: matchedPrinter.id } : {}),
      ...(parsed.specs?.infill ? { infill: parsed.specs.infill } : {}),
      ...(parsed.specs?.walls ? { walls: parsed.specs.walls } : {}),
      ...(parsed.specs?.layerHeight ? { layerHeight: parsed.specs.layerHeight } : {}),
    });

    setImportSummary({
      ...parsed,
      matchedPrinterName: matchedPrinter?.name || null,
      filamentMappings,
      estOptions: nextEstOptions,
    });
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

    setImportSummary({
      ...importSummary,
      totalHours,
      totalGrams,
      plates: updatedSummaryPlates,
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

            <div className="flex items-center gap-1.5 shrink-0">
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

          {/* AMS Filament Mapping Chips (for exact slicer files) */}
          {importSummary.accuracy === 'exact' && importSummary.filamentMappings?.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Matched Spools:
              </span>
              {importSummary.filamentMappings.map((m, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200/80 text-[11px] font-semibold text-slate-700"
                >
                  {m.color && (
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                      style={{ backgroundColor: m.color }}
                    />
                  )}
                  <span className="text-slate-400">
                    {importSummary.plates.length > 1 ? `P${m.plateIndex} ` : ''}
                    {m.type} {m.grams}g →
                  </span>
                  <span className="font-bold text-slate-800">{m.matchedName}</span>
                </span>
              ))}
            </div>
          )}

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
