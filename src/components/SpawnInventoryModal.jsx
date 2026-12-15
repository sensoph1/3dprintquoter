import React, { useState } from 'react';
import { Box, Plus, Trash2, X, Split, Check } from 'lucide-react';

const SpawnInventoryModal = ({
  job,
  finalPrice,
  costPerItem,
  categories = [],
  printedParts = [],
  showSaveEstimateOption = true,
  defaultSaveEstimate = true,
  onClose,
  onConfirm,
}) => {
  const initialQty = Math.max(1, parseInt(job.qty) || 1);
  const baseName = (job.name || '').trim();

  const createRow = (overrides = {}) => ({
    name: baseName,
    category: job.category || '',
    qty: 1,
    sellingPrice: Number(finalPrice || 0).toFixed(2),
    costPerItem: Number(costPerItem || 0),
    ...overrides,
  });

  const [rows, setRows] = useState([
    createRow({ qty: initialQty }),
  ]);
  const [saveEstimate, setSaveEstimate] = useState(
    showSaveEstimateOption && defaultSaveEstimate
  );

  const updateRow = (idx, field, val) => {
    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, [field]: val } : r)));
  };

  const addRow = () => {
    setRows(prev => [...prev, createRow({ name: '', qty: 1 })]);
  };

  const removeRow = (idx) => {
    if (rows.length <= 1) return;
    setRows(prev => prev.filter((_, i) => i !== idx));
  };

  const splitBatchIntoItems = () => {
    const count = Math.min(20, Math.max(2, initialQty));
    const prefix = baseName ? `${baseName} - ` : '';
    const splitRows = Array.from({ length: count }, (_, idx) =>
      createRow({
        name: prefix ? `${prefix}Item ${idx + 1}` : `Item ${idx + 1}`,
        qty: 1,
      })
    );
    setRows(splitRows);
  };

  const findExistingPart = (name) => {
    const trimmed = (name || '').trim().toLowerCase();
    if (!trimmed) return null;
    return printedParts.find(p => (p.name || '').trim().toLowerCase() === trimmed) || null;
  };

  const validRows = rows.filter(r => (r.name || '').trim() !== '');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (validRows.length === 0) return;

    const normalized = validRows.map(r => ({
      name: r.name.trim(),
      category: (r.category || '').trim(),
      qty: Math.max(0, parseInt(r.qty) || 0),
      sellingPrice: Math.max(0, parseFloat(r.sellingPrice) || 0),
      costPerItem: Math.max(0, parseFloat(r.costPerItem) || 0),
    }));

    onConfirm({ items: normalized, saveEstimate });
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-blue-600 to-blue-700 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3 text-white">
            <Box size={20} />
            <div>
              <h3 className="font-black text-base uppercase tracking-wide">Add to Inventory</h3>
              <p className="text-[11px] text-blue-100">
                Spawn one or multiple products using this calculation’s price & specs
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white transition"
          >
            <X size={20} />
          </button>
        </div>

        {/* Summary strip */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-slate-500">
              Landed Price: <strong className="text-blue-600">${Number(finalPrice || 0).toFixed(2)}</strong>
            </span>
            <span className="text-slate-500">
              Cost / Item: <strong className="text-slate-800">${Number(costPerItem || 0).toFixed(2)}</strong>
            </span>
            <span className="text-slate-500">
              Calc Qty: <strong className="text-slate-800">{initialQty}</strong>
            </span>
          </div>
          {initialQty > 1 && rows.length === 1 && (
            <button
              type="button"
              onClick={splitBatchIntoItems}
              className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl font-black text-[10px] uppercase tracking-wider flex items-center gap-1.5 transition"
            >
              <Split size={12} /> Split {initialQty} into {initialQty} items
            </button>
          )}
        </div>

        {/* Form body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="space-y-3">
            {rows.map((row, idx) => {
              const existing = findExistingPart(row.name);
              return (
                <div
                  key={idx}
                  className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-5">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                          Product Name
                        </span>
                        {row.name.trim() && (
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              existing
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {existing
                              ? `+Qty (now ${(existing.qty || 0) + (parseInt(row.qty) || 0)})`
                              : 'New item'}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Skelly Dino - T-Rex"
                        value={row.name}
                        onChange={(e) => updateRow(idx, 'name', e.target.value)}
                        className="w-full"
                      />
                    </div>

                    <div className="sm:col-span-3">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                        Category
                      </span>
                      <input
                        type="text"
                        list="spawn-inventory-categories"
                        placeholder="Category..."
                        value={row.category}
                        onChange={(e) => updateRow(idx, 'category', e.target.value)}
                        className="w-full"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                        Stock Qty
                      </span>
                      <input
                        type="number"
                        min="0"
                        value={row.qty}
                        onChange={(e) => updateRow(idx, 'qty', e.target.value)}
                        className="w-full text-center font-bold"
                      />
                    </div>

                    <div className="sm:col-span-2 flex items-end gap-2">
                      <div className="flex-1">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1">
                          Price ($)
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.sellingPrice}
                          onChange={(e) => updateRow(idx, 'sellingPrice', e.target.value)}
                          className="w-full text-center font-bold text-blue-600"
                        />
                      </div>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(idx)}
                          title="Remove row"
                          className="p-2.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-xl transition"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <datalist id="spawn-inventory-categories">
            {categories.map((cat, idx) => (
              <option key={idx} value={cat} />
            ))}
          </datalist>

          <button
            type="button"
            onClick={addRow}
            className="w-full py-3 border-2 border-dashed border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 rounded-2xl text-xs font-black uppercase tracking-widest text-slate-500 hover:text-blue-600 flex items-center justify-center gap-2 transition"
          >
            <Plus size={14} /> Add Another Product Row
          </button>

          {/* Footer actions */}
          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
            {showSaveEstimateOption ? (
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveEstimate}
                  onChange={(e) => setSaveEstimate(e.target.checked)}
                  className="!w-4 !h-4 !p-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs font-bold text-slate-600">
                  Also save Estimate to History
                </span>
              </label>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-3 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-black text-[10px] uppercase tracking-widest transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={validRows.length === 0}
                className="px-6 py-3 bg-slate-900 hover:bg-black text-white rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center gap-2 transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Check size={14} />
                Add {validRows.length} {validRows.length === 1 ? 'Item' : 'Items'} to Inventory
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default SpawnInventoryModal;
