import React, { useState, useRef } from 'react';
import {
  Plus, Minus, Trash2, AlertCircle, Package, Search
} from 'lucide-react';
import generateUniqueId from '../utils/idGenerator';
import Tooltip from './Tooltip';

const SUPPLY_CATEGORIES = [
  'Hardware & Fasteners',
  'Keychain & Craft Findings',
  'Electronics & Lighting',
  'Packaging & Shipping',
  'Other',
];

const SuppliesTab = ({ library, saveToDisk }) => {
  const items = library.inventory || [];

  const [newSupply, setNewSupply] = useState({
    name: '',
    category: '',
    qty: '',
    totalCost: '',
    lowStockThreshold: '10',
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [highlightedId, setHighlightedId] = useState(null);
  const highlightTimerRef = useRef(null);

  const getThreshold = (item) => item.lowStockThreshold ?? 10;
  const lowStockItems = items.filter(i => (i.qty || 0) < getThreshold(i));

  const jumpToSupply = (item) => {
    if (searchTerm && !item.name?.toLowerCase().includes(searchTerm.toLowerCase())) {
      setSearchTerm('');
    }
    if (categoryFilter !== 'All' && (item.category || 'Uncategorized') !== categoryFilter) {
      setCategoryFilter('All');
    }
    setHighlightedId(item.id);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightedId(null), 2200);

    setTimeout(() => {
      document.getElementById(`supply-row-${item.id}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 50);
  };

  const filteredItems = items.filter(item => {
    const matchesSearch = !searchTerm || item.name?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = categoryFilter === 'All' || (item.category || 'Uncategorized') === categoryFilter;
    return matchesSearch && matchesCategory;
  });

  const existingCategories = [
    ...new Set(items.map(i => i.category || 'Uncategorized')),
  ];

  const handleAdd = (e) => {
    e.preventDefault();
    if (!newSupply.name.trim() || !newSupply.qty) return;

    const qty = Math.max(0, parseInt(newSupply.qty) || 0);
    const totalCost = Math.max(0, parseFloat(newSupply.totalCost) || 0);
    const unitCost = qty > 0 ? totalCost / qty : 0;
    const threshold = Math.max(0, parseInt(newSupply.lowStockThreshold) || 10);

    const updated = [
      ...items,
      {
        id: generateUniqueId(),
        name: newSupply.name.trim(),
        category: newSupply.category.trim(),
        qty,
        unitCost,
        lowStockThreshold: threshold,
      },
    ];
    saveToDisk({ ...library, inventory: updated });
    setNewSupply({ name: '', category: '', qty: '', totalCost: '', lowStockThreshold: '10' });
  };

  const updateField = (id, field, value) => {
    const updated = items.map(x => (x.id === id ? { ...x, [field]: value } : x));
    saveToDisk({ ...library, inventory: updated });
  };

  const adjustQty = (id, delta) => {
    const updated = items.map(x =>
      x.id === id ? { ...x, qty: Math.max(0, (x.qty || 0) + delta) } : x
    );
    saveToDisk({ ...library, inventory: updated });
  };

  const deleteSupply = (id, name) => {
    if (window.confirm(`Remove "${name}" from supplies?`)) {
      saveToDisk({ ...library, inventory: items.filter(i => i.id !== id) });
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">
      {/* HEADER */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tight text-slate-800 flex items-center gap-3">
            <Package className="text-blue-600" size={28} /> Components & Supplies
          </h2>
          <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">
            Non-3D hardware, fasteners, packaging & shipping supplies
          </p>
        </div>
        <div className="text-right">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">Tracked SKUs</span>
          <span className="text-xl font-black text-slate-800">{items.length}</span>
        </div>
      </div>

      {/* LOW STOCK ALERT */}
      {lowStockItems.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle className="text-amber-500 flex-shrink-0 mt-0.5" size={18} />
          <div>
            <div className="font-black text-amber-800 text-sm uppercase tracking-wide">Low Supply Alert</div>
            <div className="text-sm text-amber-700 mt-1 space-y-1">
              {lowStockItems.map(i => (
                <div key={i.id}>
                  <button
                    type="button"
                    onClick={() => jumpToSupply(i)}
                    className="text-left hover:underline focus:outline-none group"
                    title="Jump to supply"
                  >
                    <span className={`font-bold ${i.qty === 0 ? 'text-red-600' : 'group-hover:text-amber-900'}`}>{i.name}</span>
                    {' — '}
                    <span>{i.qty === 0 ? 'Out of stock' : `${i.qty} left (low below ${getThreshold(i)})`}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ADD NEW SUPPLY */}
      <form onSubmit={handleAdd} className="bg-slate-50 rounded-[2rem] p-6 border border-slate-100 space-y-4">
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
          <Plus size={12} /> Add Component or Supply
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-4">
            <Tooltip text="Name of the non-3D part or supply (e.g., 6mm Magnets, Keyrings, Small Box).">
              <input
                placeholder="Item Name (e.g. 6mm Magnets)"
                value={newSupply.name}
                onChange={(e) => setNewSupply({ ...newSupply, name: e.target.value })}
                className="w-full px-4 py-4 bg-white border border-slate-200 rounded-2xl outline-none font-bold text-sm"
              />
            </Tooltip>
          </div>
          <div className="lg:col-span-3">
            <select
              value={newSupply.category}
              onChange={(e) => setNewSupply({ ...newSupply, category: e.target.value })}
              className="w-full px-4 py-4 bg-white border border-slate-200 rounded-2xl outline-none font-bold text-sm"
            >
              <option value="">Category (optional)</option>
              {SUPPLY_CATEGORIES.map(cat => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2 flex items-center gap-2 px-4 bg-white border border-slate-200 rounded-2xl">
            <span className="text-slate-400 font-bold">#</span>
            <Tooltip text="Current quantity in stock.">
              <input
                type="number"
                min="0"
                placeholder="Qty"
                value={newSupply.qty}
                onChange={(e) => setNewSupply({ ...newSupply, qty: e.target.value })}
                className="input-nested w-full py-4 bg-transparent outline-none font-bold text-sm"
              />
            </Tooltip>
          </div>
          <div className="lg:col-span-2 flex items-center gap-2 px-4 bg-white border border-slate-200 rounded-2xl">
            <span className="text-slate-400 font-bold">$</span>
            <Tooltip text="Total cost for the order (unit cost is calculated automatically).">
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Total Cost"
                value={newSupply.totalCost}
                onChange={(e) => setNewSupply({ ...newSupply, totalCost: e.target.value })}
                className="input-nested w-full py-4 bg-transparent outline-none font-bold text-sm"
              />
            </Tooltip>
          </div>
          <div className="lg:col-span-1">
            <Tooltip text="Warn when stock drops below this number.">
              <input
                type="number"
                min="0"
                placeholder="Low"
                value={newSupply.lowStockThreshold}
                onChange={(e) => setNewSupply({ ...newSupply, lowStockThreshold: e.target.value })}
                className="w-full px-3 py-4 bg-white border border-slate-200 rounded-2xl outline-none font-bold text-sm text-center"
              />
            </Tooltip>
          </div>
        </div>
        <button
          type="submit"
          className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all"
        >
          Add Supply
        </button>
      </form>

      {/* SEARCH & CATEGORY FILTER */}
      {items.length > 0 && (
        <div className="flex flex-wrap gap-3 items-center justify-between">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <div className="flex items-center bg-slate-50 border border-slate-200 rounded-2xl">
              <Search className="ml-4 text-slate-400" size={16} />
              <input
                type="text"
                placeholder="Search supplies..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="input-nested w-full pl-3 pr-4 py-3 bg-transparent outline-none text-sm font-medium"
              />
            </div>
          </div>
          {existingCategories.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {['All', ...existingCategories].map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider transition-all ${
                    categoryFilter === cat
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUPPLIES TABLE */}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="text-left text-xs text-slate-400 uppercase font-black border-b border-slate-100">
              <th className="pb-4 pr-3">Item Name</th>
              <th className="pb-4 px-3">Category</th>
              <th className="pb-4 px-3 text-center">Unit Cost</th>
              <th className="pb-4 px-3 text-center">Stock</th>
              <th className="pb-4 px-3 text-center">Low At</th>
              <th className="pb-4 pl-3 text-center"></th>
            </tr>
          </thead>
          <tbody>
            {filteredItems.map(item => {
              const threshold = getThreshold(item);
              const isLow = (item.qty || 0) < threshold;

              return (
                <tr
                  key={item.id}
                  id={`supply-row-${item.id}`}
                  className={`border-b border-slate-100 last:border-b-0 transition-colors duration-300 ${
                    highlightedId === item.id ? 'bg-blue-50 ring-2 ring-inset ring-blue-400' : isLow ? 'bg-red-50/40' : ''
                  }`}
                >
                  <td className="py-4 pr-3">
                    <div className="flex items-center gap-2">
                      {isLow && <AlertCircle className="text-red-500 flex-shrink-0" size={14} />}
                      <input
                        className="bg-transparent font-black uppercase text-sm outline-none w-full min-w-[140px]"
                        value={item.name}
                        onChange={(e) => updateField(item.id, 'name', e.target.value)}
                      />
                    </div>
                  </td>
                  <td className="py-4 px-3">
                    <select
                      value={item.category || ''}
                      onChange={(e) => updateField(item.id, 'category', e.target.value)}
                      className="px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium text-slate-600"
                    >
                      <option value="">Uncategorized</option>
                      {SUPPLY_CATEGORIES.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                      {item.category && !SUPPLY_CATEGORIES.includes(item.category) && (
                        <option value={item.category}>{item.category}</option>
                      )}
                    </select>
                  </td>
                  <td className="py-4 px-3 text-center">
                    <div className="inline-flex items-center justify-center gap-1">
                      <span className="text-slate-400 text-sm">$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="w-20 p-2 bg-white rounded-lg border text-sm font-bold text-center"
                        value={item.unitCost ?? 0}
                        onChange={(e) => updateField(item.id, 'unitCost', parseFloat(e.target.value) || 0)}
                      />
                    </div>
                  </td>
                  <td className="py-4 px-3 text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => adjustQty(item.id, -1)}
                        className="w-7 h-7 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-600 transition"
                      >
                        <Minus size={12} />
                      </button>
                      <input
                        type="number"
                        min="0"
                        className={`w-16 p-2 bg-white rounded-lg border text-xs font-bold text-center ${
                          isLow ? 'border-red-200 text-red-600' : ''
                        }`}
                        value={item.qty ?? 0}
                        onChange={(e) => updateField(item.id, 'qty', Math.max(0, parseInt(e.target.value) || 0))}
                      />
                      <button
                        type="button"
                        onClick={() => adjustQty(item.id, 1)}
                        className="w-7 h-7 flex items-center justify-center bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-600 transition"
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  </td>
                  <td className="py-4 px-3 text-center">
                    <input
                      type="number"
                      min="0"
                      className="w-16 p-2 bg-white rounded-lg border text-xs font-bold text-center text-slate-500"
                      value={threshold}
                      onChange={(e) => updateField(item.id, 'lowStockThreshold', Math.max(0, parseInt(e.target.value) || 0))}
                    />
                  </td>
                  <td className="py-4 pl-3 text-center">
                    <button
                      type="button"
                      onClick={() => deleteSupply(item.id, item.name)}
                      className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {items.length === 0 && (
          <p className="text-center text-slate-400 text-sm py-8">
            No supplies added yet. Add hardware, magnets, packaging, or shipping supplies above.
          </p>
        )}
        {items.length > 0 && filteredItems.length === 0 && (
          <p className="text-center text-slate-400 text-sm py-8">
            No supplies match your filter.
          </p>
        )}
      </div>
    </div>
  );
};

export default SuppliesTab;
