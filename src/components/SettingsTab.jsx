import React, { useState, useRef } from 'react';
import { Settings, DollarSign, Database, Home, Percent, Zap, Upload, Download, Plus, Trash2, Cloud, Edit2, Check, X, Cpu, Gauge, HardDrive, Tag, ChevronDown, AlertTriangle, FileSpreadsheet, FileText, FileJson, UploadCloud, Calendar, Store, RotateCcw } from 'lucide-react';
import Tooltip from './Tooltip';
import Accordion from './Accordion';
import SquareIntegration from './SquareIntegration';
import AnnualSummaryModal from './AnnualSummaryModal';
import CategoryManager from './CategoryManager';
import LocalBridgeSettings from './LocalBridgeSettings';
import { supabase } from '../supabaseClient';
import { DEFAULT_MARKETPLACE_CHANNELS, getMarketplaceChannels } from '../utils/marketplaceFees';
import generateUniqueId from '../utils/idGenerator';
import {
  downloadCSV,
  formatSalesCSV,
  formatEstimatesCSV,
  formatPrintedPartsCSV,
  formatConsumablesCSV,
  formatEventsCSV,
  formatMaterialsCSV,
  formatPrintersCSV,
  formatSubscriptionsCSV,
  downloadJSONBackup,
  parseJSONBackup,
} from '../utils/csvExport';

const InputBlock = ({ label, icon: Icon, type = "text", value, onChange, prefix }) => (
  <div className="space-y-2">
    <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1 flex items-center gap-2">
      {Icon && <Icon size={12} />} {label}
    </label>
    <div className="flex items-center bg-white border border-slate-200 rounded-2xl focus-within:ring-2 focus-within:ring-blue-500">
      {prefix && (
        <span className="px-4 font-bold text-slate-400 text-sm">
          {prefix}
        </span>
      )}
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`input-nested w-full ${prefix ? '' : 'px-6'} py-4 bg-transparent outline-none font-bold text-sm`}
      />
    </div>
  </div>
);

const MarketplaceChannelsManager = ({ library, saveToDisk }) => {
  const channels = getMarketplaceChannels(library);
  const [editingId, setEditingId] = useState(null);
  const [editData, setEditData] = useState({});
  const [showAddForm, setShowAddForm] = useState(false);
  const [newChannel, setNewChannel] = useState({
    name: '',
    percentFee: '',
    flatFee: '',
    feeOnShipping: true,
    notes: '',
  });

  const persistChannels = (nextChannels) => {
    saveToDisk({ ...library, marketplaceChannels: nextChannels });
  };

  const handleAdd = () => {
    if (!newChannel.name.trim()) return;
    const id = `${newChannel.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${generateUniqueId()}`;
    const created = {
      id,
      name: newChannel.name.trim(),
      percentFee: Math.max(0, parseFloat(newChannel.percentFee) || 0),
      flatFee: Math.max(0, parseFloat(newChannel.flatFee) || 0),
      feeOnShipping: Boolean(newChannel.feeOnShipping),
      supportsOffsiteAds: false,
      notes: newChannel.notes.trim(),
    };
    persistChannels([...channels, created]);
    setNewChannel({ name: '', percentFee: '', flatFee: '', feeOnShipping: true, notes: '' });
    setShowAddForm(false);
  };

  const saveEdit = () => {
    if (!String(editData.name || '').trim()) return;
    const updated = channels.map((ch) =>
      ch.id === editingId
        ? {
            ...ch,
            name: String(editData.name).trim(),
            percentFee: Math.max(0, parseFloat(editData.percentFee) || 0),
            flatFee: Math.max(0, parseFloat(editData.flatFee) || 0),
            feeOnShipping: Boolean(editData.feeOnShipping),
            notes: String(editData.notes || '').trim(),
          }
        : ch
    );
    persistChannels(updated);
    setEditingId(null);
  };

  const handleDelete = (ch) => {
    if (channels.length <= 1) return;
    if (window.confirm(`Remove "${ch.name}" fee preset?`)) {
      persistChannels(channels.filter((c) => c.id !== ch.id));
    }
  };

  const handleResetDefaults = () => {
    if (window.confirm('Reset marketplace fee presets back to defaults (Etsy, Shopify, eBay, Square)?')) {
      persistChannels(DEFAULT_MARKETPLACE_CHANNELS);
      setEditingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Default Estimated Shipping Cost */}
      <div className="p-4 sm:p-5 bg-amber-50/60 rounded-[1.5rem] border border-amber-200/80 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="text-[10px] font-black uppercase tracking-widest text-amber-700">
            Default Estimated Shipping Cost
          </div>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Pre-fills Shipping Label Cost on new Calculator quotes and online Sales (editable per item).
          </p>
        </div>
        <div className="flex items-center bg-white border border-amber-200 rounded-xl px-3 w-36 shrink-0">
          <span className="text-slate-400 font-bold text-sm">$</span>
          <input
            type="number"
            step="0.01"
            min="0"
            placeholder="0.00"
            value={library.defaultShippingCost ?? ''}
            onChange={(e) => {
              const val = e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0);
              saveToDisk({ ...library, defaultShippingCost: val });
            }}
            className="input-nested w-full py-2.5 pl-1.5 bg-transparent outline-none font-black text-sm text-slate-800"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-amber-700 bg-amber-50 w-fit px-3 py-1 rounded-full">
          <Store size={12} /> Sales Channels &amp; Fee Rates
        </div>
        <button
          type="button"
          onClick={handleResetDefaults}
          className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-blue-600 transition-colors"
        >
          <RotateCcw size={11} /> Reset Defaults
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3">
        {channels.map((ch) => (
          <div key={ch.id} className="p-4 sm:p-5 bg-slate-50/70 rounded-[1.5rem] border border-slate-100 flex flex-wrap items-center justify-between gap-3">
            {editingId === ch.id ? (
              <div className="flex flex-1 flex-wrap gap-2.5 items-center">
                <input
                  className="flex-1 min-w-[140px] px-3.5 py-2.5 bg-white rounded-xl border border-slate-200 font-bold text-sm outline-none"
                  value={editData.name}
                  onChange={(e) => setEditData({ ...editData, name: e.target.value })}
                  placeholder="Channel Name"
                />
                <div className="flex items-center gap-1 bg-white px-3 py-1 rounded-xl border border-slate-200">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="input-nested w-16 py-1.5 bg-transparent font-bold text-sm"
                    value={editData.percentFee}
                    onChange={(e) => setEditData({ ...editData, percentFee: e.target.value })}
                  />
                  <span className="text-slate-400 font-bold text-xs">%</span>
                </div>
                <div className="flex items-center gap-1 bg-white px-3 py-1 rounded-xl border border-slate-200">
                  <span className="text-slate-400 font-bold text-xs">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="input-nested w-16 py-1.5 bg-transparent font-bold text-sm"
                    value={editData.flatFee}
                    onChange={(e) => setEditData({ ...editData, flatFee: e.target.value })}
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 cursor-pointer px-2">
                  <input
                    type="checkbox"
                    checked={Boolean(editData.feeOnShipping)}
                    onChange={(e) => setEditData({ ...editData, feeOnShipping: e.target.checked })}
                    className="w-3.5 h-3.5 rounded"
                  />
                  Fee on shipping
                </label>
                <div className="flex gap-1 ml-auto">
                  <button type="button" onClick={saveEdit} className="p-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700"><Check size={15} /></button>
                  <button type="button" onClick={() => setEditingId(null)} className="p-2.5 bg-slate-200 text-slate-600 rounded-xl hover:bg-slate-300"><X size={15} /></button>
                </div>
              </div>
            ) : (
              <>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-black text-slate-800 text-sm">{ch.name}</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-100/80 text-amber-800 text-[10px] font-black">
                      {ch.percentFee}% + ${(ch.flatFee || 0).toFixed(2)}
                    </span>
                    {ch.feeOnShipping && (
                      <span className="text-[10px] font-bold text-slate-400">incl. shipping</span>
                    )}
                  </div>
                  {ch.notes && (
                    <p className="text-[11px] text-slate-400 font-medium mt-0.5">{ch.notes}</p>
                  )}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => { setEditingId(ch.id); setEditData(ch); }}
                    className="p-2.5 text-slate-400 hover:text-blue-600 hover:bg-white rounded-xl transition-all"
                  >
                    <Edit2 size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(ch)}
                    disabled={channels.length <= 1}
                    className="p-2.5 text-slate-400 hover:text-red-500 hover:bg-white rounded-xl transition-all disabled:opacity-30"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>

      {showAddForm ? (
        <div className="p-5 bg-slate-50 rounded-[1.5rem] border border-slate-200/80 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-blue-600">New Sales Channel</span>
            <button type="button" onClick={() => setShowAddForm(false)} className="text-slate-400 hover:text-slate-600"><X size={15} /></button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
            <input
              placeholder="Channel Name (e.g. TikTok Shop)"
              value={newChannel.name}
              onChange={(e) => setNewChannel({ ...newChannel, name: e.target.value })}
              className="sm:col-span-5 px-4 py-3 bg-white border border-slate-200 rounded-xl text-sm font-bold outline-none"
            />
            <div className="sm:col-span-2 flex items-center gap-1 px-3 bg-white border border-slate-200 rounded-xl">
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Fee %"
                value={newChannel.percentFee}
                onChange={(e) => setNewChannel({ ...newChannel, percentFee: e.target.value })}
                className="input-nested w-full py-3 bg-transparent text-sm font-bold outline-none"
              />
              <span className="text-slate-400 font-bold text-xs">%</span>
            </div>
            <div className="sm:col-span-2 flex items-center gap-1 px-3 bg-white border border-slate-200 rounded-xl">
              <span className="text-slate-400 font-bold text-xs">$</span>
              <input
                type="number"
                step="0.01"
                min="0"
                placeholder="Flat"
                value={newChannel.flatFee}
                onChange={(e) => setNewChannel({ ...newChannel, flatFee: e.target.value })}
                className="input-nested w-full py-3 bg-transparent text-sm font-bold outline-none"
              />
            </div>
            <label className="sm:col-span-3 inline-flex items-center gap-2 text-xs font-bold text-slate-600 cursor-pointer px-2">
              <input
                type="checkbox"
                checked={newChannel.feeOnShipping}
                onChange={(e) => setNewChannel({ ...newChannel, feeOnShipping: e.target.checked })}
                className="w-4 h-4 rounded"
              />
              Fee on shipping
            </label>
          </div>
          <button
            type="button"
            onClick={handleAdd}
            className="w-full py-3 bg-slate-900 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all"
          >
            Save Channel Preset
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setShowAddForm(true)}
          className="w-full py-3.5 bg-blue-50 text-blue-600 rounded-2xl font-bold text-xs uppercase tracking-wider hover:bg-blue-100 transition-all flex items-center justify-center gap-1.5"
        >
          <Plus size={14} /> Add Custom Sales Channel
        </button>
      )}
    </div>
  );
};

const HardwareFleet = ({ library, saveToDisk }) => {
  const [newPrinter, setNewPrinter] = useState({ name: '', makeModel: '', watts: 300, cost: 0, hoursOfLife: 0 });
  const [editingId, setEditingId] = useState(null);
  const [editData, setEditData] = useState({});
  const [showAddForm, setShowAddForm] = useState(false);

  const handleAdd = () => {
    if (!newPrinter.name && !newPrinter.makeModel) return;
    const updatedPrinters = [
      ...library.printers,
      {
        ...newPrinter,
        id: Date.now(),
        name: newPrinter.name || newPrinter.makeModel,
        watts: parseFloat(newPrinter.watts),
        cost: parseFloat(newPrinter.cost),
        hoursOfLife: parseFloat(newPrinter.hoursOfLife)
      }
    ];
    saveToDisk({ ...library, printers: updatedPrinters });
    setNewPrinter({ name: '', makeModel: '', watts: 300, cost: 0, hoursOfLife: 0 });
    setShowAddForm(false);
  };

  const saveEdit = () => {
    const updated = library.printers.map(p =>
      p.id === editingId ? {
        ...editData,
        watts: parseFloat(editData.watts),
        cost: parseFloat(editData.cost),
        hoursOfLife: parseFloat(editData.hoursOfLife)
      } : p
    );
    saveToDisk({ ...library, printers: updated });
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      {/* PRINTER LIST */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full mb-2">
          <HardDrive size={12} /> Active Hardware
        </div>
        
        <div className="grid grid-cols-1 gap-3">
          {library.printers.map((p) => (
            <div key={p.id} className="p-5 bg-slate-50/50 rounded-[2rem] border border-slate-100 transition-all flex items-center justify-between">
              {editingId === p.id ? (
                /* EDIT MODE */
                <div className="flex flex-1 gap-3 items-center">
                  <Tooltip text="The name of your 3D printer.">
                    <input className="flex-1 px-4 py-3 bg-white rounded-xl border font-bold text-sm outline-none" value={editData.name} onChange={e => setEditData({...editData, name: e.target.value})} />
                  </Tooltip>
                  <div className="flex items-center gap-2 bg-white px-3 py-1 rounded-xl border border-slate-200">
                    <Zap size={12} className="text-slate-300" />
                    <Tooltip text="The maximum power your printer draws in Watts.">
                      <input type="number" className="w-20 py-2 bg-transparent font-bold text-sm" value={editData.watts} onChange={e => setEditData({...editData, watts: e.target.value})} placeholder="Peak Power" />
                    </Tooltip>
                  </div>
                  <div className="flex items-center gap-2 bg-white px-3 py-1 rounded-xl border border-slate-200">
                    <span className="text-slate-300 font-bold">$</span>
                    <Tooltip text="The initial purchase cost of this printer. Used for calculating depreciation.">
                      <input type="number" className="input-nested w-20 py-2 bg-transparent font-bold text-sm" value={editData.cost} onChange={e => setEditData({...editData, cost: e.target.value})} placeholder="Cost" />
                    </Tooltip>
                  </div>
                  <div className="flex items-center gap-2 bg-white px-3 py-1 rounded-xl border border-slate-200">
                    <Tooltip text="The estimated total operational hours before this printer needs significant replacement or major repair. Used for calculating depreciation.">
                      <input type="number" className="w-20 py-2 bg-transparent font-bold text-sm" value={editData.hoursOfLife} onChange={e => setEditData({...editData, hoursOfLife: e.target.value})} placeholder="Hrs Life" />
                    </Tooltip>
                  </div>
                  <div className="flex gap-1">
                    <button onClick={saveEdit} className="p-3 bg-blue-600 text-white rounded-xl"><Check size={16}/></button>
                    <button onClick={() => setEditingId(null)} className="p-3 bg-slate-200 text-slate-600 rounded-xl"><X size={16}/></button>
                  </div>
                </div>
              ) : (
                /* VIEW MODE */
                <>
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-white shadow-sm border border-slate-100 flex items-center justify-center text-blue-600">
                      <Gauge size={24} />
                    </div>
                    <div>
                      <h3 className="font-black text-slate-800 uppercase text-xs leading-none">
                        {p.name}
                      </h3>
                      <div className="flex items-center gap-3 mt-1.5 flex-wrap">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1">
                          <Zap size={10} /> {p.watts}W
                        </p>
                        <span className="w-1 h-1 bg-slate-200 rounded-full" />
                        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                          ${p.cost?.toLocaleString() || 0}
                        </p>
                        <span className="w-1 h-1 bg-slate-200 rounded-full" />
                        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                          {p.hoursOfLife?.toLocaleString() || 0} hrs life
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => { setEditingId(p.id); setEditData(p); }} className="p-3 text-slate-400 hover:text-blue-600 hover:bg-white rounded-xl transition-all"><Edit2 size={16} /></button>
                    <button onClick={() => library.printers.length > 1 && saveToDisk({...library, printers: library.printers.filter(x => x.id !== p.id)})} className="p-3 text-slate-400 hover:text-red-500 hover:bg-white rounded-xl transition-all"><Trash2 size={16} /></button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ADD NEW PRINTER - Collapsible */}
      <div className="border border-slate-100 rounded-2xl overflow-hidden">
        <button
          onClick={() => setShowAddForm(!showAddForm)}
          className="w-full flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100 transition-all"
        >
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600">
            <Plus size={12} /> Add Machine
          </div>
          <ChevronDown size={16} className={`text-slate-400 transition-transform ${showAddForm ? 'rotate-180' : ''}`} />
        </button>
        {showAddForm && (
          <div className="p-4 border-t border-slate-100 space-y-3">
            {/* Line 1: Machine Name | Make and Model */}
            <div className="flex gap-2">
              <input
                placeholder="Machine Name (e.g. Shop Printer 1)"
                value={newPrinter.name}
                onChange={(e) => setNewPrinter({...newPrinter, name: e.target.value})}
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-100 rounded-xl outline-none font-bold text-sm"
              />
              <input
                placeholder="Make & Model (e.g. Bambu Lab X1C)"
                value={newPrinter.makeModel}
                onChange={(e) => setNewPrinter({...newPrinter, makeModel: e.target.value})}
                className="flex-1 px-3 py-2 bg-slate-50 border border-slate-100 rounded-xl outline-none font-bold text-sm"
              />
            </div>
            {/* Line 2: Wattage | Price | Lifespan | Add */}
            <div className="flex gap-2 items-center">
              <div className="flex-1 flex items-center gap-1 px-3 py-2 bg-white border border-slate-200 rounded-xl">
                <Zap size={12} className="text-slate-400" />
                <input
                  type="number"
                  placeholder="Watts"
                  value={newPrinter.watts}
                  onChange={(e) => setNewPrinter({...newPrinter, watts: e.target.value})}
                  className="input-nested w-full bg-transparent outline-none font-bold text-sm"
                />
              </div>
              <div className="flex-1 flex items-center gap-1 px-3 py-2 bg-white border border-slate-200 rounded-xl">
                <span className="text-slate-400 font-bold text-sm">$</span>
                <input
                  type="number"
                  placeholder="Price"
                  value={newPrinter.cost}
                  onChange={(e) => setNewPrinter({...newPrinter, cost: e.target.value})}
                  className="input-nested w-full bg-transparent outline-none font-bold text-sm"
                />
              </div>
              <div className="flex-1 flex items-center gap-1 px-3 py-2 bg-white border border-slate-200 rounded-xl">
                <input
                  type="number"
                  placeholder="Lifespan"
                  value={newPrinter.hoursOfLife}
                  onChange={(e) => setNewPrinter({...newPrinter, hoursOfLife: e.target.value})}
                  className="input-nested w-full bg-transparent outline-none font-bold text-sm"
                />
                <span className="text-slate-400 font-bold text-xs">hrs</span>
              </div>
              <button onClick={handleAdd} className="px-6 py-2 bg-slate-900 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all">
                Add
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const SettingsTab = ({ library, saveToDisk, history, session, tierLimits, onUpgradeClick }) => {
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [deleteSelections, setDeleteSelections] = useState({
    quotes: true,
    materials: true,
    printers: true,
    inventory: true,
    consumables: true,
    events: true,
    sales: true,
    subscriptions: true,
    expenses: true,
    categories: true,
  });
  const [restoreStatus, setRestoreStatus] = useState(null); // null | 'success' | 'error'
  const [restoreError, setRestoreError] = useState('');
  const [showAnnualSummary, setShowAnnualSummary] = useState(false);
  const fileInputRef = useRef(null);

  const updateSetting = (key, value) => {
    saveToDisk({ ...library, [key]: value });
  };

  const handleRestore = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = parseJSONBackup(event.target.result);
      if (result.valid) {
        if (window.confirm('This will replace all your current data with the backup. Continue?')) {
          saveToDisk(result.data.library, result.data.history);
          setRestoreStatus('success');
          setTimeout(() => setRestoreStatus(null), 3000);
        }
      } else {
        setRestoreError(result.error);
        setRestoreStatus('error');
        setTimeout(() => setRestoreStatus(null), 5000);
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // Reset so same file can be selected again
  };

  const toggleSelection = (key) => {
    setDeleteSelections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const selectedCount = Object.values(deleteSelections).filter(Boolean).length;

  const handleReset = () => {
    const newLibrary = { ...library };
    let newHistory = [...history];

    if (deleteSelections.quotes) {
      newHistory = [];
      newLibrary.nextQuoteNo = 1001;
    }
    if (deleteSelections.materials) {
      newLibrary.filaments = [{ id: 1, name: "Matte PLA", colorName: "Black", price: 22, grams: 1000, color: "#3b82f6" }];
    }
    if (deleteSelections.printers) {
      newLibrary.printers = [{ id: 1, name: "Bambu Lab X1C", watts: 350 }];
    }
    if (deleteSelections.inventory) {
      newLibrary.printedParts = [];
    }
    if (deleteSelections.consumables) {
      newLibrary.inventory = [];
    }
    if (deleteSelections.events) {
      newLibrary.events = [];
    }
    if (deleteSelections.sales) {
      newLibrary.sales = [];
    }
    if (deleteSelections.subscriptions) {
      newLibrary.subscriptions = [];
    }
    if (deleteSelections.expenses) {
      newLibrary.expenses = [];
    }
    if (deleteSelections.categories) {
      newLibrary.categories = ["Client Work", "Prototypes", "Personal"];
    }

    saveToDisk(newLibrary, newHistory);
    setResetModalOpen(false);
    setResetConfirmText('');
    setDeleteSelections({
      quotes: true,
      materials: true,
      printers: true,
      inventory: true,
      consumables: true,
      events: true,
      sales: true,
      subscriptions: true,
      expenses: true,
      categories: true,
    });
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">

      {/* HEADER */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tight text-slate-800 flex items-center gap-3">
            <Settings className="text-blue-600" size={28} /> Studio Settings
          </h2>
          <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Configure your global rates and studio identity</p>
        </div>
      </div>

      <div className="bg-white rounded-[2rem] p-6 shadow-sm border border-slate-100 space-y-4">
        <Accordion title="Square Integration">
          {tierLimits?.squareSync ? (
            <SquareIntegration
              session={session}
              library={library}
              saveToDisk={saveToDisk}
            />
          ) : (
            <div className="p-6 bg-slate-50 rounded-2xl text-center space-y-4">
              <p className="text-slate-600">Square integration is available on the Pro plan.</p>
              <button
                onClick={onUpgradeClick}
                className="px-6 py-3 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition"
              >
                Upgrade to Pro
              </button>
            </div>
          )}
        </Accordion>

        <Accordion title="Branding">
          <div className="space-y-6">
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
              <Home size={12} /> Branding
            </div>
            <Tooltip text="Your studio's name, displayed at the top of the application.">
              <InputBlock
                label="Studio Name"
                value={library.shopName}
                onChange={(val) => updateSetting('shopName', val)}
              />
            </Tooltip>
          </div>
        </Accordion>

        <Accordion title="Financial Rates">
          <div className="space-y-6">
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
              <DollarSign size={12} /> Financial Rates
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
              <Tooltip text="Multiplier applied to print hours for the time-based pricing strategy. E.g., 2.00 means $2 per print hour.">
                <InputBlock 
                  label="Print Hour Multiplier" 
                  prefix="$" 
                  type="number" 
                  value={library.shopHourlyRate} 
                  onChange={(val) => updateSetting('shopHourlyRate', parseFloat(val))} 
                />
              </Tooltip>
              <Tooltip text="Your personal hourly labor rate. This is factored into job costs when labor minutes are entered.">
                <InputBlock 
                  label="Labor Rate (Your Pay)" 
                  prefix="$" 
                  type="number" 
                  value={library.laborRate} 
                  onChange={(val) => updateSetting('laborRate', parseFloat(val))} 
                />
              </Tooltip>
              <Tooltip text="The cost of electricity per kilowatt-hour (kWh) in your local currency. Used to calculate energy consumption costs.">
                <InputBlock 
                  label="Electricity Cost" 
                  prefix="$" 
                  type="number" 
                  value={library.kwhRate} 
                  onChange={(val) => updateSetting('kwhRate', parseFloat(val))} 
                />
              </Tooltip>
              <Tooltip text="The increment to which all final calculated prices will be rounded up. For example, '1' for nearest dollar, '5' for nearest five dollars.">
                <InputBlock
                  label="Price Rounding"
                  prefix="$"
                  type="number"
                  value={library.rounding}
                  onChange={(val) => updateSetting('rounding', parseFloat(val))}
                />
              </Tooltip>
            </div>
          </div>
        </Accordion>

        <Accordion title="Marketplace Fee Presets">
          <MarketplaceChannelsManager library={library} saveToDisk={saveToDisk} />
        </Accordion>

        <Accordion title="Categories">
          <CategoryManager library={library} history={history} saveToDisk={saveToDisk} />
        </Accordion>

        <Accordion title="Hardware Fleet">
          <HardwareFleet library={library} saveToDisk={saveToDisk} />
        </Accordion>

        <Accordion title="Local Print Bridge & File Library">
          <LocalBridgeSettings library={library} />
        </Accordion>

        <Accordion title="Your Data">
          <div className="space-y-5">
            {/* Stats */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                <span className="text-[8px] font-black text-slate-400 uppercase block mb-1">Quotes</span>
                <span className="text-xl font-black text-slate-800">{history.length}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                <span className="text-[8px] font-black text-slate-400 uppercase block mb-1">Materials</span>
                <span className="text-xl font-black text-slate-800">{library.filaments?.length || 0}</span>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
                <span className="text-[8px] font-black text-slate-400 uppercase block mb-1">Next Quote</span>
                <span className="text-xl font-black text-slate-800">#{library.nextQuoteNo}</span>
              </div>
            </div>

            {/* Annual Summary */}
            <div className="pt-4 border-t border-slate-100">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                <Calendar size={12} /> Tax Reports
              </p>
              <button
                onClick={() => setShowAnnualSummary(true)}
                className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-blue-700 text-white rounded-xl text-sm font-bold hover:from-blue-700 hover:to-blue-800 transition flex items-center justify-center gap-2"
              >
                <FileText size={16} /> Generate Annual Summary
              </button>
            </div>

            {/* Export CSV */}
            <div className="pt-4 border-t border-slate-100">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                <FileSpreadsheet size={12} /> Export CSV
              </p>
              <div className="grid grid-cols-3 gap-2">
                <button
                  onClick={() => downloadCSV('quotes.csv', formatEstimatesCSV(history, library.events || []))}
                  className="py-2 px-3 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 transition"
                >
                  Quotes
                </button>
                <button
                  onClick={() => downloadCSV('sales.csv', formatSalesCSV(library.sales || [], library.events || []))}
                  className="py-2 px-3 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 transition"
                >
                  Sales
                </button>
                <button
                  onClick={() => downloadCSV('events.csv', formatEventsCSV(library.events || [], library.sales || [], history))}
                  className="py-2 px-3 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 transition"
                >
                  Events
                </button>
                <button
                  onClick={() => downloadCSV('inventory.csv', formatPrintedPartsCSV(library.printedParts || []))}
                  className="py-2 px-3 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 transition"
                >
                  Inventory
                </button>
                <button
                  onClick={() => downloadCSV('consumables.csv', formatConsumablesCSV(library.inventory || []))}
                  className="py-2 px-3 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 transition"
                >
                  Consumables
                </button>
                <button
                  onClick={() => downloadCSV('materials.csv', formatMaterialsCSV(library.filaments || []))}
                  className="py-2 px-3 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 transition"
                >
                  Materials
                </button>
                <button
                  onClick={() => downloadCSV('subscriptions.csv', formatSubscriptionsCSV(library.subscriptions || []))}
                  className="py-2 px-3 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 transition"
                >
                  Subscriptions
                </button>
              </div>
            </div>

            {/* Backup & Restore */}
            <div className="pt-4 border-t border-slate-100">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                <FileJson size={12} /> Backup & Restore
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => downloadJSONBackup(library, history)}
                  className="py-2 px-3 bg-blue-50 text-blue-600 rounded-lg text-xs font-bold hover:bg-blue-100 transition flex items-center justify-center gap-1"
                >
                  <Download size={14} /> Download Backup
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="py-2 px-3 bg-slate-100 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-200 transition flex items-center justify-center gap-1"
                >
                  <UploadCloud size={14} /> Restore Backup
                </button>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleRestore}
                className="hidden"
              />
              {restoreStatus === 'success' && (
                <p className="text-xs text-green-600 mt-2 flex items-center gap-1">
                  <Check size={14} /> Data restored successfully!
                </p>
              )}
              {restoreStatus === 'error' && (
                <p className="text-xs text-red-600 mt-2 flex items-center gap-1">
                  <X size={14} /> {restoreError}
                </p>
              )}
            </div>

            {/* Delete */}
            <div className="pt-4 border-t border-slate-100">
              <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 flex items-center gap-1">
                <Trash2 size={12} /> Danger Zone
              </p>
              <button
                onClick={() => setResetModalOpen(true)}
                className="w-full py-2 bg-red-50 text-red-600 rounded-lg font-bold text-xs hover:bg-red-100 transition"
              >
                Delete Data...
              </button>
            </div>
          </div>
        </Accordion>
      </div>

      {/* Reset Confirmation Modal */}
      {resetModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setResetModalOpen(false)}>
          <div className="bg-white rounded-2xl p-5 max-w-sm w-full shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 mb-4">
              <div className="bg-red-100 w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="text-red-600" size={20} />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">Delete Data</h3>
                <p className="text-xs text-slate-500">Select what to delete</p>
              </div>
            </div>

            <div className="mb-4">
              <div className="flex items-center justify-between mb-1">
                <button
                  onClick={() => {
                    const allSelected = selectedCount === 10;
                    setDeleteSelections({
                      quotes: !allSelected,
                      materials: !allSelected,
                      printers: !allSelected,
                      inventory: !allSelected,
                      consumables: !allSelected,
                      events: !allSelected,
                      sales: !allSelected,
                      subscriptions: !allSelected,
                      expenses: !allSelected,
                      categories: !allSelected,
                    });
                  }}
                  className="text-[10px] font-bold text-slate-400 hover:text-slate-600 uppercase tracking-wide"
                >
                  {selectedCount === 10 ? 'Deselect All' : 'Select All'}
                </button>
                <span className="text-[10px] text-slate-400">{selectedCount} selected</span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {[
                  { key: 'quotes', label: 'Quotes', count: history.length },
                  { key: 'materials', label: 'Materials', count: library.filaments?.length || 0 },
                  { key: 'printers', label: 'Printers', count: library.printers?.length || 0 },
                  { key: 'inventory', label: 'Printed Parts', count: library.printedParts?.length || 0 },
                  { key: 'consumables', label: 'Supplies', count: library.inventory?.length || 0 },
                  { key: 'events', label: 'Events', count: library.events?.length || 0 },
                  { key: 'sales', label: 'Sales', count: library.sales?.length || 0 },
                  { key: 'subscriptions', label: 'Subscriptions', count: library.subscriptions?.length || 0 },
                  { key: 'expenses', label: 'Expenses', count: library.expenses?.length || 0 },
                  { key: 'categories', label: 'Categories', count: library.categories?.length || 0 },
                ].map(({ key, label, count }) => (
                  <label
                    key={key}
                    className={`flex items-center gap-2 px-2 py-1 rounded cursor-pointer transition text-xs ${
                      deleteSelections[key] ? 'bg-red-50 text-red-700' : 'text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={deleteSelections[key]}
                      onChange={() => toggleSelection(key)}
                      className="w-3 h-3 rounded border-slate-300 text-red-600 focus:ring-red-500"
                    />
                    <span className="flex-1 truncate">{label}</span>
                    <span className="font-mono text-[10px] opacity-60">{count}</span>
                  </label>
                ))}
              </div>
            </div>

            {selectedCount > 0 && (
              <div className="mb-4">
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  Type <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded text-[10px]">DELETE</span> to confirm
                </label>
                <input
                  type="text"
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono text-center text-sm focus:border-red-500 focus:outline-none"
                />
              </div>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => { setResetModalOpen(false); setResetConfirmText(''); }}
                className="flex-1 py-2 bg-slate-100 text-slate-600 rounded-lg text-sm font-bold hover:bg-slate-200 transition"
              >
                Cancel
              </button>
              <button
                onClick={handleReset}
                disabled={selectedCount === 0 || resetConfirmText !== 'DELETE'}
                className={`flex-1 py-2 rounded-lg text-sm font-bold transition ${
                  selectedCount > 0 && resetConfirmText === 'DELETE'
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-slate-100 text-slate-300 cursor-not-allowed'
                }`}
              >
                Delete {selectedCount > 0 ? `(${selectedCount})` : ''}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Annual Summary Modal */}
      {showAnnualSummary && (
        <AnnualSummaryModal
          library={library}
          history={history}
          sales={library.sales || []}
          onClose={() => setShowAnnualSummary(false)}
        />
      )}
    </div>
  );
};

export default SettingsTab;