/**
 * Client-side parser for 3D print files:
 * - Bambu Studio / OrcaSlicer / PrusaSlicer sliced .3mf & .gcode.3mf (exact multi-plate time & AMS grams)
 * - Unsliced .3mf (exact 3D mesh volume, surface area, dimensions, instance count -> print estimate)
 * - Binary & ASCII .stl (exact 3D mesh volume, surface area, dimensions -> print estimate)
 * - Standalone .gcode (exact slicer header/footer time & filament grams)
 */

import { openZip } from './zipReader.js';
import { formatFilamentLabel } from './filamentPresets.js';

export const BAMBU_MODEL_MAP = {
  'BL-P001': 'Bambu Lab X1 Carbon',
  'BL-P002': 'Bambu Lab X1',
  'C11': 'Bambu Lab P1P',
  'C12': 'Bambu Lab P1S',
  'C13': 'Bambu Lab X1E',
  'N1': 'Bambu Lab A1 mini',
  'N2S': 'Bambu Lab A1',
  'O1D': 'Bambu Lab H2D',
  'O1S': 'Bambu Lab H2S',
  'P2S': 'Bambu Lab P2S',
};

export const MATERIAL_DENSITIES = {
  PLA: 1.24,
  PETG: 1.27,
  ABS: 1.04,
  ASA: 1.07,
  TPU: 1.21,
  PA: 1.14,
  PC: 1.20,
};

const SUPPORT_FACTORS = {
  none: 0,
  light: 0.1,
  heavy: 0.25,
};

const COLOR_NAME_MAP = [
  { name: 'black', rgb: [20, 20, 25] },
  { name: 'white', rgb: [245, 245, 245] },
  { name: 'gray', rgb: [128, 128, 128] },
  { name: 'grey', rgb: [128, 128, 128] },
  { name: 'silver', rgb: [192, 192, 192] },
  { name: 'red', rgb: [220, 38, 38] },
  { name: 'orange', rgb: [249, 115, 22] },
  { name: 'yellow', rgb: [234, 179, 8] },
  { name: 'gold', rgb: [212, 175, 55] },
  { name: 'green', rgb: [34, 197, 94] },
  { name: 'teal', rgb: [20, 184, 166] },
  { name: 'cyan', rgb: [6, 182, 212] },
  { name: 'blue', rgb: [37, 99, 235] },
  { name: 'navy', rgb: [30, 58, 138] },
  { name: 'purple', rgb: [147, 51, 234] },
  { name: 'pink', rgb: [236, 72, 153] },
  { name: 'brown', rgb: [120, 72, 36] },
  { name: 'beige', rgb: [214, 196, 168] },
];

const UNIT_TO_MM = {
  micron: 0.001,
  millimeter: 1,
  centimeter: 10,
  inch: 25.4,
  foot: 304.8,
  meter: 1000,
};

const roundTo = (num, decimals = 2) => {
  const factor = 10 ** decimals;
  return Math.round((Number(num) || 0) * factor) / factor;
};

/**
 * Clean a file name into a human-friendly project title.
 */
export const cleanProjectName = (filename = '') => {
  const base = String(filename)
    .replace(/\.gcode\.3mf$/i, '')
    .replace(/\.(3mf|stl|gcode|bgcode)$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return base || 'Imported Print Job';
};

/**
 * Parse XML attribute pairs from a tag attribute string.
 */
const parseXmlAttrs = (attrString = '') => {
  const attrs = {};
  const regex = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match;
  while ((match = regex.exec(attrString)) !== null) {
    attrs[match[1]] = match[2] !== undefined ? match[2] : match[3];
  }
  return attrs;
};

/**
 * Parse duration strings like "1d 2h 34m 15s", "45m 10s", "2h 5m" into seconds.
 */
export const parseDurationToSeconds = (str) => {
  if (!str) return 0;
  const text = String(str).trim();
  if (/^\d+(\.\d+)?$/.test(text)) {
    return parseFloat(text);
  }
  let total = 0;
  const days = text.match(/(\d+(?:\.\d+)?)\s*d/i);
  const hours = text.match(/(\d+(?:\.\d+)?)\s*h/i);
  const mins = text.match(/(\d+(?:\.\d+)?)\s*m(?!s)/i);
  const secs = text.match(/(\d+(?:\.\d+)?)\s*s/i);
  if (days) total += parseFloat(days[1]) * 86400;
  if (hours) total += parseFloat(hours[1]) * 3600;
  if (mins) total += parseFloat(mins[1]) * 60;
  if (secs) total += parseFloat(secs[1]);
  return total;
};

/**
 * Normalize parsed slicer specs to CalculatorTab's select options.
 */
export const mapSpecsToCalculatorOptions = ({ infill, walls, layerHeight } = {}) => {
  const result = {};

  if (infill !== undefined && infill !== null && infill !== '') {
    const num = parseFloat(String(infill).replace('%', ''));
    if (!Number.isNaN(num)) {
      const options = [10, 15, 20, 40, 100];
      const closest = options.reduce((prev, curr) =>
        Math.abs(curr - num) < Math.abs(prev - num) ? curr : prev
      );
      result.infill = `${closest}%`;
    }
  }

  if (walls !== undefined && walls !== null && walls !== '') {
    const num = parseInt(String(walls), 10);
    if (!Number.isNaN(num) && num > 0) {
      const options = [2, 3, 4, 6];
      const closest = options.reduce((prev, curr) =>
        Math.abs(curr - num) < Math.abs(prev - num) ? curr : prev
      );
      result.walls = String(closest);
    }
  }

  if (layerHeight !== undefined && layerHeight !== null && layerHeight !== '') {
    const num = parseFloat(String(layerHeight).replace('mm', ''));
    if (!Number.isNaN(num) && num > 0) {
      const options = [0.12, 0.16, 0.2, 0.28];
      const closest = options.reduce((prev, curr) =>
        Math.abs(curr - num) < Math.abs(prev - num) ? curr : prev
      );
      result.layerHeight = `${closest}mm`;
    }
  }

  return result;
};

const hexToRgb = (hex) => {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length >= 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return [r, g, b];
    }
  }
  return null;
};

const colorDistance = (rgb1, rgb2) => {
  if (!rgb1 || !rgb2) return Infinity;
  const dr = rgb1[0] - rgb2[0];
  const dg = rgb1[1] - rgb2[1];
  const db = rgb1[2] - rgb2[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
};

const rgbToHslChroma = ([r, g, b]) => {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const chroma = max - min;
  if (chroma === 0) return [0, 0, l, 0];
  const s = l > 0.5 ? chroma / (2 - max - min) : chroma / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / chroma + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / chroma + 2) * 60;
  else h = ((rn - gn) / chroma + 4) * 60;
  return [h, s, l, chroma];
};

const isPerceptualColorMatch = (rgb1, rgb2) => {
  if (!rgb1 || !rgb2) return false;
  const dist = colorDistance(rgb1, rgb2);
  const [h1, , l1, c1] = rgbToHslChroma(rgb1);
  const [h2, , l2, c2] = rgbToHslChroma(rgb2);

  // Neutral (black/gray/white) vs chromatic (colored) shouldn't cross-match (e.g. White vs Beige)
  const neutral1 = c1 < 0.14 || l1 < 0.10 || l1 > 0.93;
  const neutral2 = c2 < 0.14 || l2 < 0.10 || l2 > 0.93;
  if (neutral1 !== neutral2) return false;

  const lDiff = Math.abs(l1 - l2);
  if (neutral1 && neutral2) {
    return dist < 82 && lDiff <= 0.22;
  }

  const rawHDiff = Math.abs(h1 - h2);
  const hDiff = Math.min(rawHDiff, 360 - rawHDiff);
  // Require tight hue (<= 15deg) so Red never matches Copper/Orange and Blue never matches Teal
  return dist < 70 && hDiff <= 15 && lDiff <= 0.25;
};

const guessColorNameFromRgb = (rgb) => {
  if (!rgb) return '';
  let best = '';
  let bestDist = Infinity;
  for (const entry of COLOR_NAME_MAP) {
    const d = colorDistance(rgb, entry.rgb);
    if (d < bestDist) {
      bestDist = d;
      best = entry.name;
    }
  }
  return bestDist < 120 ? best : '';
};

/**
 * Score and match a detected slicer filament against the user's library.filaments.
 */
export const matchFilamentToLibrary = (filaments = [], detected = {}) => {
  if (!Array.isArray(filaments) || filaments.length === 0) {
    return { filamentId: 1, matchedName: null, confidence: 'none' };
  }

  const targetType = String(detected.type || '').toUpperCase().trim();
  const targetSettings = String(detected.settingsName || '').toLowerCase();
  const targetVendor = String(detected.vendor || '').toLowerCase();
  const targetRgb = hexToRgb(detected.color);
  const guessedColorName = guessColorNameFromRgb(targetRgb);

  const subTypes = ['matte', 'silk', 'marble', 'wood', 'sparkle', 'galaxy', 'cf', 'gf', 'glow', 'basic', 'hf', 'rapid', 'tough', 'translucent'];
  const detectedSubTypes = subTypes.filter(st => targetSettings.includes(st));

  let bestFilament = filaments[0];
  let bestScore = -1;
  let bestColorMatched = false;

  for (const f of filaments) {
    let score = 0;
    const fBrand = String(f.brand || '').toLowerCase();
    const fName = String(f.name || '').toLowerCase();
    const fColorName = String(f.colorName || '').toLowerCase();
    const fBrandAndName = `${fBrand} ${fName}`.trim();
    const fCombined = `${fBrandAndName} ${fColorName}`;

    // Material base type match (PLA, PETG, TPU, ABS, ASA, PA, PC)
    if (targetType) {
      const typeRegex = new RegExp(`\\b${targetType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (typeRegex.test(fBrandAndName)) {
        score += 45;
      } else if (fBrandAndName.includes(targetType.toLowerCase())) {
        score += 35;
      }
    }

    // Sub-type match (Matte, Silk, CF, etc.)
    for (const st of detectedSubTypes) {
      if (fBrandAndName.includes(st)) {
        score += 18;
      }
    }

    // Brand match when slicer profile or vendor specifies a non-generic manufacturer
    if (fBrand && ((targetSettings && targetSettings.includes(fBrand)) || (targetVendor && targetVendor !== 'generic' && targetVendor.includes(fBrand)))) {
      score += 16;
    }

    // Color match via perceptual HSL/chroma + RGB distance (prevents Red->Copper, White->Beige, etc.)
    let colorMatched = false;
    const fRgb = hexToRgb(f.color);
    if (targetRgb && fRgb) {
      const dist = colorDistance(targetRgb, fRgb);
      if (isPerceptualColorMatch(targetRgb, fRgb)) {
        colorMatched = true;
        score += dist < 35 ? 45 : 32;
      } else if (dist < 140) {
        // Small tie-breaker so the temporary fallback is still the nearest spool, without counting as matched
        score += 8;
      } else if (dist < 200) {
        score += 3;
      }
    }

    // Color name match (e.g., if user named a spool "Red" without updating its hex swatch)
    if (guessedColorName) {
      const nameWordRegex = new RegExp(`\\b${guessedColorName}\\b`, 'i');
      if (nameWordRegex.test(fCombined)) {
        score += 24;
        colorMatched = true;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestFilament = f;
      bestColorMatched = colorMatched;
    }
  }

  // If the 3MF specified a color hex, require a reasonable color match for 'high'/'medium' confidence
  // so missing colors (e.g. Orange PLA when you only own Black PLA) are reliably flagged as 'low'.
  let confidence;
  if (targetRgb && !bestColorMatched) {
    confidence = 'low';
  } else {
    confidence = bestScore >= 65 ? 'high' : bestScore >= 30 ? 'medium' : 'low';
  }

  return {
    filamentId: bestFilament.id,
    matchedName: formatFilamentLabel(bestFilament),
    confidence,
  };
};

/**
 * Match a detected printer model string (e.g. "Bambu Lab X1 Carbon", "P1S", "A1 mini") to library.printers.
 */
export const matchPrinterToLibrary = (printers = [], printerHint = '') => {
  if (!Array.isArray(printers) || printers.length === 0 || !printerHint) {
    return null;
  }

  const hintLower = String(printerHint).toLowerCase();
  const modelTokens = [
    { key: 'a1 mini', patterns: ['a1 mini', 'a1mini', 'a1-mini'] },
    { key: 'x1c', patterns: ['x1c', 'x1 carbon', 'x1-carbon'] },
    { key: 'x1e', patterns: ['x1e'] },
    { key: 'x1', patterns: ['x1'] },
    { key: 'p1s', patterns: ['p1s'] },
    { key: 'p1p', patterns: ['p1p'] },
    { key: 'p2s', patterns: ['p2s'] },
    { key: 'a1', patterns: ['a1'] },
    { key: 'h2d', patterns: ['h2d'] },
    { key: 'h2s', patterns: ['h2s'] },
  ];

  // Find which specific Bambu model the hint represents (more specific patterns first)
  const detectedModel = modelTokens.find(m => m.patterns.some(p => hintLower.includes(p)));

  let bestPrinter = null;
  let bestScore = 0;

  for (const p of printers) {
    const pName = String(p.name || '').toLowerCase();
    const pModel = String(p.model || '').toLowerCase();
    const combined = `${pName} ${pModel}`;
    let score = 0;

    if (detectedModel) {
      // Avoid matching "a1" to "a1 mini" incorrectly
      if (detectedModel.key === 'a1' && combined.includes('mini')) {
        score += 5;
      } else if (detectedModel.patterns.some(pat => combined.includes(pat))) {
        score += 100;
      }
    }

    if (hintLower.includes('bambu') && combined.includes('bambu')) {
      score += 15;
    }

    if (score > bestScore) {
      bestScore = score;
      bestPrinter = p;
    }
  }

  return bestScore >= 50 ? bestPrinter : null;
};

/**
 * Estimate print weight (grams) and time (hours) from 3D mesh volume, surface area, and Z height.
 */
export const estimateFromMesh = (meshStats, options = {}) => {
  const volumeCm3 = Math.max(0, Number(meshStats?.volumeCm3) || 0);
  const surfaceAreaCm2 = Math.max(0, Number(meshStats?.surfaceAreaCm2) || 0);
  const zHeightMm = Math.max(0, Number(meshStats?.dimensionsMm?.z) || 0);
  const objectCount = Math.max(1, Number(meshStats?.objectCount ?? meshStats?.instanceCount) || 1);
  const baseQty = Math.max(1, Number(meshStats?.baseQty ?? meshStats?.instanceCount ?? 1) || 1);

  const material = String(options.material || 'PLA').toUpperCase();
  const infillPercent = parseFloat(String(options.infill ?? '15%').replace('%', '')) || 15;
  const walls = Math.max(1, parseInt(String(options.walls ?? '3'), 10) || 3);
  const layerHeightMm = parseFloat(String(options.layerHeight ?? '0.2mm').replace('mm', '')) || 0.2;
  const supports = options.supports || 'none';
  const speedProfile = options.speedProfile || 'bambu';
  const qty = Math.max(1, parseInt(String(options.qty ?? 1), 10) || 1);
  const smoothTimelapse = Boolean(options.smoothTimelapse);

  const parsedDensity = parseFloat(options.density);
  const density = (!Number.isNaN(parsedDensity) && parsedDensity > 0.5 && parsedDensity < 3.5)
    ? parsedDensity
    : (MATERIAL_DENSITIES[material] || MATERIAL_DENSITIES.PLA);
  const infillRatio = Math.min(1, Math.max(0, infillPercent / 100));
  const supportFactor = SUPPORT_FACTORS[supports] ?? 0;

  // Shell volume approximation: Bambu/standard side walls (~0.44mm avg line width) + top/bottom shells
  const sideWallMm = walls * 0.44;
  const topBottomMm = Math.max(0.6, Math.min(1.2, layerHeightMm * 4));
  const avgShellThicknessCm = ((sideWallMm * 0.7) + (topBottomMm * 0.3)) * 0.1;

  // 0.95 factor accounts for corner/edge overlap while keeping thin/perforated walls realistic
  const shellVolCm3 = Math.min(volumeCm3, surfaceAreaCm2 * avgShellThicknessCm * 0.95);
  const interiorVolCm3 = Math.max(0, volumeCm3 - shellVolCm3);
  const infillVolCm3 = interiorVolCm3 * infillRatio;

  // Slight allowance (+3%) for brim/skirt/internal solid bridging, capped at total solid volume
  const modelVolCm3 = Math.min(volumeCm3, (shellVolCm3 + infillVolCm3) * 1.03);
  const supportVolCm3 = modelVolCm3 * supportFactor;
  const printedVolPerBatchCm3 = modelVolCm3 + supportVolCm3;

  // If meshStats came from an unsliced 3MF with build items already summed,
  // `meshStats.baseQty` is the number of finished items represented by the file itself
  // (1 for a multi-part kit/assembly, or N if all items are clones of one object).
  const scaleMultiplier = meshStats?.instancesIncluded
    ? qty / baseQty
    : qty;

  const totalPrintedVolCm3 = printedVolPerBatchCm3 * scaleMultiplier;
  const grams = roundTo(Math.max(0.1, totalPrintedVolCm3 * density), 1);

  // Layer height speed scaling relative to 0.20mm baseline
  const layerFactor =
    layerHeightMm <= 0.13 ? 0.62
      : layerHeightMm <= 0.17 ? 0.82
        : layerHeightMm <= 0.22 ? 1.0
          : 1.28;

  // Real-world average volumetric flow (mm^3/s): shells/perimeters/overhangs print much slower than infill
  const shellFlowMm3PerSec = (speedProfile === 'bambu' ? 6.2 : 2.7) * layerFactor;
  const infillFlowMm3PerSec = (speedProfile === 'bambu' ? 12.5 : 5.2) * layerFactor;

  const rawModelSum = shellVolCm3 + infillVolCm3;
  const shellShare = rawModelSum > 0 ? shellVolCm3 / rawModelSum : 1;
  const scaledShellVol = modelVolCm3 * shellShare * scaleMultiplier;
  const scaledInfillVol = modelVolCm3 * (1 - shellShare) * scaleMultiplier;
  const scaledSupportVol = supportVolCm3 * scaleMultiplier;

  const extrudeSeconds =
    ((scaledShellVol + scaledSupportVol) * 1000) / Math.max(0.5, shellFlowMm3PerSec) +
    (scaledInfillVol * 1000) / Math.max(0.5, infillFlowMm3PerSec);

  // Per-layer Z-lift, cooling, retraction & multi-object travel overhead
  const estLayers = zHeightMm > 0
    ? zHeightMm / Math.max(0.05, layerHeightMm)
    : Math.cbrt(Math.max(1, volumeCm3) * 1000) / Math.max(0.05, layerHeightMm);
  const effectiveObjects = Math.max(1, Math.round(objectCount * scaleMultiplier));
  const baseSecPerLayer = speedProfile === 'bambu' ? 1.0 : 1.8;
  const travelSecPerLayer = (speedProfile === 'bambu' ? 0.38 : 0.65) * Math.sqrt(effectiveObjects - 1);
  const timelapseSecPerLayer = smoothTimelapse ? 1.7 : 0;
  const batchLayerScale = scaleMultiplier > 1 ? Math.max(1, scaleMultiplier * 0.6) : 1;
  const layerSeconds = estLayers * (baseSecPerLayer + travelSecPerLayer + timelapseSecPerLayer) * batchLayerScale;

  // Bed leveling, nozzle cleaning, heating & calibration prepare time (~6m15s on Bambu, ~3m20s standard)
  const warmupSeconds = (speedProfile === 'bambu' ? 380 : 200) * Math.max(1, Math.ceil(scaleMultiplier));
  const totalSeconds = extrudeSeconds + layerSeconds + warmupSeconds;
  const hours = roundTo(Math.max(0.05, totalSeconds / 3600), 2);

  return {
    grams,
    hours,
    printedVolCm3: roundTo(totalPrintedVolCm3, 2),
  };
};

/**
 * Parse standalone G-code text (or embedded Bambu plate_N.gcode) for exact time & filament metadata.
 */
export const parseGcodeText = (text, filename = '') => {
  if (!text) return null;

  // For large G-code files, only scan header + footer where slicer comments live
  const maxChunk = 262144;
  const sample = text.length > maxChunk * 2
    ? `${text.slice(0, maxChunk)}\n${text.slice(-maxChunk)}`
    : text;

  let seconds = 0;
  const timePatterns = [
    /;\s*total estimated time\s*[:=]\s*([^\r\n;]+)/i,
    /;\s*estimated printing time\s*(?:\(normal mode\))?\s*[:=]\s*([^\r\n;]+)/i,
    /;\s*model printing time\s*[:=]\s*([^\r\n;]+)/i,
    /;\s*TIME\s*:\s*(\d+)/i,
  ];
  for (const pat of timePatterns) {
    const m = sample.match(pat);
    if (m) {
      const parsed = parseDurationToSeconds(m[1]);
      if (parsed > 0) {
        seconds = parsed;
        break;
      }
    }
  }

  // Keep original slot indices so 0g slots don't shift AMS colors/types onto the wrong slot
  let slotWeights = [];
  const weightListPatterns = [
    /;\s*filament used \[g\]\s*[:=]\s*([^\r\n]+)/i,
    /;\s*total filament weight \[g\]\s*[:=]\s*([^\r\n]+)/i,
    /;\s*total filament used \[g\]\s*[:=]\s*([^\r\n]+)/i,
  ];
  for (const pat of weightListPatterns) {
    const m = sample.match(pat);
    if (m) {
      const parsed = m[1]
        .split(/[,;\s]+/)
        .map((v, idx) => ({ idx, grams: parseFloat(v) }))
        .filter(item => !Number.isNaN(item.grams) && item.grams > 0);
      if (parsed.length > 0) {
        slotWeights = parsed;
        break;
      }
    }
  }

  // Fallback to filament length if weight wasn't printed
  if (slotWeights.length === 0) {
    const mmMatch = sample.match(/;\s*filament used \[mm\]\s*[:=]\s*([^\r\n]+)/i);
    const mMatch = sample.match(/;\s*filament used \[m\]\s*[:=]\s*([^\r\n]+)/i);
    if (mmMatch) {
      slotWeights = mmMatch[1]
        .split(/[,;\s]+/)
        .map((v, idx) => ({ idx, grams: roundTo(parseFloat(v) * 0.00298, 2) }))
        .filter(item => !Number.isNaN(item.grams) && item.grams > 0);
    } else if (mMatch) {
      slotWeights = mMatch[1]
        .split(/[,;\s]+/)
        .map((v, idx) => ({ idx, grams: roundTo(parseFloat(v) * 2.98, 2) }))
        .filter(item => !Number.isNaN(item.grams) && item.grams > 0);
    }
  }

  const typesMatch = sample.match(/;\s*filament_type\s*[:=]\s*([^\r\n]+)/i);
  const colorsMatch = sample.match(/;\s*filament_colour\s*[:=]\s*([^\r\n]+)/i);
  const settingsMatch = sample.match(/;\s*filament_settings_id\s*[:=]\s*([^\r\n]+)/i);
  const printerMatch = sample.match(/;\s*printer_model\s*[:=]\s*([^\r\n]+)/i);
  const layerMatch = sample.match(/;\s*layer_height\s*[:=]\s*([0-9.]+)/i);
  const infillMatch = sample.match(/;\s*(?:sparse_infill_density|fill_density)\s*[:=]\s*([0-9.]+%?)/i);
  const wallsMatch = sample.match(/;\s*(?:wall_loops|perimeters)\s*[:=]\s*(\d+)/i);

  const types = typesMatch ? typesMatch[1].split(/[;,]/).map(s => s.trim().replace(/^"|"$/g, '')) : [];
  const colors = colorsMatch ? colorsMatch[1].split(/[;,]/).map(s => s.trim().replace(/^"|"$/g, '')) : [];
  const settingsNames = settingsMatch ? settingsMatch[1].split(/[;,]/).map(s => s.trim().replace(/^"|"$/g, '')) : [];

  const filaments = slotWeights.map(({ idx, grams }) => ({
    slot: idx + 1,
    grams: roundTo(grams, 2),
    type: types[idx] || types[0] || 'PLA',
    color: colors[idx] || colors[0] || '',
    settingsName: settingsNames[idx] || settingsNames[0] || '',
  }));

  if (seconds <= 0 && filaments.length === 0) {
    return null;
  }

  const hours = roundTo(seconds / 3600, 2);
  const totalGrams = roundTo(filaments.reduce((sum, f) => sum + f.grams, 0), 2);
  const printerModel = printerMatch ? printerMatch[1].trim().replace(/^"|"$/g, '') : '';
  const specs = mapSpecsToCalculatorOptions({
    layerHeight: layerMatch?.[1],
    infill: infillMatch?.[1],
    walls: wallsMatch?.[1],
  });

  return {
    sourceType: 'gcode',
    accuracy: 'exact',
    fileName: filename,
    projectName: cleanProjectName(filename),
    printerModel,
    qty: 1,
    totalHours: hours,
    totalGrams,
    specs,
    plates: [
      {
        index: 1,
        name: 'Plate 1',
        hours,
        seconds,
        totalGrams,
        filaments,
        objects: [],
        supportUsed: false,
        thumbnailUrl: null,
      },
    ],
  };
};

/**
 * Parse a Binary or ASCII STL ArrayBuffer to exact bounding box, solid volume, and surface area.
 */
export const parseStlBuffer = (arrayBuffer, filename = '') => {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length < 15) {
    throw new Error('STL file is too small or empty.');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let isBinary = false;
  if (bytes.length >= 84) {
    const triCount = view.getUint32(80, true);
    const expectedSize = 84 + triCount * 50;
    if (triCount > 0 && (expectedSize === bytes.length || Math.abs(expectedSize - bytes.length) <= 4)) {
      isBinary = true;
    }
  }

  let minX = Infinity; let minY = Infinity; let minZ = Infinity;
  let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity;
  let signedVolumeMm3 = 0;
  let surfaceAreaMm2 = 0;
  let triangleCount = 0;

  const accumulateTriangle = (ax, ay, az, bx, by, bz, cx, cy, cz) => {
    if (ax < minX) minX = ax; if (ax > maxX) maxX = ax;
    if (ay < minY) minY = ay; if (ay > maxY) maxY = ay;
    if (az < minZ) minZ = az; if (az > maxZ) maxZ = az;
    if (bx < minX) minX = bx; if (bx > maxX) maxX = bx;
    if (by < minY) minY = by; if (by > maxY) maxY = by;
    if (bz < minZ) minZ = bz; if (bz > maxZ) maxZ = bz;
    if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
    if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
    if (cz < minZ) minZ = cz; if (cz > maxZ) maxZ = cz;

    // Signed volume of tetrahedron (origin, a, b, c) = dot(a, cross(b, c)) / 6
    const bxcX = by * cz - bz * cy;
    const bxcY = bz * cx - bx * cz;
    const bxcZ = bx * cy - by * cx;
    signedVolumeMm3 += (ax * bxcX + ay * bxcY + az * bxcZ) / 6;

    // Surface area = 0.5 * |cross(b - a, c - a)|
    const abX = bx - ax; const abY = by - ay; const abZ = bz - az;
    const acX = cx - ax; const acY = cy - ay; const acZ = cz - az;
    const crossX = abY * acZ - abZ * acY;
    const crossY = abZ * acX - abX * acZ;
    const crossZ = abX * acY - abY * acX;
    surfaceAreaMm2 += 0.5 * Math.sqrt(crossX * crossX + crossY * crossY + crossZ * crossZ);
    triangleCount += 1;
  };

  if (isBinary) {
    const triCount = view.getUint32(80, true);
    let offset = 84;
    for (let i = 0; i < triCount && offset + 50 <= bytes.length; i++) {
      // Skip 12-byte normal vector
      const ax = view.getFloat32(offset + 12, true);
      const ay = view.getFloat32(offset + 16, true);
      const az = view.getFloat32(offset + 20, true);
      const bx = view.getFloat32(offset + 24, true);
      const by = view.getFloat32(offset + 28, true);
      const bz = view.getFloat32(offset + 32, true);
      const cx = view.getFloat32(offset + 36, true);
      const cy = view.getFloat32(offset + 40, true);
      const cz = view.getFloat32(offset + 44, true);
      accumulateTriangle(ax, ay, az, bx, by, bz, cx, cy, cz);
      offset += 50;
    }
  } else {
    const text = new TextDecoder('utf-8').decode(bytes);
    const vertexRegex = /vertex\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s+([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;
    const verts = [];
    let match;
    while ((match = vertexRegex.exec(text)) !== null) {
      verts.push(parseFloat(match[1]), parseFloat(match[2]), parseFloat(match[3]));
      if (verts.length === 9) {
        accumulateTriangle(
          verts[0], verts[1], verts[2],
          verts[3], verts[4], verts[5],
          verts[6], verts[7], verts[8]
        );
        verts.length = 0;
      }
    }
  }

  if (triangleCount === 0) {
    throw new Error('Could not find any 3D triangles in this STL file.');
  }

  const meshStats = {
    dimensionsMm: {
      x: roundTo(maxX - minX, 1),
      y: roundTo(maxY - minY, 1),
      z: roundTo(maxZ - minZ, 1),
    },
    volumeCm3: roundTo(Math.abs(signedVolumeMm3) / 1000, 2),
    surfaceAreaCm2: roundTo(surfaceAreaMm2 / 100, 2),
    triangleCount,
    objectCount: 1,
    baseQty: 1,
    instanceCount: 1,
    instancesIncluded: false,
  };

  const defaultEstimate = estimateFromMesh(meshStats, {
    material: 'PLA',
    infill: '15%',
    walls: '3',
    layerHeight: '0.2mm',
    supports: 'none',
    speedProfile: 'bambu',
    qty: 1,
  });

  return {
    sourceType: 'stl',
    accuracy: 'estimated',
    fileName: filename,
    projectName: cleanProjectName(filename),
    printerModel: '',
    qty: 1,
    totalHours: defaultEstimate.hours,
    totalGrams: defaultEstimate.grams,
    meshStats,
    specs: {},
    plates: [
      {
        index: 1,
        name: 'Plate 1',
        hours: defaultEstimate.hours,
        seconds: Math.round(defaultEstimate.hours * 3600),
        totalGrams: defaultEstimate.grams,
        filaments: [{ slot: 1, grams: defaultEstimate.grams, type: 'PLA', color: '', settingsName: '' }],
        objects: [],
        supportUsed: false,
        thumbnailUrl: null,
      },
    ],
  };
};

// --- 3MF Transform Math (3x4 row-major affine matrix as used by 3MF spec) ---

const IDENTITY_MATRIX = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];

const parse3mfTransform = (str) => {
  if (!str) return IDENTITY_MATRIX;
  const nums = String(str).trim().split(/\s+/).map(Number);
  if (nums.length !== 12 || nums.some(Number.isNaN)) return IDENTITY_MATRIX;
  return nums;
};

// Multiply child transform `a` followed by parent transform `b` (p' = (p * a) * b)
const multiply3mfTransforms = (a, b) => [
  a[0] * b[0] + a[1] * b[3] + a[2] * b[6],
  a[0] * b[1] + a[1] * b[4] + a[2] * b[7],
  a[0] * b[2] + a[1] * b[5] + a[2] * b[8],

  a[3] * b[0] + a[4] * b[3] + a[5] * b[6],
  a[3] * b[1] + a[4] * b[4] + a[5] * b[7],
  a[3] * b[2] + a[4] * b[5] + a[5] * b[8],

  a[6] * b[0] + a[7] * b[3] + a[8] * b[6],
  a[6] * b[1] + a[7] * b[4] + a[8] * b[7],
  a[6] * b[2] + a[7] * b[5] + a[8] * b[8],

  a[9] * b[0] + a[10] * b[3] + a[11] * b[6] + b[9],
  a[9] * b[1] + a[10] * b[4] + a[11] * b[7] + b[10],
  a[9] * b[2] + a[10] * b[5] + a[11] * b[8] + b[11],
];

const apply3mfTransform = (x, y, z, m) => [
  x * m[0] + y * m[3] + z * m[6] + m[9],
  x * m[1] + y * m[4] + z * m[7] + m[10],
  x * m[2] + y * m[5] + z * m[8] + m[11],
];

const getXmlPathAttr = (attrs = {}) => {
  if (attrs['p:path']) return attrs['p:path'];
  if (attrs.path) return attrs.path;
  for (const [k, v] of Object.entries(attrs)) {
    if (k.toLowerCase().endsWith(':path')) return v;
  }
  return null;
};

/**
 * Infer sellable finished item quantity from a list of build/plate instance keys.
 * - Multi-part kit / assembly (multiple distinct objects on a plate, e.g. a box + lid + 78 pins) => 1 item.
 * - Batch of identical clones of a single unique object (e.g. 6 copies of the same phone stand) => N items.
 */
const inferBatchQty = (instanceKeys = []) => {
  const valid = instanceKeys.filter(k => k !== undefined && k !== null && String(k).trim() !== '');
  if (valid.length <= 1) return 1;
  const unique = new Set(valid.map(k => String(k).trim()));
  return unique.size === 1 ? valid.length : 1;
};

/**
 * Parse a .model XML file into its unit scale, objects (meshes + components), and build items.
 */
const parseModelXml = (xmlText) => {
  const modelTag = xmlText.match(/<model\b([^>]*)>/i);
  const modelAttrs = parseXmlAttrs(modelTag?.[1] || '');
  const unitScale = UNIT_TO_MM[String(modelAttrs.unit || 'millimeter').toLowerCase()] || 1;

  const objects = new Map();
  const objectRegex = /<object\b([^>]*)>([\s\S]*?)<\/object>/gi;
  let objMatch;
  while ((objMatch = objectRegex.exec(xmlText)) !== null) {
    const attrs = parseXmlAttrs(objMatch[1]);
    const id = attrs.id;
    const body = objMatch[2];
    if (!id) continue;

    const meshMatch = body.match(/<mesh\b[^>]*>([\s\S]*?)<\/mesh>/i);
    if (meshMatch) {
      const meshBody = meshMatch[1];
      const vertices = [];
      const vRegex = /<vertex\b([^>]*?)\/?>/gi;
      let vm;
      while ((vm = vRegex.exec(meshBody)) !== null) {
        const va = parseXmlAttrs(vm[1]);
        vertices.push(
          (parseFloat(va.x) || 0) * unitScale,
          (parseFloat(va.y) || 0) * unitScale,
          (parseFloat(va.z) || 0) * unitScale
        );
      }

      const triangles = [];
      const tRegex = /<triangle\b([^>]*?)\/?>/gi;
      let tm;
      while ((tm = tRegex.exec(meshBody)) !== null) {
        const ta = parseXmlAttrs(tm[1]);
        const v1 = parseInt(ta.v1, 10);
        const v2 = parseInt(ta.v2, 10);
        const v3 = parseInt(ta.v3, 10);
        if (!Number.isNaN(v1) && !Number.isNaN(v2) && !Number.isNaN(v3)) {
          triangles.push(v1, v2, v3);
        }
      }

      objects.set(id, { id, name: attrs.name || '', type: 'mesh', vertices, triangles });
      continue;
    }

    const components = [];
    const compRegex = /<component\b([^>]*?)\/?>/gi;
    let cm;
    while ((cm = compRegex.exec(body)) !== null) {
      const ca = parseXmlAttrs(cm[1]);
      const rawPath = getXmlPathAttr(ca);
      if (ca.objectid) {
        components.push({
          objectId: ca.objectid,
          path: rawPath ? rawPath.replace(/^\/+/, '') : null,
          transform: parse3mfTransform(ca.transform),
        });
      }
    }
    objects.set(id, { id, name: attrs.name || '', type: 'components', components });
  }

  const buildItems = [];
  const buildMatch = xmlText.match(/<build\b[^>]*>([\s\S]*?)<\/build>/i);
  if (buildMatch) {
    const itemRegex = /<item\b([^>]*?)\/?>/gi;
    let im;
    while ((im = itemRegex.exec(buildMatch[1])) !== null) {
      const ia = parseXmlAttrs(im[1]);
      if (ia.objectid) {
        const rawPath = getXmlPathAttr(ia);
        const printable = !(ia.printable === '0' || String(ia.printable || '').toLowerCase() === 'false');
        buildItems.push({
          objectId: String(ia.objectid),
          path: rawPath ? rawPath.replace(/^\/+/, '') : null,
          transform: parse3mfTransform(ia.transform),
          printable,
        });
      }
    }
  }

  return { unitScale, objects, buildItems };
};

/**
 * Parse Bambu Studio Metadata/model_settings.config for plate layouts, names, extruders, and part subtypes.
 */
const parseBambuModelSettings = (xmlText) => {
  const plateNames = new Map();
  const plateInstanceCounts = new Map();
  const instanceObjectIds = [];
  const platesLayout = [];
  // Map of `${parentObjectId}:${partId}` -> subtype (e.g. normal_part, modifier_part, negative_part, support_blocker)
  const partSubtypes = new Map();
  // Map of `objectId` -> 1-based extruder slot, and `${parentObjectId}:${partId}` -> 1-based extruder slot
  const objectExtruders = new Map();
  const partExtruders = new Map();

  if (!xmlText) {
    return {
      plateNames,
      plateInstanceCounts,
      instanceObjectIds,
      platesLayout,
      partSubtypes,
      objectExtruders,
      partExtruders,
    };
  }

  // Parse <object id="..."> metadata and <part id="..." subtype="...">...</part>
  const objectRegex = /<object\b([^>]*)>([\s\S]*?)<\/object>/gi;
  let om;
  while ((om = objectRegex.exec(xmlText)) !== null) {
    const objAttrs = parseXmlAttrs(om[1]);
    const parentId = objAttrs.id;
    if (!parentId) continue;

    const objBody = om[2];
    const objHeaderOnly = objBody.replace(/<part\b[\s\S]*?<\/part>/gi, '');
    const objMetaRegex = /<metadata\b([^>]*?)\/?>/gi;
    let omm;
    while ((omm = objMetaRegex.exec(objHeaderOnly)) !== null) {
      const ma = parseXmlAttrs(omm[1]);
      if (ma.key === 'extruder') {
        const ex = parseInt(ma.value, 10);
        if (!Number.isNaN(ex) && ex > 0) objectExtruders.set(String(parentId), ex);
      }
    }

    const partRegex = /<part\b([^>]*)>([\s\S]*?)<\/part>/gi;
    let partMatch;
    while ((partMatch = partRegex.exec(objBody)) !== null) {
      const partAttrs = parseXmlAttrs(partMatch[1]);
      if (!partAttrs.id) continue;
      const partKey = `${parentId}:${partAttrs.id}`;
      if (partAttrs.subtype) {
        partSubtypes.set(partKey, String(partAttrs.subtype).toLowerCase());
      }
      const partMetaRegex = /<metadata\b([^>]*?)\/?>/gi;
      let pmm;
      while ((pmm = partMetaRegex.exec(partMatch[2])) !== null) {
        const ma = parseXmlAttrs(pmm[1]);
        if (ma.key === 'extruder') {
          const ex = parseInt(ma.value, 10);
          if (!Number.isNaN(ex) && ex > 0) partExtruders.set(partKey, ex);
        }
      }
    }
  }

  // Parse <plate> blocks
  const plateRegex = /<plate\b[^>]*>([\s\S]*?)<\/plate>/gi;
  let pm;
  let fallbackPlateIndex = 1;
  while ((pm = plateRegex.exec(xmlText)) !== null) {
    const body = pm[1];
    let platerId = null;
    let platerName = '';

    // Only read top-level plate metadata (outside <model_instance>)
    const withoutInstances = body.replace(/<model_instance\b[\s\S]*?<\/model_instance>/gi, '');
    const metaRegex = /<metadata\b([^>]*?)\/?>/gi;
    let mm;
    while ((mm = metaRegex.exec(withoutInstances)) !== null) {
      const attrs = parseXmlAttrs(mm[1]);
      if (attrs.key === 'plater_id') platerId = parseInt(attrs.value, 10);
      if (attrs.key === 'plater_name') platerName = attrs.value || '';
    }

    const resolvedPlaterId = platerId !== null && !Number.isNaN(platerId) ? platerId : fallbackPlateIndex;
    fallbackPlateIndex += 1;

    const instRegex = /<model_instance\b[^>]*>([\s\S]*?)<\/model_instance>/gi;
    let im;
    const plateInstances = [];
    while ((im = instRegex.exec(body)) !== null) {
      const instMetaRegex = /<metadata\b([^>]*?)\/?>/gi;
      let imm;
      let instObjId = null;
      let instIdx = null;
      while ((imm = instMetaRegex.exec(im[1])) !== null) {
        const attrs = parseXmlAttrs(imm[1]);
        if (attrs.key === 'object_id') instObjId = String(attrs.value);
        if (attrs.key === 'instance_id') {
          const parsedIdx = parseInt(attrs.value, 10);
          if (!Number.isNaN(parsedIdx)) instIdx = parsedIdx;
        }
      }
      if (instObjId) {
        instanceObjectIds.push(instObjId);
        plateInstances.push({ objectId: instObjId, instanceId: instIdx });
      }
    }

    if (platerName.trim()) {
      plateNames.set(resolvedPlaterId, platerName.trim());
    }
    if (plateInstances.length > 0) {
      plateInstanceCounts.set(resolvedPlaterId, plateInstances.length);
      platesLayout.push({
        index: resolvedPlaterId,
        name: platerName.trim(),
        instances: plateInstances,
      });
    }
  }

  platesLayout.sort((a, b) => a.index - b.index);

  return {
    plateNames,
    plateInstanceCounts,
    instanceObjectIds,
    platesLayout,
    partSubtypes,
    objectExtruders,
    partExtruders,
  };
};

/**
 * Parse Bambu Studio Metadata/project_settings.config (JSON).
 */
const parseBambuProjectSettings = (jsonText) => {
  if (!jsonText) return { hasProjectSettings: false };
  try {
    const data = JSON.parse(jsonText);
    const densities = Array.isArray(data.filament_density)
      ? data.filament_density.map(v => parseFloat(v)).filter(v => !Number.isNaN(v) && v > 0)
      : [];
    const costs = Array.isArray(data.filament_cost)
      ? data.filament_cost.map(v => parseFloat(v))
      : [];
    return {
      hasProjectSettings: true,
      printerModel: data.printer_model || data.printer_settings_id || '',
      layerHeight: data.layer_height,
      infill: data.sparse_infill_density,
      walls: data.wall_loops,
      enableSupport: data.enable_support === '1' || data.enable_support === true,
      smoothTimelapse: String(data.timelapse_type ?? '') === '1',
      filamentDensities: densities,
      filamentCosts: costs,
      filamentVendors: Array.isArray(data.filament_vendor) ? data.filament_vendor : [],
      filamentTypes: Array.isArray(data.filament_type) ? data.filament_type : [],
      filamentColors: Array.isArray(data.filament_colour) ? data.filament_colour : [],
      filamentSettingsIds: Array.isArray(data.filament_settings_id) ? data.filament_settings_id : [],
    };
  } catch {
    return { hasProjectSettings: false };
  }
};

/**
 * Parse Bambu Studio / OrcaSlicer Metadata/slice_info.config (XML).
 */
const parseBambuSliceInfo = (xmlText, projectSettings = {}, plateNames = new Map()) => {
  if (!xmlText) return null;

  const plates = [];
  const plateRegex = /<plate\b[^>]*>([\s\S]*?)<\/plate>/gi;
  let pm;
  let fallbackIndex = 1;
  let detectedPrinterId = '';

  while ((pm = plateRegex.exec(xmlText)) !== null) {
    const body = pm[1];
    const meta = {};
    const metaRegex = /<metadata\b([^>]*?)\/?>/gi;
    let mm;
    while ((mm = metaRegex.exec(body)) !== null) {
      const attrs = parseXmlAttrs(mm[1]);
      if (attrs.key) {
        meta[attrs.key] = attrs.value;
      } else {
        // Also accept attribute-style <metadata index="1" prediction="..." weight="..."/>
        for (const [k, v] of Object.entries(attrs)) {
          if (k !== 'value') meta[k] = v;
        }
      }
    }

    const index = parseInt(meta.index, 10) || fallbackIndex;
    fallbackIndex += 1;

    const seconds = parseFloat(meta.prediction) || 0;
    const plateWeight = parseFloat(meta.weight) || 0;
    const supportUsed = String(meta.support_used || '').toLowerCase() === 'true';
    if (!detectedPrinterId && meta.printer_model_id) {
      detectedPrinterId = meta.printer_model_id;
    }

    // Parse objects on this plate
    const objects = [];
    const objRegex = /<object\b([^>]*?)\/?>/gi;
    let om;
    while ((om = objRegex.exec(body)) !== null) {
      const attrs = parseXmlAttrs(om[1]);
      if (String(attrs.skipped || '').toLowerCase() === 'true') continue;
      objects.push(attrs.name || `Object ${objects.length + 1}`);
    }

    // Parse filaments used on this plate (supports <filament used_g="..."/> and <material weight="..."/>)
    const filaments = [];
    const filRegex = /<(?:filament|material)\b([^>]*?)\/?>/gi;
    let fm;
    while ((fm = filRegex.exec(body)) !== null) {
      const attrs = parseXmlAttrs(fm[1]);
      const parsedId = parseInt(attrs.id, 10);
      const slot = !Number.isNaN(parsedId) && parsedId > 0 ? parsedId : filaments.length + 1;
      const usedG = parseFloat(attrs.used_g ?? attrs.weight) || 0;
      const usedM = parseFloat(attrs.used_m) || 0;
      const usedMm = parseFloat(attrs.length) || 0;
      const grams = usedG > 0
        ? usedG
        : usedM > 0
          ? roundTo(usedM * 2.98, 2)
          : usedMm > 0
            ? roundTo(usedMm * 0.00298, 2)
            : 0;
      if (grams <= 0) continue;

      const slotIdx = slot - 1;
      const detectedType = attrs.type || (Number.isNaN(parsedId) && attrs.id ? attrs.id : '') || projectSettings.filamentTypes?.[slotIdx] || 'PLA';
      filaments.push({
        slot,
        grams: roundTo(grams, 2),
        type: detectedType,
        color: attrs.color || projectSettings.filamentColors?.[slotIdx] || '',
        settingsName: projectSettings.filamentSettingsIds?.[slotIdx] || '',
        vendor: projectSettings.filamentVendors?.[slotIdx] || '',
        cost: Number.isFinite(projectSettings.filamentCosts?.[slotIdx]) ? projectSettings.filamentCosts[slotIdx] : null,
      });
    }

    // Fallback if total weight was recorded without per-filament breakdown
    if (filaments.length === 0 && plateWeight > 0) {
      filaments.push({
        slot: 1,
        grams: roundTo(plateWeight, 2),
        type: projectSettings.filamentTypes?.[0] || 'PLA',
        color: projectSettings.filamentColors?.[0] || '',
        settingsName: projectSettings.filamentSettingsIds?.[0] || '',
        vendor: projectSettings.filamentVendors?.[0] || '',
        cost: Number.isFinite(projectSettings.filamentCosts?.[0]) ? projectSettings.filamentCosts[0] : null,
      });
    }

    // Ignore completely empty/unsliced plate stubs
    if (seconds <= 0 && filaments.length === 0 && plateWeight <= 0) {
      continue;
    }

    const totalGrams = roundTo(
      filaments.reduce((sum, f) => sum + f.grams, 0) || plateWeight,
      2
    );
    const hours = roundTo(seconds / 3600, 2);
    const customName = plateNames.get(index);

    plates.push({
      index,
      name: customName ? `Plate ${index} — ${customName}` : `Plate ${index}`,
      hours,
      seconds,
      totalGrams,
      filaments,
      objects,
      supportUsed,
      thumbnailUrl: null,
    });
  }

  if (plates.length === 0) return null;

  const mappedPrinter = projectSettings.printerModel || BAMBU_MODEL_MAP[detectedPrinterId] || detectedPrinterId;
  return {
    plates,
    printerModel: mappedPrinter,
  };
};

/**
 * Parse an unsliced .3mf mesh (including external 3D/Objects/*.model components, build transforms,
 * and per-plate grouping from Bambu Studio Metadata/model_settings.config).
 */
const parseUnsliced3mfMesh = async (zip, modelSettings = {}) => {
  const rootEntry =
    zip.getEntry('3D/3dmodel.model') ||
    zip.listEntries().find(e => e.name.toLowerCase().endsWith('.model'));
  if (!rootEntry) {
    throw new Error('Could not find 3D model geometry or slice metadata in this .3mf file.');
  }

  const modelCache = new Map();
  const loadModel = async (path) => {
    const key = path.toLowerCase();
    if (modelCache.has(key)) return modelCache.get(key);
    const xml = await zip.getText(path);
    if (!xml) return null;
    const parsed = parseModelXml(xml);
    modelCache.set(key, parsed);
    return parsed;
  };

  const rootModel = await loadModel(rootEntry.name);
  if (!rootModel) {
    throw new Error('Failed to read 3D model data from .3mf archive.');
  }

  const partSubtypes = modelSettings.partSubtypes || new Map();
  const objectExtruders = modelSettings.objectExtruders || new Map();
  const partExtruders = modelSettings.partExtruders || new Map();
  const IGNORED_SUBTYPES = new Set(['modifier_part', 'support_blocker', 'support_enforcer']);

  const measureItems = async (itemList) => {
    let minX = Infinity; let minY = Infinity; let minZ = Infinity;
    let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity;
    let totalVolumeMm3 = 0;
    let totalAreaMm2 = 0;
    let totalTriangles = 0;
    const extruderVolumesMm3 = new Map();

    const evaluateMesh = (meshObj, matrix, isNegative = false, extruderSlot = 1) => {
      const verts = meshObj.vertices;
      const tris = meshObj.triangles;
      if (tris.length < 3 || verts.length < 9) return;

      // Shift vertices relative to the mesh's first transformed vertex so open/non-manifold
      // meshes positioned far from the origin on a build plate don't amplify volume errors.
      const firstIdx = tris[0] * 3;
      const [ox, oy, oz] = firstIdx + 2 < verts.length
        ? apply3mfTransform(verts[firstIdx], verts[firstIdx + 1], verts[firstIdx + 2], matrix)
        : [0, 0, 0];

      let meshMinX = Infinity; let meshMinY = Infinity; let meshMinZ = Infinity;
      let meshMaxX = -Infinity; let meshMaxY = -Infinity; let meshMaxZ = -Infinity;
      let signedVol = 0;
      let meshArea = 0;
      let meshTris = 0;

      for (let i = 0; i < tris.length; i += 3) {
        const i1 = tris[i] * 3;
        const i2 = tris[i + 1] * 3;
        const i3 = tris[i + 2] * 3;
        if (i1 + 2 >= verts.length || i2 + 2 >= verts.length || i3 + 2 >= verts.length) continue;

        const [ax, ay, az] = apply3mfTransform(verts[i1], verts[i1 + 1], verts[i1 + 2], matrix);
        const [bx, by, bz] = apply3mfTransform(verts[i2], verts[i2 + 1], verts[i2 + 2], matrix);
        const [cx, cy, cz] = apply3mfTransform(verts[i3], verts[i3 + 1], verts[i3 + 2], matrix);

        if (ax < meshMinX) meshMinX = ax; if (ax > meshMaxX) meshMaxX = ax;
        if (ay < meshMinY) meshMinY = ay; if (ay > meshMaxY) meshMaxY = ay;
        if (az < meshMinZ) meshMinZ = az; if (az > meshMaxZ) meshMaxZ = az;
        if (bx < meshMinX) meshMinX = bx; if (bx > meshMaxX) meshMaxX = bx;
        if (by < meshMinY) meshMinY = by; if (by > meshMaxY) meshMaxY = by;
        if (bz < meshMinZ) meshMinZ = bz; if (bz > meshMaxZ) meshMaxZ = bz;
        if (cx < meshMinX) meshMinX = cx; if (cx > meshMaxX) meshMaxX = cx;
        if (cy < meshMinY) meshMinY = cy; if (cy > meshMaxY) meshMaxY = cy;
        if (cz < meshMinZ) meshMinZ = cz; if (cz > meshMaxZ) meshMaxZ = cz;

        const rax = ax - ox; const ray = ay - oy; const raz = az - oz;
        const rbx = bx - ox; const rby = by - oy; const rbz = bz - oz;
        const rcx = cx - ox; const rcy = cy - oy; const rcz = cz - oz;

        const bxcX = rby * rcz - rbz * rcy;
        const bxcY = rbz * rcx - rbx * rcz;
        const bxcZ = rbx * rcy - rby * rcx;
        signedVol += (rax * bxcX + ray * bxcY + raz * bxcZ) / 6;

        const abX = bx - ax; const abY = by - ay; const abZ = bz - az;
        const acX = cx - ax; const acY = cy - ay; const acZ = cz - az;
        const crossX = abY * acZ - abZ * acY;
        const crossY = abZ * acX - abX * acZ;
        const crossZ = abX * acY - abY * acX;
        meshArea += 0.5 * Math.sqrt(crossX * crossX + crossY * crossY + crossZ * crossZ);
        meshTris += 1;
      }

      if (meshTris === 0) return;

      const bboxVol = Math.max(0, (meshMaxX - meshMinX) * (meshMaxY - meshMinY) * (meshMaxZ - meshMinZ));
      const meshVol = bboxVol > 0 ? Math.min(Math.abs(signedVol), bboxVol) : Math.abs(signedVol);

      if (isNegative) {
        totalVolumeMm3 = Math.max(0, totalVolumeMm3 - meshVol);
        const prevSlotVol = extruderVolumesMm3.get(extruderSlot) || 0;
        if (prevSlotVol > 0) {
          extruderVolumesMm3.set(extruderSlot, Math.max(0, prevSlotVol - meshVol));
        }
        return;
      }

      if (meshMinX < minX) minX = meshMinX; if (meshMaxX > maxX) maxX = meshMaxX;
      if (meshMinY < minY) minY = meshMinY; if (meshMaxY > maxY) maxY = meshMaxY;
      if (meshMinZ < minZ) minZ = meshMinZ; if (meshMaxZ > maxZ) maxZ = meshMaxZ;

      totalVolumeMm3 += meshVol;
      totalAreaMm2 += meshArea;
      totalTriangles += meshTris;
      extruderVolumesMm3.set(extruderSlot, (extruderVolumesMm3.get(extruderSlot) || 0) + meshVol);
    };

    const traverseObject = async (model, objectId, matrix, depth = 0, parentObjectId = null, isNegative = false, inheritedExtruder = 1) => {
      if (!model || depth > 12) return;
      const obj = model.objects.get(String(objectId));
      if (!obj) return;
      if (obj.type === 'mesh') {
        evaluateMesh(obj, matrix, isNegative, inheritedExtruder);
        return;
      }
      const ownerId = parentObjectId ?? String(objectId);
      const baseExtruder = objectExtruders.get(ownerId) || inheritedExtruder;
      for (const comp of obj.components || []) {
        const partKey = `${ownerId}:${comp.objectId}`;
        const subtype = partSubtypes.get(partKey);
        if (subtype && IGNORED_SUBTYPES.has(subtype)) continue;
        const compIsNegative = isNegative || subtype === 'negative_part';
        const compExtruder = partExtruders.get(partKey) || baseExtruder;
        const nextMatrix = multiply3mfTransforms(comp.transform, matrix);
        const targetModel = comp.path ? await loadModel(comp.path) : model;
        await traverseObject(targetModel, comp.objectId, nextMatrix, depth + 1, ownerId, compIsNegative, compExtruder);
      }
    };

    for (const item of itemList) {
      if (item.printable === false) continue;
      const targetModel = item.path ? await loadModel(item.path) : rootModel;
      const itemExtruder = objectExtruders.get(String(item.objectId)) || 1;
      await traverseObject(targetModel, item.objectId, item.transform, 0, String(item.objectId), false, itemExtruder);
    }

    if (totalTriangles === 0) return null;

    const extruderEntries = Array.from(extruderVolumesMm3.entries())
      .filter(([, vol]) => vol > 0)
      .sort((a, b) => a[0] - b[0]);
    const totalExVol = extruderEntries.reduce((sum, [, v]) => sum + v, 0);
    const extruderRatios = totalExVol > 0
      ? extruderEntries.map(([slot, vol]) => ({ slot, ratio: vol / totalExVol }))
      : [{ slot: 1, ratio: 1 }];

    const printableCount = itemList.filter(i => i.printable !== false).length;

    return {
      dimensionsMm: {
        x: roundTo(maxX - minX, 1),
        y: roundTo(maxY - minY, 1),
        z: roundTo(maxZ - minZ, 1),
      },
      volumeCm3: roundTo(totalVolumeMm3 / 1000, 2),
      surfaceAreaCm2: roundTo(totalAreaMm2 / 100, 2),
      triangleCount: totalTriangles,
      objectCount: Math.max(1, printableCount),
      extruderRatios,
    };
  };

  const allBuildItems = rootModel.buildItems.length > 0
    ? rootModel.buildItems
    : Array.from(rootModel.objects.keys()).map(id => ({
        objectId: String(id),
        path: null,
        transform: IDENTITY_MATRIX,
        printable: true,
      }));

  // Index build items by objectId in document order so Bambu's (object_id, instance_id) maps cleanly
  const itemsByObjId = new Map();
  for (const item of allBuildItems) {
    const key = String(item.objectId);
    if (!itemsByObjId.has(key)) itemsByObjId.set(key, []);
    itemsByObjId.get(key).push(item);
  }

  const printableItems = allBuildItems.filter(i => i.printable !== false);
  const itemKeys = printableItems.map(item => `${item.path || ''}:${item.objectId}`);
  const settingsKeys = modelSettings.instanceObjectIds || [];
  const overallBaseQty = inferBatchQty(settingsKeys.length > 0 ? settingsKeys : itemKeys);

  // Build per-plate mesh stats when Bambu model_settings.config defines plates
  const plateMeshes = [];
  const platesLayout = modelSettings.platesLayout || [];

  if (platesLayout.length > 0) {
    const nextCursorByObj = new Map();

    for (const plateDef of platesLayout) {
      const plateItems = [];
      for (const inst of plateDef.instances) {
        const candidates = itemsByObjId.get(inst.objectId);
        if (!candidates || candidates.length === 0) continue;

        let matched = null;
        if (inst.instanceId !== null && inst.instanceId >= 0 && inst.instanceId < candidates.length) {
          matched = candidates[inst.instanceId];
        } else {
          const cursor = nextCursorByObj.get(inst.objectId) || 0;
          matched = candidates[Math.min(cursor, candidates.length - 1)];
          nextCursorByObj.set(inst.objectId, cursor + 1);
        }

        if (matched && matched.printable !== false) {
          plateItems.push(matched);
        }
      }

      if (plateItems.length === 0) continue;
      const measured = await measureItems(plateItems);
      if (measured) {
        plateMeshes.push({
          index: plateDef.index,
          name: plateDef.name,
          extruderRatios: measured.extruderRatios,
          meshStats: {
            dimensionsMm: measured.dimensionsMm,
            volumeCm3: measured.volumeCm3,
            surfaceAreaCm2: measured.surfaceAreaCm2,
            triangleCount: measured.triangleCount,
            objectCount: measured.objectCount,
            baseQty: overallBaseQty,
            instanceCount: measured.objectCount,
            instancesIncluded: true,
          },
        });
      }
    }
  }

  // Fallback to single combined plate if no per-plate layout resolved
  if (plateMeshes.length === 0) {
    const measured = await measureItems(printableItems);
    if (!measured) {
      throw new Error('This .3mf file contains no printable 3D triangles or slicer metadata.');
    }
    plateMeshes.push({
      index: 1,
      name: modelSettings.plateNames?.get(1) || '',
      extruderRatios: measured.extruderRatios,
      meshStats: {
        dimensionsMm: measured.dimensionsMm,
        volumeCm3: measured.volumeCm3,
        surfaceAreaCm2: measured.surfaceAreaCm2,
        triangleCount: measured.triangleCount,
        objectCount: measured.objectCount,
        baseQty: overallBaseQty,
        instanceCount: measured.objectCount,
        instancesIncluded: true,
      },
    });
  }

  // Overall combined mesh summary across all plates
  const totalVolumeCm3 = roundTo(plateMeshes.reduce((sum, p) => sum + p.meshStats.volumeCm3, 0), 2);
  const totalSurfaceAreaCm2 = roundTo(plateMeshes.reduce((sum, p) => sum + p.meshStats.surfaceAreaCm2, 0), 2);
  const totalTriangles = plateMeshes.reduce((sum, p) => sum + p.meshStats.triangleCount, 0);
  const totalObjectCount = plateMeshes.reduce((sum, p) => sum + p.meshStats.objectCount, 0);
  const maxDims = plateMeshes.reduce(
    (acc, p) => ({
      x: Math.max(acc.x, p.meshStats.dimensionsMm.x),
      y: Math.max(acc.y, p.meshStats.dimensionsMm.y),
      z: Math.max(acc.z, p.meshStats.dimensionsMm.z),
    }),
    { x: 0, y: 0, z: 0 }
  );

  return {
    summaryMeshStats: {
      dimensionsMm: maxDims,
      volumeCm3: totalVolumeCm3,
      surfaceAreaCm2: totalSurfaceAreaCm2,
      triangleCount: totalTriangles,
      objectCount: totalObjectCount,
      baseQty: overallBaseQty,
      instanceCount: totalObjectCount,
      instancesIncluded: true,
    },
    plateMeshes,
  };
};

/**
 * Parse a .3mf (or .gcode.3mf) ArrayBuffer.
 * Prefers exact Bambu Studio slicer data; falls back to embedded plate G-code; then falls back to 3D mesh estimation.
 */
export const parse3mfBuffer = async (arrayBuffer, filename = '') => {
  const zip = openZip(arrayBuffer);

  const [sliceInfoXml, projectSettingsJson, modelSettingsXml] = await Promise.all([
    zip.getText('Metadata/slice_info.config'),
    zip.getText('Metadata/project_settings.config'),
    zip.getText('Metadata/model_settings.config'),
  ]);

  const projectSettings = parseBambuProjectSettings(projectSettingsJson);
  const modelSettings = parseBambuModelSettings(modelSettingsXml);
  const { plateNames, instanceObjectIds } = modelSettings;
  const specs = mapSpecsToCalculatorOptions({
    layerHeight: projectSettings.layerHeight,
    infill: projectSettings.infill,
    walls: projectSettings.walls,
  });

  // 1. Try exact Bambu Studio / OrcaSlicer slice_info.config
  const sliceData = parseBambuSliceInfo(sliceInfoXml, projectSettings, plateNames);
  if (sliceData && sliceData.plates.length > 0) {
    // Load available plate preview thumbnails
    await Promise.all(
      sliceData.plates.map(async (plate) => {
        const thumbEntry =
          zip.getEntry(`Metadata/plate_${plate.index}.png`) ||
          zip.getEntry(`Metadata/plate_${plate.index}_small.png`);
        if (thumbEntry) {
          plate.thumbnailUrl = await zip.getDataUrl(thumbEntry, 'image/png');
        }
      })
    );

    const totalHours = roundTo(sliceData.plates.reduce((sum, p) => sum + p.hours, 0), 2);
    const totalGrams = roundTo(sliceData.plates.reduce((sum, p) => sum + p.totalGrams, 0), 2);
    const allObjectNames = sliceData.plates.flatMap(p => p.objects || []);
    const qty = inferBatchQty(instanceObjectIds.length > 0 ? instanceObjectIds : allObjectNames);

    return {
      sourceType: '3mf-sliced',
      accuracy: 'exact',
      fileName: filename,
      projectName: cleanProjectName(filename),
      printerModel: sliceData.printerModel || projectSettings.printerModel || '',
      qty,
      totalHours,
      totalGrams,
      specs,
      plates: sliceData.plates,
    };
  }

  // 2. Fallback: embedded Metadata/plate_N.gcode (or any *.gcode) inside the .3mf archive
  const allEntries = zip.listEntries();
  let gcodeEntries = allEntries
    .filter(e => /^metadata\/plate_\d+\.gcode$/i.test(e.name))
    .sort((a, b) => {
      const na = parseInt(a.name.match(/(\d+)/)?.[1] || '0', 10);
      const nb = parseInt(b.name.match(/(\d+)/)?.[1] || '0', 10);
      return na - nb;
    });
  if (gcodeEntries.length === 0) {
    gcodeEntries = allEntries.filter(e => /\.gcode$/i.test(e.name));
  }

  if (gcodeEntries.length > 0) {
    const plates = [];
    let printerModel = projectSettings.printerModel || '';
    for (const entry of gcodeEntries) {
      const plateIndex = parseInt(entry.name.match(/(\d+)/)?.[1] || String(plates.length + 1), 10);
      const gcodeText = await zip.getText(entry);
      const parsedGcode = parseGcodeText(gcodeText, entry.name);
      if (parsedGcode && parsedGcode.plates[0]) {
        const plate = parsedGcode.plates[0];
        plate.index = plateIndex;
        const customName = plateNames.get(plateIndex);
        plate.name = customName ? `Plate ${plateIndex} — ${customName}` : `Plate ${plateIndex}`;
        const thumbEntry = zip.getEntry(`Metadata/plate_${plateIndex}.png`);
        if (thumbEntry) {
          plate.thumbnailUrl = await zip.getDataUrl(thumbEntry, 'image/png');
        }
        if (!printerModel && parsedGcode.printerModel) {
          printerModel = parsedGcode.printerModel;
        }
        plates.push(plate);
      }
    }

    if (plates.length > 0) {
      const totalHours = roundTo(plates.reduce((sum, p) => sum + p.hours, 0), 2);
      const totalGrams = roundTo(plates.reduce((sum, p) => sum + p.totalGrams, 0), 2);
      const qty = inferBatchQty(instanceObjectIds);

      return {
        sourceType: '3mf-sliced',
        accuracy: 'exact',
        fileName: filename,
        projectName: cleanProjectName(filename),
        printerModel,
        qty,
        totalHours,
        totalGrams,
        specs,
        plates,
      };
    }
  }

  // 3. Fallback: unsliced / project .3mf — compute per-plate 3D mesh volume & estimate print time/grams
  const { summaryMeshStats, plateMeshes } = await parseUnsliced3mfMesh(zip, modelSettings);
  const qty = summaryMeshStats.baseQty || 1;
  const primaryType = (projectSettings.filamentTypes?.[0] || 'PLA').toUpperCase();
  const primaryDensity = projectSettings.filamentDensities?.[0] || null;
  const supports = projectSettings.enableSupport ? 'light' : 'none';
  const smoothTimelapse = Boolean(projectSettings.smoothTimelapse);

  const estimatedPlates = await Promise.all(
    plateMeshes.map(async (pm) => {
      const ratios = pm.extruderRatios?.length > 0 ? pm.extruderRatios : [{ slot: 1, ratio: 1 }];
      // Use the dominant extruder's material/density for this plate's estimate
      const dominantSlotIdx = Math.max(0, (ratios[0]?.slot || 1) - 1);
      const plateMatType = (projectSettings.filamentTypes?.[dominantSlotIdx] || primaryType).toUpperCase();
      const plateDensity = projectSettings.filamentDensities?.[dominantSlotIdx] || primaryDensity;

      const est = estimateFromMesh(pm.meshStats, {
        material: MATERIAL_DENSITIES[plateMatType] ? plateMatType : 'PLA',
        density: plateDensity,
        infill: specs.infill || '15%',
        walls: specs.walls || '3',
        layerHeight: specs.layerHeight || '0.2mm',
        supports,
        speedProfile: 'bambu',
        smoothTimelapse,
        qty,
      });

      const filaments = ratios.map(({ slot, ratio }) => {
        const slotIdx = Math.max(0, slot - 1);
        return {
          slot,
          grams: roundTo(Math.max(0.1, est.grams * ratio), 1),
          type: (projectSettings.filamentTypes?.[slotIdx] || primaryType).toUpperCase(),
          color: projectSettings.filamentColors?.[slotIdx] || '',
          settingsName: projectSettings.filamentSettingsIds?.[slotIdx] || '',
          vendor: projectSettings.filamentVendors?.[slotIdx] || '',
          cost: Number.isFinite(projectSettings.filamentCosts?.[slotIdx]) ? projectSettings.filamentCosts[slotIdx] : null,
        };
      });

      const thumbEntry =
        zip.getEntry(`Metadata/plate_${pm.index}.png`) ||
        zip.getEntry(`Metadata/plate_${pm.index}_small.png`) ||
        (pm.index === 1 ? zip.getEntry('Metadata/thumbnail_middle.png') : null);
      const thumbnailUrl = thumbEntry ? await zip.getDataUrl(thumbEntry, 'image/png') : null;

      return {
        index: pm.index,
        name: pm.name ? `Plate ${pm.index} — ${pm.name}` : `Plate ${pm.index}`,
        hours: est.hours,
        seconds: Math.round(est.hours * 3600),
        totalGrams: roundTo(filaments.reduce((sum, f) => sum + f.grams, 0), 1),
        filaments,
        objects: [],
        supportUsed: projectSettings.enableSupport || false,
        thumbnailUrl,
        meshStats: pm.meshStats,
        extruderRatios: ratios,
      };
    })
  );

  const totalHours = roundTo(estimatedPlates.reduce((sum, p) => sum + p.hours, 0), 2);
  const totalGrams = roundTo(estimatedPlates.reduce((sum, p) => sum + p.totalGrams, 0), 1);

  return {
    sourceType: '3mf-unsliced',
    isBambuProject: Boolean(projectSettings.hasProjectSettings),
    accuracy: 'estimated',
    fileName: filename,
    projectName: cleanProjectName(filename),
    printerModel: projectSettings.printerModel || '',
    qty,
    totalHours,
    totalGrams,
    meshStats: summaryMeshStats,
    defaultEstimateOptions: {
      material: MATERIAL_DENSITIES[primaryType] ? primaryType : 'PLA',
      density: primaryDensity,
      supports,
      speedProfile: 'bambu',
      smoothTimelapse,
    },
    specs,
    plates: estimatedPlates,
  };
};

/**
 * Unified entry point: parse a browser File (or { name, arrayBuffer }) of type .3mf, .stl, or .gcode.
 */
export const parsePrintFile = async (file) => {
  const filename = file?.name || 'model';
  const lower = filename.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (lower.endsWith('.3mf')) {
    return parse3mfBuffer(buffer, filename);
  }
  if (lower.endsWith('.stl')) {
    return parseStlBuffer(buffer, filename);
  }
  if (lower.endsWith('.gcode') || lower.endsWith('.gco') || lower.endsWith('.g')) {
    const text = new TextDecoder('utf-8').decode(new Uint8Array(buffer));
    const parsed = parseGcodeText(text, filename);
    if (!parsed) {
      throw new Error('Could not find print time or filament usage metadata in this G-code file.');
    }
    return parsed;
  }

  throw new Error('Unsupported file format. Please upload a .3mf, .gcode.3mf, .stl, or .gcode file.');
};
