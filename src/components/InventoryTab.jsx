import React, { useState, useRef } from 'react';
import {
  Minus, Plus, Trash2, Box, AlertTriangle, RefreshCw,
  Upload, Check, X, Calculator
} from 'lucide-react';
import generateUniqueId from '../utils/idGenerator';
import {
  IMPORT_COLUMN_OPTIONS,
  parseInventoryImport
} from '../utils/inventoryImport';

const InventoryTab = ({ library, saveToDisk, handleReEvaluate }) => {
  const printedParts = library.printedParts || [];
  const categories = library.categories || [];
  const defaultFilamentId = library.filaments?.[0]?.id || 1;
  const defaultPrinterId = library.printers?.[0]?.id || 1;

  // Quick Add state
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickItem, setQuickItem] = useState({
    name: '',
    category: '',
    qty: '1',
    sellingPrice: '',
    costPerItem: ''
  });

  // Bulk Import state
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [importMode, setImportMode] = useState('auto');
  const [selectedColumns, setSelectedColumns] = useState([
    'name', 'category', 'qty', 'sellingPrice', 'costPerItem'
  ]);
  const [defaultQty, setDefaultQty] = useState(1);
  const [bulkText, setBulkText] = useState('');
  const [previewItems, setPreviewItems] = useState([]);
  const [headerDetected, setHeaderDetected] = useState(false);
  const csvFileRef = useRef(null);

  const updatePartQty = (id, delta) => {
    const newParts = printedParts.map(p =>
      p.id === id ? { ...p, qty: Math.max(0, (p.qty || 0) + delta) } : p
    );
    saveToDisk({ ...library, printedParts: newParts });
  };

  const setPartQty = (id, rawVal) => {
    const parsed = Math.max(0, parseInt(rawVal) || 0);
    const newParts = printedParts.map(p =>
      p.id === id ? { ...p, qty: parsed } : p
    );
    saveToDisk({ ...library, printedParts: newParts });
  };

  const setPartCategory = (id, value) => {
    let nextCategory = value;
    if (value === '__new__') {
      const entered = window.prompt('Enter new category name:');
      if (!entered || !entered.trim()) return;
      nextCategory = entered.trim();
    }

    const newParts = printedParts.map(p => {
      if (p.id !== id) return p;
      return {
        ...p,
        category: nextCategory,
        ...(p.details ? { details: { ...p.details, category: nextCategory } } : {}),
      };
    });

    saveToDisk({
      ...library,
      printedParts: newParts,
      categories: mergeCategories(categories, nextCategory ? [nextCategory] : []),
    });
  };

  const deletePart = (id) => {
    if (window.confirm("Remove this item from inventory?")) {
      saveToDisk({ ...library, printedParts: printedParts.filter(p => p.id !== id) });
    }
  };

  const mergeCategories = (existingCats, incomingCats) => {
    const merged = [...existingCats];
    incomingCats.forEach(cat => {
      const trimmed = (cat || '').trim();
      if (trimmed && !merged.some(c => c.toLowerCase() === trimmed.toLowerCase())) {
        merged.push(trimmed);
      }
    });
    return merged;
  };

  const buildDetailsFromSpecs = (item) => {
    if (!item.hasPrintSpecs) return undefined;
    const plateQty = Math.max(1, item.specs.amountOnPlate || 1);
    const plateHours = item.specs.hours || 0;
    const plateGrams = item.specs.grams || 0;
    return {
      name: item.name,
      category: item.category || '',
      qty: plateQty,
      hours: plateHours,
      laborMinutes: item.specs.laborMinutes || 0,
      extraCosts: item.specs.extraCosts || 0,
      extras: [],
      infill: '15%',
      walls: '3',
      layerHeight: '0.2mm',
      notes: item.notes || '',
      materials: [{ filamentId: defaultFilamentId, grams: plateGrams }],
      plates: [{ name: 'Plate 1', hours: plateHours, materials: [{ filamentId: defaultFilamentId, grams: plateGrams }] }],
      selectedPrinterId: defaultPrinterId,
      overrideShopHourlyRate: library.shopHourlyRate ?? 2,
      materialCostMultiplier: 2,
      profitMargin: 20,
      rounding: library.rounding ?? 1,
      requestId: null,
      landedPrice: item.sellingPrice || null,
    };
  };

  const handleQuickAdd = (e) => {
    e.preventDefault();
    const trimmedName = quickItem.name.trim();
    if (!trimmedName) return;

    const qty = Math.max(0, parseInt(quickItem.qty) || 0);
    const sellingPrice = Math.max(0, parseFloat(quickItem.sellingPrice) || 0);
    const costPerItem = Math.max(0, parseFloat(quickItem.costPerItem) || 0);
    const category = quickItem.category.trim();

    const existingIdx = printedParts.findIndex(
      p => p.name.toLowerCase() === trimmedName.toLowerCase()
    );

    const newParts = [...printedParts];
    if (existingIdx > -1) {
      newParts[existingIdx] = {
        ...newParts[existingIdx],
        qty: (newParts[existingIdx].qty || 0) + qty,
        ...(sellingPrice > 0 ? { sellingPrice, unitPrice: sellingPrice } : {}),
        ...(costPerItem > 0 ? { costPerItem } : {}),
        ...(category && !newParts[existingIdx].category ? { category } : {}),
      };
    } else {
      newParts.push({
        id: generateUniqueId(),
        name: trimmedName,
        category,
        qty,
        sellingPrice,
        unitPrice: sellingPrice,
        costPerItem,
      });
    }

    saveToDisk({
      ...library,
      printedParts: newParts,
      categories: mergeCategories(categories, [category]),
    });

    setQuickItem({ name: '', category: '', qty: '1', sellingPrice: '', costPerItem: '' });
    setShowQuickAdd(false);
  };

  const runImportParse = (text, mode = importMode, cols = selectedColumns, defQty = defaultQty) => {
    const result = parseInventoryImport(text, {
      mode,
      selectedColumns: cols,
      defaultQty: defQty,
    });
    setPreviewItems(result.items);
    setHeaderDetected(result.headerDetected);
  };

  const handleBulkTextChange = (val) => {
    setBulkText(val);
    runImportParse(val);
  };

  const handleModeChange = (mode) => {
    setImportMode(mode);
    runImportParse(bulkText, mode, selectedColumns, defaultQty);
  };

  const toggleColumn = (key) => {
    if (key === 'name') return;
    const updated = selectedColumns.includes(key)
      ? selectedColumns.filter(k => k !== key)
      : IMPORT_COLUMN_OPTIONS.filter(opt => opt.key === key || selectedColumns.includes(opt.key)).map(opt => opt.key);
    setSelectedColumns(updated);
    runImportParse(bulkText, importMode, updated, defaultQty);
  };

  const handleDefaultQtyChange = (val) => {
    const qty = Math.max(0, parseInt(val) || 0);
    setDefaultQty(qty);
    runImportParse(bulkText, importMode, selectedColumns, qty);
  };

  const handleCsvUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const content = String(evt.target?.result || '');
      setBulkText(content);
      runImportParse(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const updatePreviewItem = (idx, field, val) => {
    setPreviewItems(prev => prev.map((item, i) => (i === idx ? { ...item, [field]: val } : item)));
  };

  const removePreviewItem = (idx) => {
    setPreviewItems(prev => prev.filter((_, i) => i !== idx));
  };

  const handleConfirmBulkImport = () => {
    if (previewItems.length === 0) return;

    const newParts = [...printedParts];
    const incomingCategories = [];
    const baseId = generateUniqueId();

    previewItems.forEach((item, idx) => {
      const trimmedName = item.name.trim();
      if (!trimmedName) return;
      if (item.category) incomingCategories.push(item.category);

      const qty = Math.max(0, parseInt(item.qty) || 0);
      const sellingPrice = Math.max(0, parseFloat(item.sellingPrice) || 0);
      const costPerItem = Math.max(0, parseFloat(item.costPerItem) || 0);
      const details = buildDetailsFromSpecs(item);

      const existingIdx = newParts.findIndex(
        p => p.name.toLowerCase() === trimmedName.toLowerCase()
      );

      if (existingIdx > -1) {
        newParts[existingIdx] = {
          ...newParts[existingIdx],
          qty: (newParts[existingIdx].qty || 0) + qty,
          ...(sellingPrice > 0 ? { sellingPrice, unitPrice: sellingPrice } : {}),
          ...(costPerItem > 0 ? { costPerItem } : {}),
          ...(item.category && !newParts[existingIdx].category ? { category: item.category } : {}),
          ...(details && !newParts[existingIdx].details ? { details } : {}),
        };
      } else {
        newParts.push({
          id: baseId + idx,
          name: trimmedName,
          category: item.category || '',
          qty,
          sellingPrice,
          unitPrice: sellingPrice,
          costPerItem,
          ...(details ? { details } : {}),
        });
      }
    });

    saveToDisk({
      ...library,
      printedParts: newParts,
      categories: mergeCategories(categories, incomingCategories),
    });

    setBulkText('');
    setPreviewItems([]);
    setShowBulkImport(false);
  };

  const categoryThresholds = library.categoryThresholds || {};

  const getThreshold = (part) => {
    if (part.category && categoryThresholds[part.category] !== undefined) {
      return categoryThresholds[part.category];
    }
    return 3; // default
  };

  const isLowStock = (part) => part.qty <= getThreshold(part);

  const isCritical = (part) => part.qty === 0;

  const lowStockParts = printedParts.filter(p => isLowStock(p));
  const lowStockConsumables = (library.inventory || []).filter(i => i.qty < (i.lowStockThreshold || 10));
  const totalLowStock = lowStockParts.length + lowStockConsumables.length;

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">

      {/* HEADER */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tight text-slate-800 flex items-center gap-3">
            <Box className="text-blue-600" size={28} /> Inventory
          </h2>
          <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Finished products ready for sale</p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setShowQuickAdd(!showQuickAdd);
              if (!showQuickAdd) setShowBulkImport(false);
            }}
            className={`px-4 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all ${
              showQuickAdd ? 'bg-slate-900 text-white shadow-md' : 'bg-blue-50 text-blue-600 hover:bg-blue-100'
            }`}
          >
            <Plus size={14} /> Quick Add
          </button>
          <button
            type="button"
            onClick={() => {
              setShowBulkImport(!showBulkImport);
              if (!showBulkImport) setShowQuickAdd(false);
            }}
            className={`px-4 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all ${
              showBulkImport ? 'bg-slate-900 text-white shadow-md' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Upload size={14} /> Bulk Import
          </button>
        </div>
      </div>

      {/* QUICK ADD PANEL */}
      {showQuickAdd && (
        <form onSubmit={handleQuickAdd} className="bg-slate-50 rounded-[2rem] p-6 border border-slate-100 space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-xs font-black uppercase tracking-widest text-blue-600 flex items-center gap-2">
              <Plus size={14} /> Quick Add Finished Item
            </h3>
            <button type="button" onClick={() => setShowQuickAdd(false)} className="text-slate-400 hover:text-slate-600">
              <X size={16} />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="lg:col-span-2">
              <label>Item Name</label>
              <input
                type="text"
                required
                placeholder="e.g. Robo Turtle"
                value={quickItem.name}
                onChange={(e) => setQuickItem({ ...quickItem, name: e.target.value })}
                className="w-full shadow-sm"
              />
            </div>
            <div>
              <label>Category</label>
              <input
                type="text"
                list="inventory-categories-list"
                placeholder="e.g. Larger prints"
                value={quickItem.category}
                onChange={(e) => setQuickItem({ ...quickItem, category: e.target.value })}
                className="w-full shadow-sm"
              />
              <datalist id="inventory-categories-list">
                {categories.map((cat, idx) => (
                  <option key={idx} value={cat} />
                ))}
              </datalist>
            </div>
            <div>
              <label>Stock Qty</label>
              <input
                type="number"
                min="0"
                value={quickItem.qty}
                onChange={(e) => setQuickItem({ ...quickItem, qty: e.target.value })}
                className="w-full shadow-sm"
              />
            </div>
            <div>
              <label>Selling Price ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={quickItem.sellingPrice}
                onChange={(e) => setQuickItem({ ...quickItem, sellingPrice: e.target.value })}
                className="w-full shadow-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
            <div>
              <label>Cost Per Item ($ optional)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={quickItem.costPerItem}
                onChange={(e) => setQuickItem({ ...quickItem, costPerItem: e.target.value })}
                className="w-full shadow-sm"
              />
            </div>
            <div className="lg:col-span-4 flex justify-end">
              <button
                type="submit"
                className="px-6 py-3 bg-slate-900 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-black transition-all flex items-center gap-2"
              >
                <Check size={14} /> Add to Inventory
              </button>
            </div>
          </div>
        </form>
      )}

      {/* BULK IMPORT PANEL */}
      {showBulkImport && (
        <div className="bg-slate-50 rounded-[2rem] p-6 border border-slate-100 space-y-5">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h3 className="text-xs font-black uppercase tracking-widest text-blue-600 flex items-center gap-2">
                <Upload size={14} /> Bulk Import Inventory (Google Sheets / CSV)
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Paste rows directly from your Google Sheet or upload a CSV file.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={csvFileRef}
                type="file"
                accept=".csv,.tsv,.txt"
                onChange={handleCsvUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => csvFileRef.current?.click()}
                className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
              >
                Upload .csv
              </button>
              <button type="button" onClick={() => setShowBulkImport(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Import Mode + Default Qty */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="inline-flex bg-white p-1 rounded-full border border-slate-200 shadow-sm">
              <button
                type="button"
                onClick={() => handleModeChange('auto')}
                className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider transition-all ${
                  importMode === 'auto' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Auto-Detect Headers
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('custom')}
                className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider transition-all ${
                  importMode === 'custom' ? 'bg-blue-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Custom Columns (Checkboxes)
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Default Stock Qty (if omitted):
              </span>
              <input
                type="number"
                min="0"
                value={defaultQty}
                onChange={(e) => handleDefaultQtyChange(e.target.value)}
                className="w-20 text-center font-bold"
              />
            </div>
          </div>

          {/* Column Checkboxes (shown in Custom mode, or when Auto mode has no header row) */}
          {(importMode === 'custom' || (bulkText.trim() && !headerDetected)) && (
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
              <div className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                Check which columns your pasted data contains (in order):
              </div>
              <div className="flex flex-wrap gap-2">
                {IMPORT_COLUMN_OPTIONS.map((opt) => {
                  const checked = selectedColumns.includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={opt.required}
                      onClick={() => toggleColumn(opt.key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-1.5 ${
                        checked
                          ? 'bg-blue-50 border-blue-200 text-blue-700'
                          : 'bg-slate-50 border-slate-200 text-slate-400 hover:text-slate-600'
                      } ${opt.required ? 'opacity-80 cursor-default' : 'cursor-pointer'}`}
                    >
                      <span className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[10px] ${
                        checked ? 'bg-blue-600 text-white' : 'bg-white border border-slate-300'
                      }`}>
                        {checked && '✓'}
                      </span>
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <div className="text-[11px] text-slate-500">
                Column order:{' '}
                <span className="font-bold text-slate-700">
                  {IMPORT_COLUMN_OPTIONS.filter(o => selectedColumns.includes(o.key)).map(o => o.label).join(' → ')}
                </span>
              </div>
            </div>
          )}

          {importMode === 'auto' && bulkText.trim() && headerDetected && (
            <div className="text-xs font-bold text-green-700 bg-green-50 border border-green-200 px-4 py-2.5 rounded-xl">
              Header row detected — automatically mapped columns (including category grouping & print specs).
            </div>
          )}

          {/* Paste Area */}
          <div>
            <textarea
              rows="5"
              value={bulkText}
              onChange={(e) => handleBulkTextChange(e.target.value)}
              placeholder={
                importMode === 'auto'
                  ? 'Paste rows (including the header row) straight from Google Sheets or CSV...'
                  : 'Paste comma- or tab-separated rows matching your checked columns above...'
              }
              className="w-full bg-white border border-slate-200 rounded-2xl p-4 text-xs font-mono focus:ring-2 focus:ring-blue-500 outline-none shadow-sm"
            />
          </div>

          {/* Editable Preview Table */}
          {previewItems.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-xs font-black uppercase tracking-wider text-slate-600">
                  Preview ({previewItems.length} {previewItems.length === 1 ? 'item' : 'items'}) — adjust Stock Qty before importing
                </span>
                <button
                  type="button"
                  onClick={handleConfirmBulkImport}
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-blue-700 transition-all flex items-center gap-2 shadow-sm"
                >
                  <Check size={14} /> Import {previewItems.length} {previewItems.length === 1 ? 'Item' : 'Items'}
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[10px] text-slate-400 uppercase font-black border-b border-slate-100">
                      <th className="pb-2 pr-3">Item Name</th>
                      <th className="pb-2 pr-3">Category</th>
                      <th className="pb-2 pr-3 text-center">Stock Qty</th>
                      <th className="pb-2 pr-3 text-center">Selling Price</th>
                      <th className="pb-2 pr-3 text-center">Cost</th>
                      <th className="pb-2 pr-3">Details</th>
                      <th className="pb-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewItems.map((item, idx) => {
                      const exists = printedParts.some(p => p.name.toLowerCase() === item.name.trim().toLowerCase());
                      return (
                        <tr key={idx} className="border-b border-slate-100 last:border-b-0">
                          <td className="py-2 pr-3">
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) => updatePreviewItem(idx, 'name', e.target.value)}
                              className="w-full font-bold text-xs"
                            />
                          </td>
                          <td className="py-2 pr-3">
                            <input
                              type="text"
                              value={item.category}
                              onChange={(e) => updatePreviewItem(idx, 'category', e.target.value)}
                              placeholder="—"
                              className="w-full text-xs"
                            />
                          </td>
                          <td className="py-2 pr-3 text-center">
                            <input
                              type="number"
                              min="0"
                              value={item.qty}
                              onChange={(e) => updatePreviewItem(idx, 'qty', parseInt(e.target.value) || 0)}
                              className="w-20 text-center font-bold text-xs"
                            />
                          </td>
                          <td className="py-2 pr-3 text-center">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.sellingPrice}
                              onChange={(e) => updatePreviewItem(idx, 'sellingPrice', parseFloat(e.target.value) || 0)}
                              className="w-24 text-center font-bold text-xs text-blue-600"
                            />
                          </td>
                          <td className="py-2 pr-3 text-center">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={item.costPerItem}
                              onChange={(e) => updatePreviewItem(idx, 'costPerItem', parseFloat(e.target.value) || 0)}
                              className="w-24 text-center text-xs"
                            />
                          </td>
                          <td className="py-2 pr-3">
                            <div className="flex flex-wrap gap-1">
                              {item.hasPrintSpecs && (
                                <span className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded-full text-[10px] font-bold">
                                  Specs
                                </span>
                              )}
                              {exists && (
                                <span className="px-2 py-0.5 bg-amber-50 text-amber-700 rounded-full text-[10px] font-bold">
                                  +Qty to existing
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              onClick={() => removePreviewItem(idx)}
                              className="p-1.5 text-slate-400 hover:text-red-500 rounded-lg"
                            >
                              <X size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* LOW STOCK ALERT BANNER */}
      {totalLowStock > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="text-amber-500 flex-shrink-0 mt-0.5" size={18} />
          <div>
            <div className="font-black text-amber-800 text-sm uppercase tracking-wide">Low Stock Alert</div>
            <div className="text-sm text-amber-700 mt-1 space-y-0.5">
              {lowStockParts.map(p => (
                <div key={p.id}>
                  <span className={`font-bold ${isCritical(p) ? 'text-red-600' : ''}`}>
                    {p.name}
                  </span>
                  {' — '}
                  {isCritical(p) ? 'Out of stock' : `${p.qty} left (low at ${getThreshold(p)})`}
                </div>
              ))}
              {lowStockConsumables.map(i => (
                <div key={i.id}>
                  <span className={`font-bold ${i.qty === 0 ? 'text-red-600' : ''}`}>
                    {i.name}
                  </span>
                  {' — '}
                  {i.qty === 0 ? 'Out of stock' : `${i.qty} left (threshold: ${i.lowStockThreshold || 10})`}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* FINISHED PRODUCTS */}
      <div className="bg-white rounded-[2rem] p-6 shadow-sm border border-slate-100 space-y-4">
          <table className="w-full">
            <thead>
              <tr className="text-left text-xs text-slate-400 uppercase font-black">
                <th className="pb-4">Part Name</th>
                <th className="pb-4">Category</th>
                <th className="pb-4 text-center whitespace-nowrap">Selling Price</th>
                <th className="pb-4 text-center whitespace-nowrap">Cost</th>
                <th className="pb-4 text-center whitespace-nowrap">Stock</th>
                <th className="pb-4 w-24"></th>
              </tr>
            </thead>
            <tbody>
              {printedParts.map(part => {
                const low = isLowStock(part);
                const critical = isCritical(part);
                const rowClass = critical
                  ? 'bg-red-50/60'
                  : low
                    ? 'bg-amber-50/50'
                    : '';
                const sellingPrice = part.sellingPrice ?? part.unitPrice ?? part.priceByProfitMargin ?? 0;
                const costPerItem = part.costPerItem || 0;

                return (
                  <tr key={part.id} className={`border-b border-slate-100 last:border-b-0 ${rowClass}`}>
                    <td className="py-4">
                      <div className="flex items-center gap-2">
                        {critical && <AlertTriangle className="text-red-500" size={14} />}
                        {low && !critical && <AlertTriangle className="text-amber-500" size={14} />}
                        <div>
                          <div className="font-black text-slate-800 uppercase tracking-tight">{part.name}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-4 pr-3">
                      <select
                        value={part.category || ''}
                        onChange={(e) => setPartCategory(part.id, e.target.value)}
                        className="text-sm font-bold text-slate-600 max-w-[180px] shadow-sm"
                      >
                        <option value="">—</option>
                        {categories.map((cat, idx) => (
                          <option key={idx} value={cat}>{cat}</option>
                        ))}
                        {part.category && !categories.some(c => c.toLowerCase() === part.category.toLowerCase()) && (
                          <option value={part.category}>{part.category}</option>
                        )}
                        <option value="__new__">+ New Category...</option>
                      </select>
                    </td>
                    <td className="text-center">
                      <div className="inline-flex items-center">
                        <span className="text-sm font-black text-blue-600">$</span>
                        <input
                          type="number"
                          step="0.01"
                          value={sellingPrice}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value) || 0;
                            const newParts = printedParts.map(p =>
                              p.id === part.id ? { ...p, sellingPrice: val, unitPrice: val } : p
                            );
                            saveToDisk({ ...library, printedParts: newParts });
                          }}
                          className="w-24 text-sm font-black text-blue-600 bg-transparent border-b border-blue-200 text-center focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </td>
                    <td className="text-center">
                      <div className="text-sm font-bold text-slate-400">${costPerItem.toFixed(2)}</div>
                    </td>
                    <td className="text-center">
                      <div className={`inline-flex items-center gap-1 bg-white px-1.5 py-1 rounded-lg border ${critical ? 'border-red-200' : low ? 'border-amber-200' : 'border-slate-200'}`}>
                        <input
                          type="number"
                          min="0"
                          value={part.qty}
                          onChange={(e) => setPartQty(part.id, e.target.value)}
                          className={`input-nested w-12 text-center font-black text-sm focus:outline-none ${critical ? 'text-red-600' : low ? 'text-amber-600' : ''}`}
                        />
                        <div className="flex flex-col gap-px">
                          <button onClick={() => updatePartQty(part.id, 1)} className="p-0.5 bg-slate-100 rounded hover:bg-blue-50 transition"><Plus size={10}/></button>
                          <button onClick={() => updatePartQty(part.id, -1)} className="p-0.5 bg-slate-100 rounded hover:bg-red-50 transition"><Minus size={10}/></button>
                        </div>
                      </div>
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleReEvaluate(part)}
                          className="p-2 text-slate-400 hover:text-blue-500 hover:bg-blue-50 rounded-lg transition"
                          title={part.details ? "Open in Calculator / Re-evaluate" : "Create estimate in Calculator"}
                        >
                          {part.details ? <RefreshCw size={16}/> : <Calculator size={16}/>}
                        </button>
                        <button onClick={() => deletePart(part.id)} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition">
                          <Trash2 size={16}/>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
    </div>
  );
};

export default InventoryTab;
