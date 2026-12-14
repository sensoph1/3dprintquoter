/**
 * Parse CSV or TSV text into a 2D array of cell strings, respecting quoted cells
 * (including multi-line headers like `"price Hourly markup\n"` from Google Sheets).
 */
export const parseDelimitedText = (text) => {
  if (!text || !text.trim()) return [];
  if (text.includes('\t') || text.includes(',')) {
    const delimiter = text.includes('\t') ? '\t' : ',';
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];

      if (ch === '"') {
        if (inQuotes && next === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        row.push(cell.trim());
        cell = '';
      } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
        if (ch === '\r' && next === '\n') i++;
        row.push(cell.trim());
        if (row.some(c => c !== '')) {
          rows.push(row);
        }
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }

    row.push(cell.trim());
    if (row.some(c => c !== '')) {
      rows.push(row);
    }

    return rows;
  }

  // Fallback for space-aligned pasted tables (2+ consecutive spaces)
  return text
    .split(/\r?\n/)
    .map(line => {
      const hasLeadingGap = /^\s{2,}/.test(line);
      const cells = line.trim().split(/\s{2,}/).map(c => c.trim());
      return hasLeadingGap ? ['', ...cells] : cells;
    })
    .filter(row => row.some(c => c !== ''));
};

/**
 * Parse currency / numeric strings like "$ 13.76", "$110.00", "1,000", "3.00", "40".
 */
export const parseNum = (val) => {
  if (val === undefined || val === null) return null;
  const cleaned = String(val).replace(/[$,%\s,]/g, '');
  if (!cleaned) return null;
  const num = parseFloat(cleaned);
  return isNaN(num) ? null : num;
};

const normalizeHeader = (h) =>
  String(h || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const HEADER_ALIASES = {
  name: ['item', 'item name', 'name', 'part', 'part name', 'product'],
  variant: ['variant / colorway', 'variant', 'colorway', 'color', 'finish'],
  category: ['category', 'section', 'group', 'type'],
  subcategory: ['subcategory', 'sub-category', 'collection', 'series', 'lineup'],
  size: ['size / weight', 'size', 'scale'],
  seasonal: ['holiday / seasonal', 'seasonal', 'holiday'],
  qty: ['qty on hand', 'quantity on hand', 'stock', 'stock qty', 'stock count', 'qty', 'qty in stock', 'quantity', 'on hand', 'in stock', 'count', 'inventory', 'available', 'units', '#'],
  amountOnPlate: ['amount on plate', 'per plate', 'plate qty', 'batch qty'],
  hours: ['print hours', 'hours', 'print time', 'time'],
  grams: ['total filament used', 'filament (g)', 'filament', 'grams', 'weight'],
  ppHours: ['pp hours', 'post processing', 'labor hours', 'pp'],
  extraCosts: ['add. mats', 'add mats', 'extra', 'extra costs', 'consumables'],
  costPerItem: ['total cost per item', 'cost per item', 'unit cost', 'cost'],
  sellingPrice: ['target price ($)', 'target price', 'price i will sell at', 'selling price', 'landed price', 'sell price', 'retail price ($)', 'retail price', 'price'],
  fallbackPrice: ['greater of the two', 'price by print hours', 'price i sold it for last year'],
  notes: ['notes', 'note', 'description'],
};

const findHeaderMap = (headerRow) => {
  const normalized = headerRow.map(normalizeHeader);
  const map = {};
  Object.entries(HEADER_ALIASES).forEach(([field, aliases]) => {
    for (const alias of aliases) {
      const idx = normalized.findIndex(h => h === alias);
      if (idx !== -1) {
        map[field] = idx;
        break;
      }
    }
  });
  return map;
};

const looksLikeHeaderRow = (row) => {
  const map = findHeaderMap(row);
  return map.name !== undefined && (
    map.sellingPrice !== undefined ||
    map.costPerItem !== undefined ||
    map.hours !== undefined ||
    map.qty !== undefined ||
    map.grams !== undefined
  );
};

export const IMPORT_COLUMN_OPTIONS = [
  { key: 'name', label: 'Item Name', required: true },
  { key: 'category', label: 'Category' },
  { key: 'qty', label: 'Stock Qty' },
  { key: 'sellingPrice', label: 'Selling Price' },
  { key: 'costPerItem', label: 'Cost Per Item' },
  { key: 'hours', label: 'Print Hours' },
  { key: 'grams', label: 'Filament (g)' },
  { key: 'ppHours', label: 'PP Hours' },
  { key: 'extraCosts', label: 'Extra Mat. ($)' },
  { key: 'notes', label: 'Notes' },
];

const buildParsedItem = (rawFields, defaultQty) => {
  const baseName = (rawFields.name || '').trim();
  if (!baseName) return null;

  const variant = (rawFields.variant || '').trim();
  const name = variant ? `${baseName} - ${variant}` : baseName;

  const sellingPrice = rawFields.sellingPrice ?? rawFields.fallbackPrice ?? 0;
  const costPerItem = rawFields.costPerItem ?? 0;
  const qty = rawFields.qty !== undefined && rawFields.qty !== null
    ? Math.max(0, Math.round(rawFields.qty))
    : Math.max(0, parseInt(defaultQty) || 0);

  const extraNoteParts = [];
  if (rawFields.subcategory && rawFields.subcategory.trim()) {
    extraNoteParts.push(rawFields.subcategory.trim());
  }
  if (rawFields.size && rawFields.size.trim()) {
    extraNoteParts.push(rawFields.size.trim());
  }
  if (rawFields.seasonal && /^yes|true|y$/i.test(rawFields.seasonal.trim())) {
    extraNoteParts.push('Seasonal');
  }
  if (rawFields.notes && rawFields.notes.trim()) {
    extraNoteParts.push(rawFields.notes.trim());
  }

  const hasPrintSpecs = (
    rawFields.hours !== null && rawFields.hours !== undefined ||
    rawFields.grams !== null && rawFields.grams !== undefined ||
    rawFields.ppHours !== null && rawFields.ppHours !== undefined ||
    rawFields.extraCosts !== null && rawFields.extraCosts !== undefined ||
    rawFields.amountOnPlate !== null && rawFields.amountOnPlate !== undefined
  );

  return {
    name,
    category: (rawFields.category || '').trim(),
    qty,
    sellingPrice,
    costPerItem,
    size: (rawFields.size || '').trim(),
    notes: extraNoteParts.join(' | '),
    hasPrintSpecs,
    specs: {
      amountOnPlate: Math.max(1, Math.round(rawFields.amountOnPlate ?? 1)),
      hours: rawFields.hours ?? 0,
      grams: rawFields.grams ?? 0,
      laborMinutes: Math.round((rawFields.ppHours ?? 0) * 60),
      extraCosts: rawFields.extraCosts ?? 0,
    },
  };
};

/**
 * Parse inventory rows using either header auto-detection (including Google Sheets
 * section-header layout) or user-selected checkbox columns.
 */
export const parseInventoryImport = (text, { mode = 'auto', selectedColumns = [], defaultQty = 1 } = {}) => {
  const rows = parseDelimitedText(text);
  if (rows.length === 0) return { items: [], detectedMode: mode, headerDetected: false };

  const headerDetected = looksLikeHeaderRow(rows[0]);
  const useHeaders = mode === 'auto' && headerDetected;

  if (useHeaders) {
    const headerRow = rows[0];
    const map = findHeaderMap(headerRow);
    const dataRows = rows.slice(1);
    const items = [];
    let currentCategory = '';

    // Detect if Google Sheet had a section category in col 0 while header started at col 0 ("ITEM")
    const hasLeadingCategoryShift =
      map.name === 0 &&
      map.category === undefined &&
      dataRows.some(r => r.length > headerRow.length || (
        map.amountOnPlate !== undefined &&
        parseNum(r[map.amountOnPlate]) === null &&
        parseNum(r[map.amountOnPlate + 1]) !== null
      ));

    const offset = hasLeadingCategoryShift ? 1 : 0;

    for (const row of dataRows) {
      const rowOffset =
        offset === 0 &&
        headerRow[0] !== '' &&
        row[0] === '' &&
        row.length > headerRow.length
          ? 1
          : offset;

      const getVal = (idx) => (idx !== undefined ? row[idx + rowOffset] : undefined);

      if (hasLeadingCategoryShift && row[0]) {
        currentCategory = row[0];
      } else if (map.category !== undefined && getVal(map.category)) {
        currentCategory = getVal(map.category);
      }

      const name = getVal(map.name);
      if (!name) continue;

      const parsed = buildParsedItem({
        name,
        variant: getVal(map.variant),
        category: currentCategory,
        subcategory: getVal(map.subcategory),
        size: getVal(map.size),
        seasonal: getVal(map.seasonal),
        qty: parseNum(getVal(map.qty)),
        sellingPrice: parseNum(getVal(map.sellingPrice)),
        fallbackPrice: parseNum(getVal(map.fallbackPrice)),
        costPerItem: parseNum(getVal(map.costPerItem)),
        amountOnPlate: parseNum(getVal(map.amountOnPlate)),
        hours: parseNum(getVal(map.hours)),
        grams: parseNum(getVal(map.grams)),
        ppHours: parseNum(getVal(map.ppHours)),
        extraCosts: parseNum(getVal(map.extraCosts)),
        notes: getVal(map.notes),
      }, defaultQty);

      if (parsed) items.push(parsed);
    }

    // Disambiguate duplicate name+variant entries that differ by size
    const nameCounts = items.reduce((acc, item) => {
      const key = item.name.toLowerCase();
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    const finalItems = items.map(item => {
      const { size, ...rest } = item;
      if (nameCounts[item.name.toLowerCase()] > 1 && size) {
        return { ...rest, name: `${item.name} (${size})` };
      }
      return rest;
    });

    return { items: finalItems, detectedMode: 'auto', headerDetected: true };
  }

  // Custom checkbox column order mode (skip row 0 if user accidentally pasted a header)
  const startIdx = headerDetected ? 1 : 0;
  const cols = selectedColumns.length > 0 ? selectedColumns : ['name'];
  const items = [];

  for (let i = startIdx; i < rows.length; i++) {
    const row = rows[i];
    const raw = {};
    cols.forEach((colKey, idx) => {
      const val = row[idx];
      if (colKey === 'name' || colKey === 'category' || colKey === 'notes') {
        raw[colKey] = val || '';
      } else {
        raw[colKey] = parseNum(val);
      }
    });
    const parsed = buildParsedItem(raw, defaultQty);
    if (parsed) items.push(parsed);
  }

  return { items, detectedMode: 'custom', headerDetected };
};
