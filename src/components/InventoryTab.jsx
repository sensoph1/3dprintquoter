import React, { useState, useRef } from 'react';
import {
  Minus, Plus, Trash2, Box, AlertTriangle, RefreshCw,
  Upload, Check, X, Calculator, Tag, Search,
  ChevronDown, ChevronRight, GripVertical, ArrowUp, ArrowDown, ChevronsUpDown,
  CheckSquare
} from 'lucide-react';
import CategoryManager from './CategoryManager';
import generateUniqueId from '../utils/idGenerator';
import {
  IMPORT_COLUMN_OPTIONS,
  parseInventoryImport
} from '../utils/inventoryImport';

const InventoryTab = ({ library, history = [], saveToDisk, handleReEvaluate }) => {
  const printedParts = library.printedParts || [];
  const categories = library.categories || [];
  const defaultFilamentId = library.filaments?.[0]?.id || 1;
  const defaultPrinterId = library.printers?.[0]?.id || 1;

  // Category modal, grouping & mass delete state
  const [showCategoryManager, setShowCategoryManager] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState({});
  const [draggedCategory, setDraggedCategory] = useState(null);
  const [dragOverCategory, setDragOverCategory] = useState(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [highlightedId, setHighlightedId] = useState(null);
  const [sortConfig, setSortConfig] = useState({ field: 'name', direction: 'asc' });
  const highlightTimerRef = useRef(null);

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

  const isLowStock = (part) => {
    const threshold = getThreshold(part);
    return threshold > 0 && part.qty <= threshold;
  };

  const isCritical = (part) => getThreshold(part) > 0 && part.qty === 0;

  const lowStockParts = printedParts.filter(p => isLowStock(p));

  const UNCATEGORIZED_KEY = '__uncategorized__';
  const normalizedSearch = searchTerm.trim().toLowerCase();
  const filteredParts = printedParts.filter(p =>
    !normalizedSearch ||
    p.name?.toLowerCase().includes(normalizedSearch) ||
    (p.category || '').toLowerCase().includes(normalizedSearch)
  );

  // Group parts by registered category order, then any unregistered categories, then Uncategorized
  const groupedByKey = new Map();
  const registeredByLower = new Map(categories.map(c => [c.toLowerCase(), c]));

  filteredParts.forEach(part => {
    const rawCat = (part.category || '').trim();
    const key = rawCat ? (registeredByLower.get(rawCat.toLowerCase()) || rawCat) : UNCATEGORIZED_KEY;
    if (!groupedByKey.has(key)) groupedByKey.set(key, []);
    groupedByKey.get(key).push(part);
  });

  const getSellingPrice = (p) => p.sellingPrice ?? p.unitPrice ?? p.priceByProfitMargin ?? 0;

  const sortGroupItems = (items) => {
    const dir = sortConfig.direction === 'asc' ? 1 : -1;
    return [...items].sort((a, b) => {
      let cmp = 0;
      if (sortConfig.field === 'name') {
        cmp = (a.name || '').localeCompare(b.name || '');
      } else if (sortConfig.field === 'sellingPrice') {
        cmp = getSellingPrice(a) - getSellingPrice(b);
      } else if (sortConfig.field === 'costPerItem') {
        cmp = (a.costPerItem || 0) - (b.costPerItem || 0);
      } else if (sortConfig.field === 'qty') {
        cmp = (a.qty || 0) - (b.qty || 0);
      }
      if (cmp !== 0) return cmp * dir;
      return (a.name || '').localeCompare(b.name || '');
    });
  };

  const toggleSort = (field) => {
    setSortConfig(prev =>
      prev.field === field
        ? { field, direction: prev.direction === 'asc' ? 'desc' : 'asc' }
        : { field, direction: 'asc' }
    );
  };

  const renderSortHeader = (label, field, alignClass = 'text-left') => {
    const isActive = sortConfig.field === field;
    return (
      <th className={`py-3 ${alignClass} whitespace-nowrap`}>
        <button
          type="button"
          onClick={() => toggleSort(field)}
          className={`inline-flex items-center gap-1 uppercase font-black text-xs transition-colors hover:text-slate-700 ${
            isActive ? 'text-blue-600' : 'text-slate-400'
          }`}
        >
          <span>{label}</span>
          {isActive ? (
            sortConfig.direction === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />
          ) : (
            <ChevronsUpDown size={12} className="opacity-40" />
          )}
        </button>
      </th>
    );
  };

  const categoryGroups = [];
  categories.forEach(cat => {
    if (groupedByKey.has(cat)) {
      categoryGroups.push({
        key: cat,
        label: cat,
        isUncategorized: false,
        items: sortGroupItems(groupedByKey.get(cat)),
      });
      groupedByKey.delete(cat);
    }
  });

  Array.from(groupedByKey.keys())
    .filter(k => k !== UNCATEGORIZED_KEY)
    .forEach(k => {
      categoryGroups.push({
        key: k,
        label: k,
        isUncategorized: false,
        items: sortGroupItems(groupedByKey.get(k)),
      });
    });

  if (groupedByKey.has(UNCATEGORIZED_KEY)) {
    categoryGroups.push({
      key: UNCATEGORIZED_KEY,
      label: 'Uncategorized',
      isUncategorized: true,
      items: sortGroupItems(groupedByKey.get(UNCATEGORIZED_KEY)),
    });
  }

  const reorderableKeys = categoryGroups.filter(g => !g.isUncategorized).map(g => g.key);
  const allCollapsed = categoryGroups.length > 0 && categoryGroups.every(g => collapsedCategories[g.key]);

  const toggleCategory = (key) => {
    setCollapsedCategories(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleAllCategories = () => {
    if (allCollapsed) {
      setCollapsedCategories({});
    } else {
      const next = {};
      categoryGroups.forEach(g => { next[g.key] = true; });
      setCollapsedCategories(next);
    }
  };

  const reorderCategories = (sourceKey, targetKey, position = null) => {
    if (!sourceKey || !targetKey || sourceKey === targetKey) return;
    if (sourceKey === UNCATEGORIZED_KEY || targetKey === UNCATEGORIZED_KEY) return;

    const mergedOrder = [...categories];
    reorderableKeys.forEach(k => {
      if (!mergedOrder.some(c => c.toLowerCase() === k.toLowerCase())) {
        mergedOrder.push(k);
      }
    });

    const fromIdx = mergedOrder.indexOf(sourceKey);
    const toIdx = mergedOrder.indexOf(targetKey);
    if (fromIdx === -1 || toIdx === -1) return;

    const next = [...mergedOrder];
    next.splice(fromIdx, 1);
    const targetAfterRemoval = next.indexOf(targetKey);
    const insertAfter = position === 'after' || (position === null && fromIdx < toIdx);
    const insertIdx = insertAfter ? targetAfterRemoval + 1 : targetAfterRemoval;
    next.splice(insertIdx, 0, sourceKey);

    saveToDisk({ ...library, categories: next });
  };

  const moveCategoryByOffset = (catKey, delta) => {
    const idx = reorderableKeys.indexOf(catKey);
    const targetIdx = idx + delta;
    if (idx === -1 || targetIdx < 0 || targetIdx >= reorderableKeys.length) return;
    reorderCategories(catKey, reorderableKeys[targetIdx], delta > 0 ? 'after' : 'before');
  };

  const toggleSelectPart = (id) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const toggleSelectCategory = (items) => {
    const groupIds = items.map(p => p.id);
    const allSelected = groupIds.every(id => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds(prev => prev.filter(id => !groupIds.includes(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...groupIds])));
    }
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredParts.map(p => p.id);
    const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.includes(id));
    if (allVisibleSelected) {
      setSelectedIds(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleDeleteSelected = () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Delete ${selectedIds.length} selected product(s)? This cannot be undone.`)) return;
    const idSet = new Set(selectedIds);
    saveToDisk({ ...library, printedParts: printedParts.filter(p => !idSet.has(p.id)) });
    setSelectedIds([]);
    setSelectMode(false);
  };

  const handleDeleteCategoryItems = (group) => {
    const count = group.items.length;
    if (count === 0) return;
    if (!window.confirm(`Delete all ${count} product(s) in "${group.label}"? This cannot be undone.`)) return;
    const idSet = new Set(group.items.map(p => p.id));
    saveToDisk({ ...library, printedParts: printedParts.filter(p => !idSet.has(p.id)) });
    setSelectedIds(prev => prev.filter(id => !idSet.has(id)));
  };

  const jumpToPart = (part) => {
    const rawCat = (part.category || '').trim();
    const groupKey = rawCat ? (registeredByLower.get(rawCat.toLowerCase()) || rawCat) : UNCATEGORIZED_KEY;

    if (normalizedSearch) {
      const matchesCurrent =
        part.name?.toLowerCase().includes(normalizedSearch) ||
        (part.category || '').toLowerCase().includes(normalizedSearch);
      if (!matchesCurrent) setSearchTerm('');
    }

    setCollapsedCategories(prev => ({ ...prev, [groupKey]: false }));
    setHighlightedId(part.id);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightedId(null), 2200);

    setTimeout(() => {
      document.getElementById(`product-row-${part.id}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 50);
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">

      {/* HEADER */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tight text-slate-800 flex items-center gap-3">
            <Box className="text-blue-600" size={28} /> Finished Products
          </h2>
          <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Finished prints ready for sale</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              setShowCategoryManager(!showCategoryManager);
              if (!showCategoryManager) {
                setShowQuickAdd(false);
                setShowBulkImport(false);
              }
            }}
            className={`px-4 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all ${
              showCategoryManager ? 'bg-slate-900 text-white shadow-md' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Tag size={14} /> Categories
          </button>
          <button
            type="button"
            onClick={() => {
              setShowQuickAdd(!showQuickAdd);
              if (!showQuickAdd) {
                setShowBulkImport(false);
                setShowCategoryManager(false);
              }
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
              if (!showBulkImport) {
                setShowQuickAdd(false);
                setShowCategoryManager(false);
              }
            }}
            className={`px-4 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center gap-2 transition-all ${
              showBulkImport ? 'bg-slate-900 text-white shadow-md' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Upload size={14} /> Bulk Import
          </button>
        </div>
      </div>

      {/* CATEGORY MANAGER PANEL */}
      {showCategoryManager && (
        <div className="bg-white rounded-[2rem] p-6 border border-slate-200 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="text-xs font-black uppercase tracking-widest text-slate-800 flex items-center gap-2">
              <Tag size={14} className="text-blue-600" /> Manage Categories
            </h3>
            <button type="button" onClick={() => setShowCategoryManager(false)} className="text-slate-400 hover:text-slate-600">
              <X size={16} />
            </button>
          </div>
          <CategoryManager library={library} history={history} saveToDisk={saveToDisk} />
        </div>
      )}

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
      {lowStockParts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="text-amber-500 flex-shrink-0 mt-0.5" size={18} />
          <div>
            <div className="font-black text-amber-800 text-sm uppercase tracking-wide">Low Stock Alert</div>
            <div className="text-sm text-amber-700 mt-1 space-y-1">
              {lowStockParts.map(p => (
                <div key={p.id}>
                  <button
                    type="button"
                    onClick={() => jumpToPart(p)}
                    className="text-left hover:underline focus:outline-none group"
                    title="Jump to product"
                  >
                    <span className={`font-bold ${isCritical(p) ? 'text-red-600' : 'group-hover:text-amber-900'}`}>
                      {p.name}
                    </span>
                    {' — '}
                    <span>{isCritical(p) ? 'Out of stock' : `${p.qty} left (low at ${getThreshold(p)})`}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SEARCH & GROUP CONTROLS */}
      {printedParts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl">
              <Search className="ml-4 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search products or categories..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input-nested w-full pl-3 pr-4 py-3 bg-transparent outline-none text-sm font-medium"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="mr-3 text-slate-400 hover:text-slate-600"
                  title="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {categoryGroups.length > 1 && !normalizedSearch && (
              <button
                type="button"
                onClick={toggleAllCategories}
                className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center gap-1.5 transition"
              >
                <ChevronsUpDown size={14} />
                {allCollapsed ? 'Expand All' : 'Collapse All'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (selectMode) {
                  setSelectMode(false);
                  setSelectedIds([]);
                } else {
                  setSelectMode(true);
                }
              }}
              className={`px-4 py-2.5 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center gap-1.5 transition ${
                selectMode
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <CheckSquare size={14} />
              {selectMode ? 'Done' : 'Mass Delete'}
            </button>
          </div>
        </div>
      )}

      {/* MASS DELETE TOOLBAR */}
      {selectMode && printedParts.length > 0 && (
        <div className="bg-red-50/70 border border-red-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={toggleSelectAllVisible}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-[10px] font-black uppercase tracking-wider text-slate-700 hover:bg-slate-50 transition"
            >
              {filteredParts.length > 0 && filteredParts.every(p => selectedIds.includes(p.id))
                ? 'Deselect All'
                : `Select All (${filteredParts.length})`}
            </button>
            <span className="text-xs font-bold text-red-700">
              {selectedIds.length} selected
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { setSelectMode(false); setSelectedIds([]); }}
              className="px-3 py-1.5 text-slate-500 hover:text-slate-700 text-[10px] font-black uppercase tracking-wider transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              disabled={selectedIds.length === 0}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-[10px] font-black uppercase tracking-widest flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Trash2 size={13} /> Delete Selected ({selectedIds.length})
            </button>
          </div>
        </div>
      )}

      {/* FINISHED PRODUCTS BY CATEGORY */}
      {printedParts.length === 0 ? (
        <div className="bg-white rounded-[2rem] p-12 shadow-sm border border-slate-100 text-center text-slate-400 font-bold italic">
          No finished products yet. Use Quick Add, Bulk Import, or save from Estimates.
        </div>
      ) : categoryGroups.length === 0 ? (
        <div className="bg-white rounded-[2rem] p-12 shadow-sm border border-slate-100 text-center text-slate-400 font-bold italic">
          No products match "{searchTerm}".
        </div>
      ) : (
        <div className="space-y-4">
          {categoryGroups.map((group) => {
            const isCollapsed = !normalizedSearch && !!collapsedCategories[group.key];
            const totalStock = group.items.reduce((sum, p) => sum + (p.qty || 0), 0);
            const lowCount = group.items.filter(p => isLowStock(p)).length;
            const criticalCount = group.items.filter(p => isCritical(p)).length;
            const reorderIdx = reorderableKeys.indexOf(group.key);
            const canReorder = !group.isUncategorized && !normalizedSearch && reorderableKeys.length > 1;
            const isDropTarget = dragOverCategory === group.key && draggedCategory !== group.key;

            return (
              <div
                key={group.key}
                onDragOver={(e) => {
                  if (!canReorder || !draggedCategory) return;
                  e.preventDefault();
                  if (dragOverCategory !== group.key) setDragOverCategory(group.key);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) {
                    setDragOverCategory(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (canReorder && draggedCategory) {
                    reorderCategories(draggedCategory, group.key);
                  }
                  setDraggedCategory(null);
                  setDragOverCategory(null);
                }}
                className={`bg-white rounded-[2rem] shadow-sm border transition-all overflow-hidden ${
                  isDropTarget
                    ? 'border-blue-500 ring-2 ring-blue-500/30'
                    : draggedCategory === group.key
                      ? 'border-slate-300 opacity-60'
                      : 'border-slate-100'
                }`}
              >
                {/* CATEGORY HEADER */}
                <div
                  draggable={canReorder}
                  onDragStart={(e) => {
                    if (!canReorder) return;
                    setDraggedCategory(group.key);
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', group.key);
                  }}
                  onDragEnd={() => {
                    setDraggedCategory(null);
                    setDragOverCategory(null);
                  }}
                  onClick={() => toggleCategory(group.key)}
                  className={`px-6 py-4 flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none transition-colors ${
                    isCollapsed ? 'hover:bg-slate-50' : 'bg-slate-50/60 border-b border-slate-100 hover:bg-slate-100/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {selectMode && (
                      <input
                        type="checkbox"
                        checked={group.items.length > 0 && group.items.every(p => selectedIds.includes(p.id))}
                        onChange={() => toggleSelectCategory(group.items)}
                        onClick={(e) => e.stopPropagation()}
                        title={`Select all in ${group.label}`}
                        className="!w-4 !h-4 !p-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer flex-shrink-0"
                      />
                    )}
                    {canReorder && (
                      <span
                        title="Drag to reorder category"
                        className="text-slate-300 hover:text-slate-500 cursor-grab active:cursor-grabbing flex-shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <GripVertical size={16} />
                      </span>
                    )}
                    {isCollapsed ? (
                      <ChevronRight size={18} className="text-slate-400 flex-shrink-0" />
                    ) : (
                      <ChevronDown size={18} className="text-blue-600 flex-shrink-0" />
                    )}
                    <h3 className={`font-black text-sm uppercase tracking-wider truncate ${
                      group.isUncategorized ? 'text-slate-400 italic' : 'text-slate-800'
                    }`}>
                      {group.label}
                    </h3>
                    <span className="px-2.5 py-0.5 bg-slate-100 text-slate-600 rounded-full text-[10px] font-black uppercase">
                      {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                    </span>
                    <span className="text-[11px] font-bold text-slate-400">
                      {totalStock} in stock
                    </span>
                    {lowCount > 0 && (
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        criticalCount > 0 ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-700'
                      }`}>
                        {lowCount} low
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {canReorder && (
                      <>
                        <button
                          type="button"
                          onClick={() => moveCategoryByOffset(group.key, -1)}
                          disabled={reorderIdx <= 0}
                          title="Move category up"
                          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-white rounded-lg transition disabled:opacity-25 disabled:cursor-not-allowed"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveCategoryByOffset(group.key, 1)}
                          disabled={reorderIdx >= reorderableKeys.length - 1}
                          title="Move category down"
                          className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-white rounded-lg transition disabled:opacity-25 disabled:cursor-not-allowed"
                        >
                          <ArrowDown size={14} />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteCategoryItems(group)}
                      title={`Delete all ${group.items.length} item(s) in ${group.label}`}
                      className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {/* CATEGORY PRODUCTS TABLE */}
                {!isCollapsed && (
                  <div className="px-6 py-2 overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="text-left text-xs text-slate-400 uppercase font-black border-b border-slate-100">
                          {selectMode && <th className="py-3 pr-2 w-8"></th>}
                          {renderSortHeader('Part Name', 'name', 'text-left')}
                          <th className="py-3">Category</th>
                          {renderSortHeader('Selling Price', 'sellingPrice', 'text-center')}
                          {renderSortHeader('Cost', 'costPerItem', 'text-center')}
                          {renderSortHeader('Stock', 'qty', 'text-center')}
                          <th className="py-3 w-24"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.items.map(part => {
                          const low = isLowStock(part);
                          const critical = isCritical(part);
                          const rowClass = critical
                            ? 'bg-red-50/60'
                            : low
                              ? 'bg-amber-50/50'
                              : '';
                          const sellingPrice = part.sellingPrice ?? part.unitPrice ?? part.priceByProfitMargin ?? 0;
                          const costPerItem = part.costPerItem || 0;
                          const isHighlighted = highlightedId === part.id;

                          return (
                            <tr
                              key={part.id}
                              id={`product-row-${part.id}`}
                              className={`border-b border-slate-100 last:border-b-0 transition-colors duration-300 ${
                                isHighlighted ? 'bg-blue-50 ring-2 ring-inset ring-blue-400' : rowClass
                              }`}
                            >
                              {selectMode && (
                                <td className="py-4 pr-2">
                                  <input
                                    type="checkbox"
                                    checked={selectedIds.includes(part.id)}
                                    onChange={() => toggleSelectPart(part.id)}
                                    className="!w-4 !h-4 !p-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                  />
                                </td>
                              )}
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
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default InventoryTab;
