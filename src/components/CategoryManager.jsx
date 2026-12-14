import React, { useState } from 'react';
import { Tag, Edit2, Check, X, Plus } from 'lucide-react';

const CategoryManager = ({ library, history = [], saveToDisk }) => {
  const [newCategory, setNewCategory] = useState('');
  const [editingCat, setEditingCat] = useState(null);
  const [editValue, setEditValue] = useState('');

  const categories = library.categories || [];
  const thresholds = library.categoryThresholds || {};
  const printedParts = library.printedParts || [];

  const getUsageCount = (cat) => {
    const key = cat.toLowerCase();
    const partsCount = printedParts.filter(p => (p.category || '').toLowerCase() === key).length;
    const estCount = (history || []).filter(
      h => (h.category || h.details?.category || '').toLowerCase() === key
    ).length;
    return { partsCount, estCount, total: partsCount + estCount };
  };

  // Detect any categories present on products or estimates that aren't registered in library.categories
  const unregisteredCategories = [];
  const registeredLower = new Set(categories.map(c => c.toLowerCase()));
  [
    ...printedParts.map(p => p.category),
    ...(history || []).map(h => h.category || h.details?.category),
  ].forEach((raw) => {
    const trimmed = (raw || '').trim();
    if (!trimmed) return;
    const lower = trimmed.toLowerCase();
    if (!registeredLower.has(lower) && !unregisteredCategories.some(u => u.toLowerCase() === lower)) {
      unregisteredCategories.push(trimmed);
    }
  });

  const handleAdd = () => {
    const trimmed = newCategory.trim();
    if (!trimmed) return;
    if (categories.some(c => c.toLowerCase() === trimmed.toLowerCase())) return;
    saveToDisk({ ...library, categories: [...categories, trimmed] });
    setNewCategory('');
  };

  const handleSyncMissing = () => {
    if (unregisteredCategories.length === 0) return;
    saveToDisk({ ...library, categories: [...categories, ...unregisteredCategories] });
  };

  const startEdit = (cat) => {
    setEditingCat(cat);
    setEditValue(cat);
  };

  const cancelEdit = () => {
    setEditingCat(null);
    setEditValue('');
  };

  const migrateCategory = (oldName, nextName) => {
    const oldLower = oldName.toLowerCase();

    const updatedParts = printedParts.map(p => {
      const matchesPart = (p.category || '').toLowerCase() === oldLower;
      const matchesDetails = (p.details?.category || '').toLowerCase() === oldLower;
      if (!matchesPart && !matchesDetails) return p;
      return {
        ...p,
        ...(matchesPart ? { category: nextName } : {}),
        ...(p.details && matchesDetails ? { details: { ...p.details, category: nextName } } : {}),
      };
    });

    const updatedHistory = (history || []).map(h => {
      const matchesMain = (h.category || '').toLowerCase() === oldLower;
      const matchesDetails = (h.details?.category || '').toLowerCase() === oldLower;
      if (!matchesMain && !matchesDetails) return h;
      return {
        ...h,
        ...(matchesMain ? { category: nextName } : {}),
        ...(h.details && matchesDetails ? { details: { ...h.details, category: nextName } } : {}),
      };
    });

    return { updatedParts, updatedHistory };
  };

  const saveRename = (oldName) => {
    const trimmed = editValue.trim();
    if (!trimmed || trimmed === oldName) {
      cancelEdit();
      return;
    }

    const existingTarget = categories.find(
      c => c !== oldName && c.toLowerCase() === trimmed.toLowerCase()
    );

    if (existingTarget) {
      if (!window.confirm(`Category "${existingTarget}" already exists. Merge "${oldName}" into "${existingTarget}"?`)) {
        return;
      }
    }

    const finalName = existingTarget || trimmed;
    const updatedCategories = existingTarget
      ? categories.filter(c => c !== oldName)
      : categories.map(c => (c === oldName ? finalName : c));

    const updatedThresholds = { ...thresholds };
    if (updatedThresholds[oldName] !== undefined) {
      if (updatedThresholds[finalName] === undefined) {
        updatedThresholds[finalName] = updatedThresholds[oldName];
      }
      delete updatedThresholds[oldName];
    }

    const { updatedParts, updatedHistory } = migrateCategory(oldName, finalName);

    saveToDisk(
      {
        ...library,
        categories: updatedCategories,
        categoryThresholds: updatedThresholds,
        printedParts: updatedParts,
      },
      updatedHistory
    );
    cancelEdit();
  };

  const handleDelete = (cat) => {
    const { total } = getUsageCount(cat);
    if (total > 0) {
      if (!window.confirm(`Delete category "${cat}"? ${total} product/estimate item(s) will become uncategorized.`)) {
        return;
      }
    } else if (!window.confirm(`Delete category "${cat}"?`)) {
      return;
    }

    const newThresholds = { ...thresholds };
    delete newThresholds[cat];

    const { updatedParts, updatedHistory } = migrateCategory(cat, '');

    saveToDisk(
      {
        ...library,
        categories: categories.filter(c => c !== cat),
        categoryThresholds: newThresholds,
        printedParts: updatedParts,
      },
      updatedHistory
    );
    if (editingCat === cat) cancelEdit();
  };

  const updateThreshold = (cat, value) => {
    const val = Math.max(0, parseInt(value) || 0);
    saveToDisk({ ...library, categoryThresholds: { ...thresholds, [cat]: val } });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
          <Tag size={12} /> Categories & Low-Stock Thresholds
        </div>
        {unregisteredCategories.length > 0 && (
          <button
            type="button"
            onClick={handleSyncMissing}
            className="text-[10px] font-black uppercase tracking-wider text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-xl flex items-center gap-1 transition"
          >
            <Plus size={12} /> Add {unregisteredCategories.length} in-use categor{unregisteredCategories.length === 1 ? 'y' : 'ies'}
          </button>
        )}
      </div>

      <div className="flex gap-3">
        <input
          placeholder="New category name..."
          value={newCategory}
          onChange={(e) => setNewCategory(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAdd())}
          className="flex-1 px-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="px-6 bg-slate-900 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all"
        >
          Add
        </button>
      </div>

      <div className="space-y-2">
        {categories.map((cat) => {
          const isEditing = editingCat === cat;
          const usage = getUsageCount(cat);

          return (
            <div key={cat} className="flex flex-wrap items-center gap-3 px-4 py-2.5 bg-slate-50 border border-slate-100 rounded-xl">
              {isEditing ? (
                <div className="flex-1 flex items-center gap-2 min-w-[200px]">
                  <input
                    autoFocus
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        saveRename(cat);
                      } else if (e.key === 'Escape') {
                        cancelEdit();
                      }
                    }}
                    className="flex-1 px-3 py-1.5 bg-white border border-blue-300 rounded-lg text-sm font-bold outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => saveRename(cat)}
                    title="Save rename"
                    className="p-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={cancelEdit}
                    title="Cancel"
                    className="p-2 bg-slate-200 text-slate-600 rounded-lg hover:bg-slate-300 transition"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="flex-1 min-w-[140px]">
                  <div className="font-bold text-sm text-slate-700">{cat}</div>
                  {usage.total > 0 && (
                    <div className="text-[10px] text-slate-400 font-medium">
                      {usage.partsCount > 0 && `${usage.partsCount} product${usage.partsCount !== 1 ? 's' : ''}`}
                      {usage.partsCount > 0 && usage.estCount > 0 && ' · '}
                      {usage.estCount > 0 && `${usage.estCount} estimate${usage.estCount !== 1 ? 's' : ''}`}
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2">
                <span className="text-[10px] text-slate-400 font-bold uppercase">Low at</span>
                <input
                  type="number"
                  min="0"
                  title="Set to 0 to disable low-stock alerts for this category"
                  value={thresholds[cat] ?? 3}
                  onChange={(e) => updateThreshold(cat, e.target.value)}
                  className="w-16 px-3 py-1 bg-white rounded-lg border text-sm font-bold text-center"
                />
                {(thresholds[cat] ?? 3) === 0 && (
                  <span className="text-[10px] font-bold uppercase text-slate-400">Off</span>
                )}
              </div>

              {!isEditing && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => startEdit(cat)}
                    title="Rename category"
                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-white rounded-lg transition-colors"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(cat)}
                    title="Delete category"
                    className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-white rounded-lg transition-colors"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {categories.length === 0 && (
          <p className="text-sm text-slate-400 italic">No categories yet. Add one above.</p>
        )}
      </div>
    </div>
  );
};

export default CategoryManager;
