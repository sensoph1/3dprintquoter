/**
 * Curated filament manufacturer/color preset catalog and smart naming/matching helpers.
 * Used for both FilamentsTab preset quick-pick and 3MF import auto-suggestions.
 */

export const COMMON_BRANDS = [
  'Bambu Lab',
  'Polymaker',
  'Elegoo',
  'Sunlu',
  'Overture',
  'Hatchbox',
  'eSUN',
  'Prusament',
  'Creality',
  'Inland',
  'Anycubic',
  'Flashforge',
  'Eryone',
  'MatterHackers',
  '3D-Fuel',
];

export const FILAMENT_PRESETS = [
  // Bambu Lab — PLA Basic
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Jade White', color: '#FFFFFF' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Black', color: '#000000' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Red', color: '#C12E1F' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Maroon Red', color: '#9D2235' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Orange', color: '#FF6A13' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Pumpkin Orange', color: '#FF9016' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Yellow', color: '#F4EE2A' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Sunflower Yellow', color: '#FEC600' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Bambu Green', color: '#00AE42' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Mistletoe Green', color: '#3F8E43' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Bright Green', color: '#BECF00' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Turquoise', color: '#00B1B7' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Cyan', color: '#0086D6' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Cobalt Blue', color: '#0056B8' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Blue', color: '#0A2989' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Blue Grey', color: '#5B6579' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Indigo Purple', color: '#482960' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Purple', color: '#5E43B7' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Magenta', color: '#EC008C' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Hot Pink', color: '#F5547C' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Pink', color: '#F55A74' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Light Gray', color: '#D1D3D5' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Silver', color: '#A6A9AA' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Gray', color: '#8E9089' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Dark Gray', color: '#545454' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Beige', color: '#F7E6DE' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Gold', color: '#E4BD68' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Bronze', color: '#847D48' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Brown', color: '#9D432C' },
  { brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Cocoa Brown', color: '#6F5034' },

  // Bambu Lab — PLA Matte
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Ivory White', color: '#F4F4EE' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Bone White', color: '#CBC6B8' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Charcoal', color: '#1E1E1E' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Ash Gray', color: '#9B9EA0' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Nardo Gray', color: '#757575' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Scarlet Red', color: '#DE4343' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Dark Red', color: '#BB3D43' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Mandarin Orange', color: '#F99963' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Lemon Yellow', color: '#F7D959' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Grass Green', color: '#61C680' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Dark Green', color: '#68724D' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Ice Blue', color: '#A3D8E1' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Sky Blue', color: '#56B7E6' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Marine Blue', color: '#0078BF' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Dark Blue', color: '#042F56' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Lilac Purple', color: '#AE96D4' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Plum', color: '#950051' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Sakura Pink', color: '#E8AFCF' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Desert Tan', color: '#E8DBB7' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Latte Brown', color: '#D3B7A7' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Caramel', color: '#AE835B' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Terracotta', color: '#B15533' },
  { brand: 'Bambu Lab', material: 'PLA Matte', colorName: 'Dark Brown', color: '#7D6556' },

  // Bambu Lab — PLA Silk
  { brand: 'Bambu Lab', material: 'PLA Silk', colorName: 'Gold', color: '#F4A925' },
  { brand: 'Bambu Lab', material: 'PLA Silk', colorName: 'Silver', color: '#C8C8C8' },
  { brand: 'Bambu Lab', material: 'PLA Silk', colorName: 'Copper', color: '#B87333' },
  { brand: 'Bambu Lab', material: 'PLA Silk', colorName: 'Candy Red', color: '#D02727' },
  { brand: 'Bambu Lab', material: 'PLA Silk', colorName: 'Blue', color: '#008BDA' },
  { brand: 'Bambu Lab', material: 'PLA Silk', colorName: 'Candy Green', color: '#018814' },
  { brand: 'Bambu Lab', material: 'PLA Silk', colorName: 'Purple', color: '#8671CB' },
  { brand: 'Bambu Lab', material: 'PLA Silk', colorName: 'Pink', color: '#F3B7D3' },
  { brand: 'Bambu Lab', material: 'PLA Silk', colorName: 'White', color: '#F2F2F2' },

  // Bambu Lab — PETG HF
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'White', color: '#FFFFFF' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Black', color: '#000000' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Gray', color: '#ADB1B2' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Dark Gray', color: '#515151' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Red', color: '#EB3A3A' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Orange', color: '#F75403' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Yellow', color: '#FFD00B' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Lime Green', color: '#6EE53C' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Green', color: '#26A648' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Forest Green', color: '#39541A' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Lake Blue', color: '#1F79E5' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Blue', color: '#002E96' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Cream', color: '#F9DFB9' },
  { brand: 'Bambu Lab', material: 'PETG HF', colorName: 'Peanut Brown', color: '#875718' },

  // Polymaker — PolyTerra / PolyLite PLA
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Cotton White', color: '#F2EFE9' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Charcoal Black', color: '#242526' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Fossil Grey', color: '#8B8D8E' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Lava Red', color: '#C83E37' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Sunrise Orange', color: '#EF7D31' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Savannah Yellow', color: '#F0C744' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Army Green', color: '#4E5D42' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Forest Green', color: '#2D6A4F' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Sapphire Blue', color: '#1E5AA8' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Pastel Ice', color: '#B7D7E8' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Lavender Purple', color: '#9D85C4' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Sakura Pink', color: '#F0B6C8' },
  { brand: 'Polymaker', material: 'PolyTerra PLA', colorName: 'Earth Brown', color: '#7F5539' },
  { brand: 'Polymaker', material: 'PolyLite PLA', colorName: 'Black', color: '#1A1A1A' },
  { brand: 'Polymaker', material: 'PolyLite PLA', colorName: 'White', color: '#FAFAFA' },
  { brand: 'Polymaker', material: 'PolyLite PLA', colorName: 'Red', color: '#C82027' },
  { brand: 'Polymaker', material: 'PolyLite PLA', colorName: 'Blue', color: '#1D4ED8' },
  { brand: 'Polymaker', material: 'PolyLite PETG', colorName: 'Black', color: '#1A1A1A' },
  { brand: 'Polymaker', material: 'PolyLite PETG', colorName: 'White', color: '#FAFAFA' },

  // Elegoo — PLA / Rapid PLA+
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Black', color: '#1C1C1C' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'White', color: '#F8F8F8' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Grey', color: '#8C9095' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Space Grey', color: '#585C63' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Red', color: '#CC2222' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Orange', color: '#F97316' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Yellow', color: '#FACC15' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Green', color: '#22A047' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Blue', color: '#1E56C5' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Sky Blue', color: '#5AC8FA' },
  { brand: 'Elegoo', material: 'Rapid PLA+', colorName: 'Beige', color: '#E5D5BE' },

  // Sunlu — PLA+
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Black', color: '#18181B' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'White', color: '#F9FAFB' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Grey', color: '#9CA3AF' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Red', color: '#DC2626' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Orange', color: '#EA580C' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Yellow', color: '#EAB308' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Green', color: '#16A34A' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Olive Green', color: '#556B2F' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Blue', color: '#2563EB' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Cyan', color: '#06B6D4' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Purple', color: '#7C3AED' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Pink', color: '#EC4899' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Silk Gold', color: '#D4AF37' },
  { brand: 'Sunlu', material: 'PLA+', colorName: 'Silk Silver', color: '#C0C0C0' },

  // Overture — PLA / PETG
  { brand: 'Overture', material: 'PLA', colorName: 'Black', color: '#191919' },
  { brand: 'Overture', material: 'PLA', colorName: 'White', color: '#F5F5F5' },
  { brand: 'Overture', material: 'PLA', colorName: 'Space Gray', color: '#6E7278' },
  { brand: 'Overture', material: 'PLA', colorName: 'Red', color: '#C62828' },
  { brand: 'Overture', material: 'PLA', colorName: 'Blue', color: '#1565C0' },
  { brand: 'Overture', material: 'PLA', colorName: 'Green', color: '#2E7D32' },
  { brand: 'Overture', material: 'PETG', colorName: 'Black', color: '#191919' },
  { brand: 'Overture', material: 'PETG', colorName: 'White', color: '#F5F5F5' },
  { brand: 'Overture', material: 'PETG', colorName: 'Space Gray', color: '#6E7278' },
  { brand: 'Overture', material: 'PETG', colorName: 'Digital Blue', color: '#0284C7' },
  { brand: 'Overture', material: 'PETG', colorName: 'Orange', color: '#F97316' },

  // Hatchbox — PLA
  { brand: 'Hatchbox', material: 'PLA', colorName: 'True Black', color: '#141414' },
  { brand: 'Hatchbox', material: 'PLA', colorName: 'True White', color: '#F7F7F7' },
  { brand: 'Hatchbox', material: 'PLA', colorName: 'Cool Gray', color: '#8D939B' },
  { brand: 'Hatchbox', material: 'PLA', colorName: 'True Red', color: '#C91D22' },
  { brand: 'Hatchbox', material: 'PLA', colorName: 'Orange', color: '#F56600' },
  { brand: 'Hatchbox', material: 'PLA', colorName: 'Yellow', color: '#F2C900' },
  { brand: 'Hatchbox', material: 'PLA', colorName: 'True Green', color: '#1E824C' },
  { brand: 'Hatchbox', material: 'PLA', colorName: 'True Blue', color: '#1B4F9C' },
  { brand: 'Hatchbox', material: 'PLA', colorName: 'Wood', color: '#C29B6E' },
  { brand: 'Hatchbox', material: 'PLA', colorName: 'Copper', color: '#B87333' },
];

const BASIC_COLOR_NAMES = [
  { name: 'Black', rgb: [20, 20, 25] },
  { name: 'White', rgb: [248, 248, 248] },
  { name: 'Light Gray', rgb: [200, 204, 208] },
  { name: 'Gray', rgb: [128, 128, 128] },
  { name: 'Dark Gray', rgb: [75, 78, 82] },
  { name: 'Red', rgb: [215, 38, 38] },
  { name: 'Maroon', rgb: [135, 28, 42] },
  { name: 'Orange', rgb: [249, 115, 22] },
  { name: 'Yellow', rgb: [238, 192, 20] },
  { name: 'Gold', rgb: [212, 175, 55] },
  { name: 'Lime Green', rgb: [132, 204, 22] },
  { name: 'Green', rgb: [34, 170, 82] },
  { name: 'Forest Green', rgb: [45, 95, 55] },
  { name: 'Teal', rgb: [20, 184, 166] },
  { name: 'Cyan', rgb: [6, 182, 212] },
  { name: 'Sky Blue', rgb: [96, 180, 232] },
  { name: 'Blue', rgb: [37, 99, 235] },
  { name: 'Navy Blue', rgb: [24, 52, 118] },
  { name: 'Purple', rgb: [135, 65, 210] },
  { name: 'Lilac', rgb: [176, 148, 212] },
  { name: 'Magenta', rgb: [225, 20, 140] },
  { name: 'Pink', rgb: [236, 120, 165] },
  { name: 'Brown', rgb: [125, 74, 42] },
  { name: 'Tan', rgb: [205, 176, 138] },
  { name: 'Beige', rgb: [234, 220, 198] },
];

const parseHexRgb = (hex) => {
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

const rgbDistance = (a, b) => {
  if (!a || !b) return Infinity;
  const dr = a[0] - b[0];
  const dg = a[1] - b[1];
  const db = a[2] - b[2];
  return Math.sqrt(dr * dr + dg * dg + db * db);
};

export const normalizeHexColor = (hex, fallback = '#3b82f6') => {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(clean)) return `#${clean.toUpperCase()}`;
  if (/^[0-9a-f]{8}$/i.test(clean)) return `#${clean.slice(0, 6).toUpperCase()}`;
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`.toUpperCase();
  }
  return fallback;
};

/**
 * Format a filament spool label consistently across ComboBox, FileImportCard, and FilamentsTab.
 * Avoids duplicating brand if legacy `name` already starts with `brand`.
 */
export const formatFilamentLabel = (filament) => {
  if (!filament) return '';
  const brand = String(filament.brand || '').trim();
  const name = String(filament.name || '').trim();
  const colorName = String(filament.colorName || '').trim();

  let title = name;
  if (brand) {
    const alreadyPrefixed = name.toLowerCase().startsWith(brand.toLowerCase());
    title = alreadyPrefixed ? name : (name ? `${brand} ${name}` : brand);
  }
  return colorName ? `${title} (${colorName})` : title;
};

/**
 * Parse a slicer filament profile string (e.g. "Bambu PLA Matte @BBL A1", "Generic PLA @BBL X1C")
 * into a clean { brand, material } pair. Strips "Generic " so users who don't set brands get clean material names.
 */
export const parseSlicerFilamentProfile = (settingsName = '', fallbackType = 'PLA', vendorHint = '') => {
  const cleaned = String(settingsName || '')
    .replace(/\s*@.*$/, '')
    .replace(/^["']|["']$/g, '')
    .trim();

  const vendorClean = String(vendorHint || '').replace(/^["']|["']$/g, '').trim();
  const isGenericVendor = !vendorClean || /^generic$/i.test(vendorClean);

  if (!cleaned) {
    return {
      brand: isGenericVendor ? '' : vendorClean,
      material: String(fallbackType || 'PLA').toUpperCase(),
    };
  }

  // Strip leading "Generic "
  if (/^generic\b/i.test(cleaned)) {
    const mat = cleaned.replace(/^generic\s*/i, '').trim() || String(fallbackType || 'PLA').toUpperCase();
    return { brand: '', material: mat };
  }

  // Detect known brand prefixes
  const brandPatterns = [
    { brand: 'Bambu Lab', regex: /^bambu(?:\s+lab)?\s+/i },
    { brand: 'Polymaker', regex: /^polymaker\s+/i },
    { brand: 'Elegoo', regex: /^elegoo\s+/i },
    { brand: 'Sunlu', regex: /^sunlu\s+/i },
    { brand: 'Overture', regex: /^overture\s+/i },
    { brand: 'Hatchbox', regex: /^hatchbox\s+/i },
    { brand: 'eSUN', regex: /^esun\s+/i },
    { brand: 'Prusament', regex: /^prusament\s+/i },
    { brand: 'Creality', regex: /^creality\s+/i },
    { brand: 'Inland', regex: /^inland\s+/i },
    { brand: 'Anycubic', regex: /^anycubic\s+/i },
    { brand: 'Flashforge', regex: /^flashforge\s+/i },
    { brand: 'Eryone', regex: /^eryone\s+/i },
    { brand: 'MatterHackers', regex: /^matterhackers\s+/i },
    { brand: '3D-Fuel', regex: /^3d[-\s]?fuel\s+/i },
  ];

  for (const bp of brandPatterns) {
    if (bp.regex.test(cleaned)) {
      const rest = cleaned.replace(bp.regex, '').trim();
      return {
        brand: bp.brand,
        material: rest || String(fallbackType || 'PLA').toUpperCase(),
      };
    }
  }

  // Check explicit vendor hint if provided by Bambu project_settings.config
  if (!isGenericVendor) {
    const vendorRegex = new RegExp(`^${vendorClean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+`, 'i');
    return {
      brand: vendorClean,
      material: cleaned.replace(vendorRegex, '').trim() || cleaned,
    };
  }

  return { brand: '', material: cleaned };
};

/**
 * Find the closest official filament preset matching a hex color (optionally prioritizing brand/material).
 */
export const findClosestPresetByHex = (hex, { brand = '', material = '' } = {}) => {
  const targetRgb = parseHexRgb(hex);
  if (!targetRgb) return null;

  const brandLower = brand.toLowerCase();
  const matLower = material.toLowerCase();

  let bestPreset = null;
  let bestEffectiveDist = Infinity;
  let bestRawDist = Infinity;

  for (const preset of FILAMENT_PRESETS) {
    const pRgb = parseHexRgb(preset.color);
    const rawDist = rgbDistance(targetRgb, pRgb);
    let penalty = 0;

    if (brandLower && preset.brand.toLowerCase() !== brandLower) {
      penalty += 22;
    }
    if (matLower && !preset.material.toLowerCase().includes(matLower) && !matLower.includes(preset.material.toLowerCase())) {
      penalty += 15;
    }

    const effectiveDist = rawDist + penalty;
    if (effectiveDist < bestEffectiveDist) {
      bestEffectiveDist = effectiveDist;
      bestRawDist = rawDist;
      bestPreset = preset;
    }
  }

  return bestPreset && bestRawDist <= 42 ? { preset: bestPreset, distance: bestRawDist } : null;
};

/**
 * Guess a human-friendly color name from a hex code (uses exact official preset name when very close,
 * otherwise falls back to a clean basic color name).
 */
export const guessColorName = (hex, { brand = '', material = '' } = {}) => {
  const presetMatch = findClosestPresetByHex(hex, { brand, material });
  if (presetMatch && presetMatch.distance <= 32) {
    return presetMatch.preset.colorName;
  }

  const rgb = parseHexRgb(hex);
  if (!rgb) return '';

  let best = '';
  let bestDist = Infinity;
  for (const entry of BASIC_COLOR_NAMES) {
    const d = rgbDistance(rgb, entry.rgb);
    if (d < bestDist) {
      bestDist = d;
      best = entry.name;
    }
  }
  return bestDist < 130 ? best : '';
};

/**
 * Compute smart pre-filled fields for adding a detected 3MF filament to library.filaments.
 */
export const suggestFilamentDefaults = (detected = {}, libraryFilaments = []) => {
  const { brand, material } = parseSlicerFilamentProfile(
    detected.settingsName,
    detected.type || 'PLA',
    detected.vendor
  );
  const color = normalizeHexColor(detected.color, '#3b82f6');
  const presetHit = findClosestPresetByHex(color, { brand, material });
  const colorName = guessColorName(color, { brand, material });

  // Smart price default:
  // 1) User's own average spool price for the same material type (best for Generic profile users)
  // 2) Slicer filament_cost if present and > 0
  // 3) User's overall average spool price, else $20
  const baseType = String(detected.type || material || 'PLA').toUpperCase().split(/\s+/)[0];
  const validSpools = (libraryFilaments || []).filter(f => (parseFloat(f.price) || 0) > 0);
  const sameTypeSpools = validSpools.filter(f =>
    String(f.name || '').toUpperCase().includes(baseType)
  );

  let defaultPrice = 20;
  if (sameTypeSpools.length > 0) {
    const avg = sameTypeSpools.reduce((sum, f) => sum + (parseFloat(f.price) || 0), 0) / sameTypeSpools.length;
    defaultPrice = Math.round(avg * 100) / 100;
  } else if (parseFloat(detected.cost) > 0) {
    defaultPrice = Math.round(parseFloat(detected.cost) * 100) / 100;
  } else if (validSpools.length > 0) {
    const avg = validSpools.reduce((sum, f) => sum + (parseFloat(f.price) || 0), 0) / validSpools.length;
    defaultPrice = Math.round(avg * 100) / 100;
  }

  return {
    brand,
    name: material,
    colorName,
    color,
    price: String(defaultPrice),
    grams: 1000,
    suggestedPreset: presetHit?.preset || null,
  };
};

/**
 * Filter built-in presets by search text (matches brand, material, or color name).
 */
export const searchFilamentPresets = (query = '', limit = 30) => {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return FILAMENT_PRESETS.slice(0, limit);
  const tokens = q.split(/\s+/).filter(Boolean);
  return FILAMENT_PRESETS.filter((p) => {
    const hay = `${p.brand} ${p.material} ${p.colorName}`.toLowerCase();
    return tokens.every(t => hay.includes(t));
  }).slice(0, limit);
};
