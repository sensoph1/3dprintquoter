import React, { useState, useRef } from 'react';
import {
  Plus, Trash2, Edit2, Check, X,
  RefreshCw, AlertCircle, Copy, Layers
} from 'lucide-react';
import generateUniqueId from '../utils/idGenerator';
import Tooltip from './Tooltip';

const LOW_FILAMENT_GRAMS = 100;

const FilamentsTab = ({ library, saveToDisk }) => {
  const filaments = library.filaments || [];
  const [newFilament, setNewFilament] = useState({
    name: '',
    colorName: '',
    price: '',
    grams: 1000,
    color: '#3b82f6',
  });
  const [editingId, setEditingId] = useState(null);
  const [editData, setEditData] = useState({});
  const [highlightedId, setHighlightedId] = useState(null);
  const highlightTimerRef = useRef(null);

  const lowSpools = filaments.filter(f => (parseFloat(f.grams) || 0) < LOW_FILAMENT_GRAMS);

  const jumpToSpool = (id) => {
    setHighlightedId(id);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightedId(null), 2200);
    document.getElementById(`filament-card-${id}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  };

  const handleAdd = (e) => {
    e.preventDefault();
    if (!newFilament.name.trim() || !newFilament.price) return;
    const updatedFilaments = [
      ...filaments,
      {
        ...newFilament,
        name: newFilament.name.trim(),
        colorName: newFilament.colorName.trim(),
        id: generateUniqueId(),
        price: parseFloat(newFilament.price) || 0,
        grams: Math.max(0, parseFloat(newFilament.grams) || 0),
      },
    ];
    saveToDisk({ ...library, filaments: updatedFilaments });
    setNewFilament({ name: '', colorName: '', price: '', grams: 1000, color: '#3b82f6' });
  };

  const handleDuplicate = (f) => {
    const duplicated = { ...f, id: generateUniqueId(), name: `${f.name} (Copy)` };
    saveToDisk({ ...library, filaments: [...filaments, duplicated] });
    setEditingId(duplicated.id);
    setEditData(duplicated);
  };

  const saveEdit = () => {
    const updated = filaments.map(f =>
      f.id === editingId
        ? {
            ...editData,
            price: parseFloat(editData.price) || 0,
            grams: Math.max(0, parseFloat(editData.grams) || 0),
          }
        : f
    );
    saveToDisk({ ...library, filaments: updated });
    setEditingId(null);
  };

  const handleRefill = (id) => {
    const amount = window.prompt('Enter new weight (grams):', '1000');
    if (amount !== null) {
      const parsed = Math.max(0, parseFloat(amount) || 0);
      const updated = filaments.map(f => (f.id === id ? { ...f, grams: parsed } : f));
      saveToDisk({ ...library, filaments: updated });
    }
  };

  const handleDelete = (f) => {
    if (filaments.length <= 1) return;
    if (window.confirm(`Remove "${f.name}${f.colorName ? ` — ${f.colorName}` : ''}"?`)) {
      saveToDisk({ ...library, filaments: filaments.filter(x => x.id !== f.id) });
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">
      {/* HEADER */}
      <div className="flex flex-wrap justify-between items-center gap-4">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tight text-slate-800 flex items-center gap-3">
            <Layers className="text-blue-600" size={28} /> Filaments
          </h2>
          <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">
            Track spool inventory, colors & remaining weight
          </p>
        </div>
        <div className="text-right">
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">Registered Spools</span>
          <span className="text-xl font-black text-slate-800">{filaments.length}</span>
        </div>
      </div>

      {/* LOW SPOOL ALERT */}
      {lowSpools.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
          <AlertCircle className="text-amber-500 flex-shrink-0 mt-0.5" size={18} />
          <div>
            <div className="font-black text-amber-800 text-sm uppercase tracking-wide">Low Filament Alert</div>
            <div className="text-sm text-amber-700 mt-1 space-y-1">
              {lowSpools.map(f => (
                <div key={f.id}>
                  <button
                    type="button"
                    onClick={() => jumpToSpool(f.id)}
                    className="text-left hover:underline focus:outline-none group"
                    title="Jump to spool"
                  >
                    <span className="font-bold group-hover:text-amber-900">
                      {f.name}{f.colorName ? ` — ${f.colorName}` : ''}
                    </span>
                    {' — '}
                    <span>{(parseFloat(f.grams) || 0).toFixed(0)}g left</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ADD NEW SPOOL */}
      <form onSubmit={handleAdd} className="bg-slate-50 rounded-[2rem] p-6 border border-slate-100 space-y-4">
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
          <Plus size={12} /> Add New Spool
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
          <div className="lg:col-span-4">
            <Tooltip text="The brand or type of filament (e.g., Polymaker PLA, Hatchbox PETG).">
              <input
                placeholder="Brand / Material (e.g. Polymaker PLA)"
                value={newFilament.name}
                onChange={(e) => setNewFilament({ ...newFilament, name: e.target.value })}
                className="w-full px-4 py-4 bg-white border border-slate-200 rounded-2xl outline-none font-bold text-sm"
              />
            </Tooltip>
          </div>
          <div className="lg:col-span-3">
            <Tooltip text="The specific color of the filament (e.g., Galaxy Black, Azure Blue).">
              <input
                placeholder="Color Name"
                value={newFilament.colorName}
                onChange={(e) => setNewFilament({ ...newFilament, colorName: e.target.value })}
                className="w-full px-4 py-4 bg-white border border-slate-200 rounded-2xl outline-none font-bold text-sm"
              />
            </Tooltip>
          </div>
          <div className="lg:col-span-2 flex items-center gap-2 px-4 bg-white border border-slate-200 rounded-2xl">
            <span className="text-slate-400 font-bold">$</span>
            <Tooltip text="The cost of the entire spool of filament.">
              <input
                type="number"
                step="0.01"
                placeholder="Price"
                value={newFilament.price}
                onChange={(e) => setNewFilament({ ...newFilament, price: e.target.value })}
                className="input-nested w-full py-4 bg-transparent outline-none font-bold text-sm"
              />
            </Tooltip>
          </div>
          <div className="lg:col-span-2 flex items-center gap-2 px-4 bg-white border border-slate-200 rounded-2xl">
            <span className="text-slate-400 font-bold">g</span>
            <Tooltip text="The total weight of the filament spool in grams (e.g., 1000g, 750g).">
              <input
                type="number"
                placeholder="Weight"
                value={newFilament.grams}
                onChange={(e) => setNewFilament({ ...newFilament, grams: e.target.value })}
                className="input-nested w-full py-4 bg-transparent outline-none font-bold text-sm"
              />
            </Tooltip>
          </div>
          <div className="lg:col-span-1 flex justify-center">
            <Tooltip text="Visual swatch color">
              <input
                type="color"
                value={newFilament.color}
                onChange={(e) => setNewFilament({ ...newFilament, color: e.target.value })}
                className="w-11 h-11 border border-slate-200 bg-white cursor-pointer rounded-xl p-1"
              />
            </Tooltip>
          </div>
        </div>
        <button
          type="submit"
          className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all"
        >
          Register Spool
        </button>
      </form>

      {/* FILAMENT LIST */}
      <div className="grid grid-cols-1 gap-4">
        {filaments.map((f) => {
          const grams = parseFloat(f.grams) || 0;
          const price = parseFloat(f.price) || 0;
          const isLow = grams < LOW_FILAMENT_GRAMS;

          return (
            <div
              key={f.id}
              id={`filament-card-${f.id}`}
              className={`p-5 sm:p-6 rounded-[2rem] border transition-all flex items-center justify-between gap-4 ${
                highlightedId === f.id
                  ? 'border-blue-400 bg-blue-50 ring-2 ring-blue-400/40'
                  : isLow
                    ? 'border-red-100 bg-red-50/20'
                    : 'bg-slate-50/50 border-slate-100'
              }`}
            >
              {editingId === f.id ? (
                <div className="flex flex-1 gap-3 items-center flex-wrap">
                  <Tooltip text="The brand or type of filament.">
                    <input
                      className="flex-1 min-w-[150px] px-4 py-3 bg-white rounded-xl border font-bold text-sm outline-none"
                      value={editData.name}
                      onChange={e => setEditData({ ...editData, name: e.target.value })}
                    />
                  </Tooltip>
                  <Tooltip text="The specific color of the filament.">
                    <input
                      className="flex-1 min-w-[140px] px-4 py-3 bg-white rounded-xl border font-bold text-sm outline-none"
                      value={editData.colorName || ''}
                      onChange={e => setEditData({ ...editData, colorName: e.target.value })}
                    />
                  </Tooltip>
                  <Tooltip text="Visual swatch color.">
                    <input
                      type="color"
                      className="w-12 h-11 border-none bg-transparent cursor-pointer rounded-xl"
                      value={editData.color || '#3b82f6'}
                      onChange={e => setEditData({ ...editData, color: e.target.value })}
                    />
                  </Tooltip>
                  <Tooltip text="Spool cost ($).">
                    <input
                      type="number"
                      step="0.01"
                      className="w-24 px-3 py-3 bg-white rounded-xl border font-bold text-sm"
                      value={editData.price}
                      onChange={e => setEditData({ ...editData, price: e.target.value })}
                    />
                  </Tooltip>
                  <Tooltip text="Remaining grams.">
                    <input
                      type="number"
                      className="w-24 px-3 py-3 bg-white rounded-xl border font-bold text-sm"
                      value={editData.grams}
                      onChange={e => setEditData({ ...editData, grams: e.target.value })}
                    />
                  </Tooltip>
                  <div className="flex gap-2">
                    <button onClick={saveEdit} className="p-3 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-all">
                      <Check size={16} />
                    </button>
                    <button onClick={() => setEditingId(null)} className="p-3 bg-slate-200 text-slate-600 rounded-xl hover:bg-slate-300 transition-all">
                      <X size={16} />
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-4 min-w-0">
                    <div
                      className="w-12 h-12 rounded-2xl shadow-inner border-4 border-white flex-shrink-0 relative"
                      style={{ backgroundColor: f.color || '#3b82f6' }}
                    >
                      {isLow && <AlertCircle className="absolute -top-2 -right-2 text-red-500 bg-white rounded-full" size={16} />}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-black text-slate-800 uppercase text-xs leading-none truncate">
                        {f.name} — <span className="text-blue-600">{f.colorName || 'No Color Name'}</span>
                      </h3>
                      <p className={`text-[10px] font-bold uppercase tracking-widest mt-1.5 ${isLow ? 'text-red-500' : 'text-slate-400'}`}>
                        ${price.toFixed(2)} / {grams.toFixed(0)}g Remaining
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-1.5 flex-shrink-0">
                    <button
                      onClick={() => handleDuplicate(f)}
                      title="Duplicate spool"
                      className="p-3 text-slate-400 hover:text-blue-600 hover:bg-white rounded-xl transition-all"
                    >
                      <Copy size={16} />
                    </button>
                    <button
                      onClick={() => handleRefill(f.id)}
                      title="Refill spool weight"
                      className="p-3 text-slate-400 hover:text-green-600 hover:bg-white rounded-xl transition-all"
                    >
                      <RefreshCw size={16} />
                    </button>
                    <button
                      onClick={() => { setEditingId(f.id); setEditData(f); }}
                      title="Edit spool"
                      className="p-3 text-slate-400 hover:text-blue-600 hover:bg-white rounded-xl transition-all"
                    >
                      <Edit2 size={16} />
                    </button>
                    <button
                      onClick={() => handleDelete(f)}
                      disabled={filaments.length <= 1}
                      title={filaments.length <= 1 ? 'At least one filament is required' : 'Delete spool'}
                      className="p-3 text-slate-400 hover:text-red-500 hover:bg-white rounded-xl transition-all disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default FilamentsTab;
