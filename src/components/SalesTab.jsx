import React, { useState } from 'react';
import {
  ShoppingCart, Search, Trash2, ChevronDown, ChevronRight,
  Edit2, Check, X, Store
} from 'lucide-react';
import Accordion from './Accordion';
import generateUniqueId from '../utils/idGenerator';
import {
  getMarketplaceChannels,
  estimateSaleFees,
  getSaleChannelId,
  getSaleChannelLabel,
  computeSaleFinancials,
} from '../utils/marketplaceFees';

const GENERIC_SALE_NAMES = new Set([
  '',
  'unknown item',
  'custom amount',
  'custom item',
  'unnamed item',
]);

const isGenericSaleName = (name) =>
  GENERIC_SALE_NAMES.has(String(name || '').trim().toLowerCase());

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'card', label: 'Card' },
  { value: 'square', label: 'Square' },
  { value: 'venmo', label: 'Venmo' },
  { value: 'other', label: 'Other' },
];

const CHANNEL_BADGE_STYLES = {
  etsy: 'bg-amber-50 text-amber-700 border border-amber-200/70',
  shopify: 'bg-emerald-50 text-emerald-700 border border-emerald-200/70',
  ebay: 'bg-purple-50 text-purple-700 border border-purple-200/70',
  square: 'bg-blue-50 text-blue-600 border border-blue-200/70',
};

const SalesTab = ({ library, saveToDisk }) => {
  const sales = library.sales || [];
  const events = library.events || [];
  const printedParts = library.printedParts || [];
  const marketplaceChannels = getMarketplaceChannels(library);

  const [searchTerm, setSearchTerm] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [onlyUnlinked, setOnlyUnlinked] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [adjustStockOnLink, setAdjustStockOnLink] = useState(true);
  const [editingSaleId, setEditingSaleId] = useState(null);
  const [editSaleForm, setEditSaleForm] = useState(null);

  // Log Sale form state
  const [newSale, setNewSale] = useState({
    itemName: '',
    inventoryId: null,
    quantity: 1,
    unitPrice: '',
    paymentMethod: 'cash',
    channel: 'direct',
    offsiteAdsRate: 0,
    shippingCharged: '',
    shippingCost: '',
    marketplaceFees: '',
    feesAuto: true,
    eventId: '',
    notes: '',
  });
  const [inventorySearch, setInventorySearch] = useState('');
  const [showInventoryDropdown, setShowInventoryDropdown] = useState(false);

  const findChannel = (id) =>
    id && id !== 'direct' ? marketplaceChannels.find(c => c.id === id) || null : null;

  // Live auto-calculated fees for Log Sale form
  const newSaleQty = Math.max(1, parseInt(newSale.quantity, 10) || 1);
  const newSaleUnit = Math.max(0, parseFloat(newSale.unitPrice) || 0);
  const newSaleItemTotal = Math.round(newSaleQty * newSaleUnit * 100) / 100;
  const newSaleShipCharged = Math.max(0, parseFloat(newSale.shippingCharged) || 0);
  const newSaleShipCost = Math.max(0, parseFloat(newSale.shippingCost) || 0);
  const newSaleChannelObj = findChannel(newSale.channel);
  const newSaleAutoFees = estimateSaleFees({
    itemTotal: newSaleItemTotal,
    shippingCharged: newSaleShipCharged,
    channel: newSaleChannelObj,
    offsiteAdsRate: parseFloat(newSale.offsiteAdsRate) || 0,
  });
  const newSaleEffectiveFees = newSale.feesAuto
    ? newSaleAutoFees
    : Math.max(0, parseFloat(newSale.marketplaceFees) || 0);
  const newSaleNetPayout = newSaleItemTotal + newSaleShipCharged - newSaleEffectiveFees - newSaleShipCost;

  // Summary stats
  const salesFinancials = sales.map(s => computeSaleFinancials(s, printedParts));
  const totalRevenue = salesFinancials.reduce((sum, f) => sum + f.grossRevenue, 0);
  const totalNetPayout = salesFinancials.reduce((sum, f) => sum + f.netPayout, 0);
  const totalFeesAndShip = salesFinancials.reduce((sum, f) => sum + f.marketplaceFees + f.shippingCost, 0);
  const totalSalesCount = sales.length;
  const todayStr = new Date().toLocaleDateString();
  const itemsSoldToday = sales
    .filter(s => s.date === todayStr)
    .reduce((sum, s) => sum + (s.quantity || 0), 0);

  // Search/filter
  const unlinkedCount = sales.filter(s => !s.inventoryId).length;
  const filteredSales = sales.filter(s => {
    const matchesSearch = s.itemName.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesLinkFilter = !onlyUnlinked || !s.inventoryId;
    const matchesChannel = channelFilter === 'all' || getSaleChannelId(s) === channelFilter;
    return matchesSearch && matchesLinkFilter && matchesChannel;
  });

  // Inventory item selection
  const filteredParts = printedParts.filter(p =>
    p.name.toLowerCase().includes(inventorySearch.toLowerCase())
  );

  const selectInventoryItem = (part) => {
    setNewSale({
      ...newSale,
      itemName: part.name,
      inventoryId: part.id,
      unitPrice: part.unitPrice || part.priceByProfitMargin || '',
    });
    setInventorySearch('');
    setShowInventoryDropdown(false);
  };

  const handleLogSale = () => {
    if (!newSale.itemName || !newSale.unitPrice) return;

    const qty = Math.max(1, parseInt(newSale.quantity) || 1);
    const price = parseFloat(newSale.unitPrice) || 0;
    const itemTotal = Math.round(qty * price * 100) / 100;
    const channelId = newSale.channel || 'direct';
    const shippingCharged = Math.max(0, parseFloat(newSale.shippingCharged) || 0);
    const shippingCost = Math.max(0, parseFloat(newSale.shippingCost) || 0);
    const marketplaceFees = Math.max(0, newSaleEffectiveFees || 0);

    const sale = {
      id: `sale-${generateUniqueId()}-${Math.random().toString(36).substr(2, 6)}`,
      date: new Date().toLocaleDateString(),
      itemName: newSale.itemName,
      quantity: qty,
      unitPrice: price,
      total: itemTotal,
      paymentMethod: newSale.paymentMethod,
      channel: channelId,
      marketplaceFees,
      shippingCharged,
      shippingCost,
      eventId: newSale.eventId ? parseInt(newSale.eventId) : null,
      inventoryId: newSale.inventoryId,
      squareOrderId: null,
      squareSource: false,
      notes: newSale.notes,
    };

    let updatedLibrary = { ...library };
    const updatedSales = [sale, ...(library.sales || [])];
    updatedLibrary.sales = updatedSales;

    // Decrement inventory if linked to an inventory item
    if (newSale.inventoryId) {
      const updatedParts = library.printedParts.map(p => {
        if (p.id === newSale.inventoryId) {
          return { ...p, qty: Math.max(0, (p.qty || 0) - qty) };
        }
        return p;
      });
      updatedLibrary.printedParts = updatedParts;
    }

    saveToDisk(updatedLibrary);

    // Reset form
    setNewSale({
      itemName: '',
      inventoryId: null,
      quantity: 1,
      unitPrice: '',
      paymentMethod: 'cash',
      channel: 'direct',
      offsiteAdsRate: 0,
      shippingCharged: '',
      shippingCost: '',
      marketplaceFees: '',
      feesAuto: true,
      eventId: '',
      notes: '',
    });
  };

  const deleteSale = (id) => {
    if (window.confirm('Delete this sale record?')) {
      const updatedSales = sales.filter(s => s.id !== id);
      saveToDisk({ ...library, sales: updatedSales });
      if (editingSaleId === id) {
        setEditingSaleId(null);
        setEditSaleForm(null);
      }
    }
  };

  const startEditingSale = (sale) => {
    setExpandedId(sale.id);
    setEditingSaleId(sale.id);
    setEditSaleForm({
      itemName: sale.itemName || '',
      date: sale.date || '',
      quantity: sale.quantity ?? 1,
      unitPrice: sale.unitPrice ?? 0,
      paymentMethod: sale.paymentMethod || 'cash',
      channel: getSaleChannelId(sale),
      marketplaceFees: sale.marketplaceFees ?? 0,
      shippingCharged: sale.shippingCharged ?? 0,
      shippingCost: sale.shippingCost ?? 0,
      eventId: sale.eventId ? String(sale.eventId) : '',
      notes: sale.notes || '',
    });
  };

  const cancelEditingSale = () => {
    setEditingSaleId(null);
    setEditSaleForm(null);
  };

  const handleSaveSaleEdit = (sale) => {
    if (!editSaleForm || !String(editSaleForm.itemName || '').trim()) return;

    const oldQty = Math.max(1, parseInt(sale.quantity, 10) || 1);
    const nextQty = Math.max(1, parseInt(editSaleForm.quantity, 10) || 1);
    const nextUnitPrice = Math.max(0, parseFloat(editSaleForm.unitPrice) || 0);
    const nextTotal = Math.round(nextQty * nextUnitPrice * 100) / 100;
    const nextItemName = String(editSaleForm.itemName).trim();

    const updatedSales = sales.map(s =>
      s.id === sale.id
        ? {
            ...s,
            ...(s.squareSource && !s.originalItemName && s.itemName !== nextItemName
              ? { originalItemName: s.itemName }
              : {}),
            itemName: nextItemName,
            date: String(editSaleForm.date || s.date || '').trim() || s.date,
            quantity: nextQty,
            unitPrice: nextUnitPrice,
            total: nextTotal,
            paymentMethod: editSaleForm.paymentMethod || s.paymentMethod,
            channel: editSaleForm.channel || 'direct',
            marketplaceFees: Math.max(0, parseFloat(editSaleForm.marketplaceFees) || 0),
            shippingCharged: Math.max(0, parseFloat(editSaleForm.shippingCharged) || 0),
            shippingCost: Math.max(0, parseFloat(editSaleForm.shippingCost) || 0),
            eventId: editSaleForm.eventId ? parseInt(editSaleForm.eventId, 10) : null,
            notes: String(editSaleForm.notes || '').trim(),
          }
        : s
    );

    // If linked to an inventory item and quantity changed, adjust stock by delta when enabled
    let updatedParts = printedParts;
    if (adjustStockOnLink && sale.inventoryId && nextQty !== oldQty) {
      const qtyDelta = nextQty - oldQty;
      updatedParts = printedParts.map(p =>
        String(p.id) === String(sale.inventoryId)
          ? { ...p, qty: Math.max(0, (p.qty || 0) - qtyDelta) }
          : p
      );
    }

    saveToDisk({ ...library, sales: updatedSales, printedParts: updatedParts });
    setEditingSaleId(null);
    setEditSaleForm(null);
  };

  const handleRenameToLinked = (sale, linkedPart) => {
    if (!linkedPart || !linkedPart.name) return;
    const updatedSales = sales.map(s =>
      s.id === sale.id
        ? {
            ...s,
            ...(s.squareSource && !s.originalItemName && s.itemName !== linkedPart.name
              ? { originalItemName: s.itemName }
              : {}),
            itemName: linkedPart.name,
          }
        : s
    );
    saveToDisk({ ...library, sales: updatedSales });
  };

  const getEventName = (eventId) => {
    const event = events.find(e => e.id === eventId);
    return event ? event.name : null;
  };

  const getLinkedPart = (inventoryId) => {
    if (!inventoryId) return null;
    return printedParts.find(p => String(p.id) === String(inventoryId)) || null;
  };

  const sortedParts = [...printedParts].sort((a, b) =>
    (a.name || '').localeCompare(b.name || '')
  );

  const getPartPrice = (part) => part.sellingPrice ?? part.unitPrice ?? part.priceByProfitMargin ?? 0;

  const tokenize = (str) =>
    String(str || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(w => w.length >= 2);

  const getSuggestedParts = (sale) => {
    const saleName = (sale.itemName || '').trim().toLowerCase();
    const saleWords = tokenize(sale.itemName);
    const salePrice = parseFloat(sale.unitPrice) || 0;

    const scored = sortedParts.map(part => {
      const partName = (part.name || '').trim().toLowerCase();
      const partWords = tokenize(part.name);
      const catWords = tokenize(part.category);
      const partPrice = parseFloat(getPartPrice(part)) || 0;

      let score = 0;
      if (saleName && partName === saleName) score += 100;
      else if (saleName && partName && (partName.includes(saleName) || saleName.includes(partName))) score += 30;

      saleWords.forEach(sw => {
        if (partWords.includes(sw)) {
          score += 15;
        } else if (partWords.some(pw => pw.startsWith(sw) || sw.startsWith(pw))) {
          score += 8;
        } else if (catWords.includes(sw)) {
          score += 6;
        }
      });

      if (salePrice > 0 && partPrice > 0) {
        const diff = Math.abs(salePrice - partPrice);
        if (diff < 0.01) score += 25;
        else if (diff <= Math.max(1, salePrice * 0.1)) score += 12;
      }

      if ((part.qty || 0) > 0) score += 2;
      return { part, score };
    });

    const suggested = scored
      .filter(entry => entry.score >= 15)
      .sort((a, b) => b.score - a.score || (a.part.name || '').localeCompare(b.part.name || ''))
      .slice(0, 4)
      .map(entry => entry.part);

    const suggestedIds = new Set(suggested.map(p => p.id));
    const others = sortedParts.filter(p => !suggestedIds.has(p.id));
    return { suggested, others };
  };

  const handleLinkInventory = (sale, newInventoryIdRaw) => {
    const matchedPart = newInventoryIdRaw
      ? printedParts.find(p => String(p.id) === String(newInventoryIdRaw))
      : null;
    const newInventoryId = matchedPart ? matchedPart.id : null;

    if (String(newInventoryId ?? '') === String(sale.inventoryId ?? '')) return;

    const saleQty = Math.max(1, parseInt(sale.quantity) || 1);
    const shouldAutoRename = matchedPart && isGenericSaleName(sale.itemName);
    const updatedSales = sales.map(s =>
      s.id === sale.id
        ? {
            ...s,
            inventoryId: newInventoryId,
            ...(shouldAutoRename
              ? {
                  ...(s.squareSource && !s.originalItemName ? { originalItemName: s.itemName } : {}),
                  itemName: matchedPart.name,
                }
              : {}),
          }
        : s
    );

    let updatedParts = printedParts;
    if (adjustStockOnLink) {
      updatedParts = printedParts.map(p => {
        let nextQty = p.qty || 0;
        if (sale.inventoryId && String(p.id) === String(sale.inventoryId)) {
          nextQty += saleQty;
        }
        if (newInventoryId && String(p.id) === String(newInventoryId)) {
          nextQty = Math.max(0, nextQty - saleQty);
        }
        return nextQty !== (p.qty || 0) ? { ...p, qty: nextQty } : p;
      });
    }

    saveToDisk({ ...library, sales: updatedSales, printedParts: updatedParts });
  };

  const getPaymentLabel = (method) => {
    const pm = PAYMENT_METHODS.find(p => p.value === method);
    return pm ? pm.label : method;
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">
      {/* HEADER */}
      <div>
        <h2 className="text-2xl font-black uppercase tracking-tight text-slate-800 flex items-center gap-3">
          <ShoppingCart className="text-blue-600" size={28} /> Sales
        </h2>
        <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Track actual sales — manual entries and Square imports</p>
      </div>

      {/* SUMMARY STATS */}
      <div className={`grid gap-4 ${totalFeesAndShip > 0 ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-3'}`}>
        <div className="bg-blue-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest block mb-1">
            {totalFeesAndShip > 0 ? 'Gross Revenue' : 'Total Revenue'}
          </span>
          <span className="text-2xl font-black text-blue-600">${totalRevenue.toFixed(2)}</span>
        </div>
        {totalFeesAndShip > 0 && (
          <div className="bg-emerald-50 p-4 rounded-2xl text-center">
            <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest block mb-1">Net Payout</span>
            <span className="text-2xl font-black text-emerald-700">${totalNetPayout.toFixed(2)}</span>
            <span className="block text-[9px] font-bold text-amber-700 mt-0.5">
              Fees &amp; Ship: -${totalFeesAndShip.toFixed(2)}
            </span>
          </div>
        )}
        <div className="bg-slate-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">Total Sales</span>
          <span className="text-2xl font-black text-slate-800">{totalSalesCount}</span>
        </div>
        <div className="bg-green-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-green-400 uppercase tracking-widest block mb-1">Sold Today</span>
          <span className="text-2xl font-black text-green-600">{itemsSoldToday}</span>
        </div>
      </div>

      <div className="bg-white rounded-[2rem] p-6 shadow-sm border border-slate-100 space-y-6">
        {/* LOG SALE FORM */}
        <Accordion title="Log Sale">
          <div className="space-y-4">
            {/* Item name with inventory search */}
            <div className="relative">
              <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1 block mb-2">Item Name</label>
              <input
                type="text"
                placeholder="Search inventory or type item name..."
                value={inventorySearch || newSale.itemName}
                onChange={(e) => {
                  const val = e.target.value;
                  setInventorySearch(val);
                  setNewSale({ ...newSale, itemName: val, inventoryId: null });
                  setShowInventoryDropdown(val.length > 0);
                }}
                onFocus={() => {
                  if (inventorySearch.length > 0 || newSale.itemName.length > 0) {
                    setShowInventoryDropdown(true);
                  }
                }}
                className="w-full px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
              />
              {showInventoryDropdown && filteredParts.length > 0 && (
                <ul className="absolute z-10 w-full bg-white border border-slate-200 rounded-xl shadow-lg mt-1 max-h-48 overflow-y-auto">
                  {filteredParts.map(part => (
                    <li
                      key={part.id}
                      className="px-4 py-3 hover:bg-blue-50 cursor-pointer flex justify-between items-center"
                      onClick={() => selectInventoryItem(part)}
                    >
                      <div>
                        <div className="font-bold text-sm text-slate-800">{part.name}</div>
                        <div className="text-[10px] text-slate-400">Qty: {part.qty} in stock</div>
                      </div>
                      <div className="font-black text-blue-600 text-sm">${(part.unitPrice || part.priceByProfitMargin || 0).toFixed(2)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1 block mb-2">Quantity</label>
                <input
                  type="number"
                  min="1"
                  value={newSale.quantity}
                  onChange={(e) => setNewSale({ ...newSale, quantity: e.target.value })}
                  className="w-full px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1 block mb-2">Unit Price</label>
                <div className="flex items-center bg-white border border-slate-200 rounded-2xl">
                  <span className="px-4 font-bold text-slate-400 text-sm">$</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newSale.unitPrice}
                    onChange={(e) => setNewSale({ ...newSale, unitPrice: e.target.value })}
                    className="input-nested w-full py-4 pr-4 bg-transparent outline-none font-bold text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1 block mb-2">Channel</label>
                <select
                  value={newSale.channel}
                  onChange={(e) => {
                    const ch = e.target.value;
                    const defaultShip = parseFloat(library.defaultShippingCost) || 0;
                    const isShippedChannel = ch !== 'direct' && ch !== 'square';
                    setNewSale({
                      ...newSale,
                      channel: ch,
                      feesAuto: true,
                      offsiteAdsRate: 0,
                      shippingCost: isShippedChannel && !newSale.shippingCost && defaultShip > 0
                        ? String(defaultShip)
                        : (!isShippedChannel ? '' : newSale.shippingCost),
                      paymentMethod: ch === 'square' ? 'square' : ch !== 'direct' ? 'card' : newSale.paymentMethod,
                    });
                  }}
                  className="w-full px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                >
                  <option value="direct">Direct / In-Person</option>
                  {marketplaceChannels.map((ch) => (
                    <option key={ch.id} value={ch.id}>{ch.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1 block mb-2">Payment</label>
                <select
                  value={newSale.paymentMethod}
                  onChange={(e) => setNewSale({ ...newSale, paymentMethod: e.target.value })}
                  className="w-full px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                >
                  {PAYMENT_METHODS.map(pm => (
                    <option key={pm.value} value={pm.value}>{pm.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Marketplace Fees & Shipping (shown when online channel selected or values entered) */}
            {newSale.channel !== 'direct' && (
              <div className="p-4 bg-amber-50/70 border border-amber-200/80 rounded-2xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-[0.15em] text-amber-700 flex items-center gap-1.5">
                    <Store size={12} /> {newSaleChannelObj?.name || 'Marketplace'} Fees &amp; Shipping
                  </span>
                  {!newSale.feesAuto && (
                    <button
                      type="button"
                      onClick={() => setNewSale({ ...newSale, feesAuto: true, marketplaceFees: '' })}
                      className="text-[10px] font-black uppercase text-amber-700 bg-amber-200/70 hover:bg-amber-200 px-2 py-0.5 rounded-full"
                    >
                      Auto-calc Fees (${newSaleAutoFees.toFixed(2)})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="text-[9px] font-black uppercase tracking-widest text-amber-700/80 block mb-1">
                      Platform Fees ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newSale.feesAuto ? newSaleAutoFees.toFixed(2) : newSale.marketplaceFees}
                      onChange={(e) => setNewSale({ ...newSale, feesAuto: false, marketplaceFees: e.target.value })}
                      className="w-full px-3 py-2.5 bg-white border border-amber-200 rounded-xl text-sm font-bold text-slate-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-black uppercase tracking-widest text-amber-700/80 block mb-1">
                      Ship Charged ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={newSale.shippingCharged}
                      onChange={(e) => setNewSale({ ...newSale, shippingCharged: e.target.value })}
                      className="w-full px-3 py-2.5 bg-white border border-amber-200 rounded-xl text-sm font-bold text-slate-800 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] font-black uppercase tracking-widest text-amber-700/80 block mb-1">
                      Actual Ship Cost ($)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={newSale.shippingCost}
                      onChange={(e) => setNewSale({ ...newSale, shippingCost: e.target.value })}
                      className="w-full px-3 py-2.5 bg-white border border-amber-200 rounded-xl text-sm font-bold text-slate-800 outline-none"
                    />
                  </div>
                  {newSaleChannelObj?.supportsOffsiteAds && (
                    <div>
                      <label className="text-[9px] font-black uppercase tracking-widest text-amber-700/80 block mb-1">
                        Offsite Ads
                      </label>
                      <select
                        value={newSale.offsiteAdsRate}
                        onChange={(e) => setNewSale({ ...newSale, offsiteAdsRate: parseFloat(e.target.value) || 0, feesAuto: true })}
                        className="w-full px-3 py-2.5 bg-white border border-amber-200 rounded-xl text-sm font-bold text-slate-700 outline-none"
                      >
                        <option value={0}>Off (0%)</option>
                        <option value={12}>12%</option>
                        <option value={15}>15%</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Event link */}
            {events.length > 0 && (
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1 block mb-2">Event (optional)</label>
                <select
                  value={newSale.eventId}
                  onChange={(e) => setNewSale({ ...newSale, eventId: e.target.value })}
                  className="w-full px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                >
                  <option value="">No Event</option>
                  {events.map(event => (
                    <option key={event.id} value={event.id}>{event.name}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Notes */}
            <div>
              <label className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 ml-1 block mb-2">Notes (optional)</label>
              <input
                type="text"
                placeholder="Sale notes..."
                value={newSale.notes}
                onChange={(e) => setNewSale({ ...newSale, notes: e.target.value })}
                className="w-full px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
              />
            </div>

            {/* Total preview + submit */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-slate-500 space-y-0.5">
                <div>
                  Total: <span className="font-black text-blue-600 text-lg">
                    ${(newSaleItemTotal + newSaleShipCharged).toFixed(2)}
                  </span>
                </div>
                {(newSaleEffectiveFees > 0 || newSaleShipCost > 0) && (
                  <div className="text-xs font-bold text-slate-400">
                    Fees -${newSaleEffectiveFees.toFixed(2)}
                    {newSaleShipCost > 0 ? ` • Ship -$${newSaleShipCost.toFixed(2)}` : ''}
                    {' • '}
                    <span className="text-emerald-600 font-black">Net Payout: ${newSaleNetPayout.toFixed(2)}</span>
                  </div>
                )}
              </div>
              <button
                onClick={handleLogSale}
                disabled={!newSale.itemName || !newSale.unitPrice}
                className="px-8 py-4 bg-slate-900 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Log Sale
              </button>
            </div>
          </div>
        </Accordion>

        {/* SEARCH BAR & FILTER */}
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[220px]">
            <div className="flex items-center bg-white border border-slate-100 rounded-2xl shadow-sm focus-within:ring-2 focus-within:ring-blue-500">
              <Search className="ml-4 text-slate-400" size={18} />
              <input
                type="text"
                placeholder="Search sales by item name..."
                className="w-full pl-4 pr-4 py-4 bg-transparent outline-none font-medium text-sm"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="px-4 py-3.5 bg-white border border-slate-200 rounded-2xl font-black text-[10px] uppercase tracking-widest text-slate-600 outline-none"
          >
            <option value="all">All Channels</option>
            <option value="direct">Direct / In-Person</option>
            {marketplaceChannels.map((ch) => (
              <option key={ch.id} value={ch.id}>{ch.name}</option>
            ))}
          </select>
          {printedParts.length > 0 && (
            <button
              type="button"
              onClick={() => setOnlyUnlinked(!onlyUnlinked)}
              className={`px-4 py-3.5 rounded-2xl font-black text-[10px] uppercase tracking-widest transition-all whitespace-nowrap ${
                onlyUnlinked
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
              }`}
            >
              Unlinked Only ({unlinkedCount})
            </button>
          )}
        </div>

        {/* SALES TABLE */}
        <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50/50 border-b border-slate-100">
                <th className="py-4 px-3 sm:px-4 text-[10px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap">Date</th>
                <th className="py-4 px-3 sm:px-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Item</th>
                <th className="py-4 px-3 sm:px-4 text-[10px] font-black uppercase tracking-widest text-slate-400 text-right whitespace-nowrap">Qty</th>
                <th className="py-4 px-3 sm:px-4 text-[10px] font-black uppercase tracking-widest text-slate-400 text-right whitespace-nowrap">Unit</th>
                <th className="py-4 px-3 sm:px-4 text-[10px] font-black uppercase tracking-widest text-slate-400 text-right whitespace-nowrap">Total</th>
                <th className="py-4 px-3 sm:px-4 text-[10px] font-black uppercase tracking-widest text-slate-400 whitespace-nowrap">Payment</th>
                <th className="py-4 px-3 sm:px-4 text-[10px] font-black uppercase tracking-widest text-slate-400">Event</th>
                <th className="py-4 px-3 sm:px-4 text-right whitespace-nowrap"></th>
              </tr>
            </thead>
            <tbody>
              {filteredSales.length === 0 ? (
                <tr>
                  <td colSpan="8" className="p-20 text-center text-slate-400 font-bold italic">
                    {onlyUnlinked
                      ? (searchTerm ? 'No unlinked sales match your search.' : 'All sales are linked to inventory!')
                      : (searchTerm ? 'No sales match your search.' : 'No sales recorded yet.')}
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => {
                  const linkedPart = getLinkedPart(sale.inventoryId);
                  const saleFin = computeSaleFinancials(sale, printedParts);
                  const saleChannelId = getSaleChannelId(sale);
                  const saleChannelLabel = getSaleChannelLabel(sale, marketplaceChannels);
                  const { suggested, others } = expandedId === sale.id
                    ? getSuggestedParts(sale)
                    : { suggested: [], others: sortedParts };
                  return (
                  <React.Fragment key={sale.id}>
                    <tr
                      onClick={() => setExpandedId(expandedId === sale.id ? null : sale.id)}
                      className={`group cursor-pointer transition-colors hover:bg-slate-50 ${expandedId === sale.id ? 'bg-blue-50/30' : ''}`}
                    >
                      <td className="py-4 px-3 sm:px-4 whitespace-nowrap">
                        <div className="font-black text-slate-900 text-xs sm:text-sm">{sale.date}</div>
                      </td>
                      <td className="py-4 px-3 sm:px-4">
                        <div className="font-bold text-slate-700 text-sm flex items-center gap-1.5 flex-wrap">
                          {sale.itemName}
                          {saleChannelId !== 'direct' && (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                              CHANNEL_BADGE_STYLES[saleChannelId] || 'bg-slate-100 text-slate-600'
                            }`}>
                              {saleChannelLabel}
                            </span>
                          )}
                          {linkedPart ? (
                            <span
                              title={`Linked to: ${linkedPart.name}`}
                              className="inline-flex items-center px-2 py-0.5 bg-emerald-50 text-emerald-700 rounded-full text-[9px] font-black uppercase"
                            >
                              {linkedPart.name !== sale.itemName ? `Linked: ${linkedPart.name}` : 'In Inventory'}
                            </span>
                          ) : printedParts.length > 0 && (
                            <span className="inline-flex items-center px-2 py-0.5 bg-amber-50 text-amber-600 rounded-full text-[9px] font-black uppercase">
                              Unlinked
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-4 px-3 sm:px-4 text-right whitespace-nowrap">
                        <div className="font-bold text-slate-700 text-sm">{sale.quantity}</div>
                      </td>
                      <td className="py-4 px-3 sm:px-4 text-right whitespace-nowrap">
                        <div className="font-black text-slate-700 text-sm">${(sale.unitPrice || 0).toFixed(2)}</div>
                      </td>
                      <td className="py-4 px-3 sm:px-4 text-right whitespace-nowrap">
                        <div className="text-base font-black text-blue-600">${saleFin.grossRevenue.toFixed(2)}</div>
                        {saleFin.hasFeesOrShipping && (
                          <div className="text-[10px] font-bold text-emerald-600">
                            Net ${saleFin.netPayout.toFixed(2)}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-3 sm:px-4 whitespace-nowrap">
                        <span className="px-2 py-1 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-600">
                          {getPaymentLabel(sale.paymentMethod)}
                        </span>
                      </td>
                      <td className="py-4 px-3 sm:px-4">
                        <div className="text-xs sm:text-sm text-slate-500 max-w-[140px] truncate" title={sale.eventId ? getEventName(sale.eventId) || '' : ''}>
                          {sale.eventId ? getEventName(sale.eventId) || '—' : '—'}
                        </div>
                      </td>
                      <td className="py-4 px-3 sm:px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); startEditingSale(sale); }}
                            title="Edit sale"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition-all"
                          >
                            <Edit2 size={15} />
                          </button>
                          {expandedId === sale.id ? <ChevronDown size={18} className="text-blue-600" /> : <ChevronRight size={18} className="text-slate-300" />}
                        </div>
                      </td>
                    </tr>

                    {expandedId === sale.id && (
                      <tr className="bg-slate-50/50">
                        <td colSpan="8" className="p-6 border-t border-slate-100">
                          {editingSaleId === sale.id && editSaleForm ? (
                            <div className="space-y-4" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-600">
                                  Edit Sale Record
                                </span>
                                {linkedPart && linkedPart.name !== editSaleForm.itemName && (
                                  <button
                                    type="button"
                                    onClick={() => setEditSaleForm({ ...editSaleForm, itemName: linkedPart.name })}
                                    className="text-[11px] font-bold text-blue-600 hover:underline"
                                  >
                                    Use linked product name ({linkedPart.name})
                                  </button>
                                )}
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                                <div className="lg:col-span-4">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Item Name</label>
                                  <input
                                    type="text"
                                    value={editSaleForm.itemName}
                                    onChange={(e) => setEditSaleForm({ ...editSaleForm, itemName: e.target.value })}
                                    placeholder="Item name..."
                                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="lg:col-span-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Date</label>
                                  <input
                                    type="text"
                                    value={editSaleForm.date}
                                    onChange={(e) => setEditSaleForm({ ...editSaleForm, date: e.target.value })}
                                    placeholder="M/D/YYYY"
                                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="lg:col-span-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Qty</label>
                                  <input
                                    type="number"
                                    min="1"
                                    value={editSaleForm.quantity}
                                    onChange={(e) => setEditSaleForm({ ...editSaleForm, quantity: e.target.value })}
                                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="lg:col-span-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Unit Price ($)</label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={editSaleForm.unitPrice}
                                    onChange={(e) => setEditSaleForm({ ...editSaleForm, unitPrice: e.target.value })}
                                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                </div>

                                <div className="lg:col-span-2">
                                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Payment</label>
                                  <select
                                    value={editSaleForm.paymentMethod}
                                    onChange={(e) => setEditSaleForm({ ...editSaleForm, paymentMethod: e.target.value })}
                                    className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 outline-none"
                                  >
                                    {PAYMENT_METHODS.map(pm => (
                                      <option key={pm.value} value={pm.value}>{pm.label}</option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-amber-50/60 border border-amber-200/70 rounded-xl">
                                <div>
                                  <label className="text-[9px] font-black uppercase tracking-widest text-amber-700/80 block mb-1">Channel</label>
                                  <select
                                    value={editSaleForm.channel || 'direct'}
                                    onChange={(e) => {
                                      const nextChId = e.target.value;
                                      const nextChObj = findChannel(nextChId);
                                      const itemTot = (Math.max(1, parseInt(editSaleForm.quantity, 10) || 1)) * (Math.max(0, parseFloat(editSaleForm.unitPrice) || 0));
                                      const autoFee = estimateSaleFees({
                                        itemTotal: itemTot,
                                        shippingCharged: parseFloat(editSaleForm.shippingCharged) || 0,
                                        channel: nextChObj,
                                      });
                                      setEditSaleForm({
                                        ...editSaleForm,
                                        channel: nextChId,
                                        marketplaceFees: nextChId === 'direct' ? 0 : autoFee,
                                      });
                                    }}
                                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-bold text-slate-700 outline-none"
                                  >
                                    <option value="direct">Direct / In-Person</option>
                                    {marketplaceChannels.map((ch) => (
                                      <option key={ch.id} value={ch.id}>{ch.name}</option>
                                    ))}
                                  </select>
                                </div>
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="text-[9px] font-black uppercase tracking-widest text-amber-700/80">Fees ($)</label>
                                    {editSaleForm.channel && editSaleForm.channel !== 'direct' && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const itemTot = (Math.max(1, parseInt(editSaleForm.quantity, 10) || 1)) * (Math.max(0, parseFloat(editSaleForm.unitPrice) || 0));
                                          const autoFee = estimateSaleFees({
                                            itemTotal: itemTot,
                                            shippingCharged: parseFloat(editSaleForm.shippingCharged) || 0,
                                            channel: findChannel(editSaleForm.channel),
                                          });
                                          setEditSaleForm({ ...editSaleForm, marketplaceFees: autoFee });
                                        }}
                                        className="text-[9px] font-black text-amber-700 hover:underline uppercase"
                                      >
                                        Auto
                                      </button>
                                    )}
                                  </div>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={editSaleForm.marketplaceFees}
                                    onChange={(e) => setEditSaleForm({ ...editSaleForm, marketplaceFees: e.target.value })}
                                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-bold text-slate-800 outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="text-[9px] font-black uppercase tracking-widest text-amber-700/80 block mb-1">Ship Charged ($)</label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={editSaleForm.shippingCharged}
                                    onChange={(e) => setEditSaleForm({ ...editSaleForm, shippingCharged: e.target.value })}
                                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-bold text-slate-800 outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="text-[9px] font-black uppercase tracking-widest text-amber-700/80 block mb-1">Actual Ship Cost ($)</label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={editSaleForm.shippingCost}
                                    onChange={(e) => setEditSaleForm({ ...editSaleForm, shippingCost: e.target.value })}
                                    className="w-full px-3 py-2 bg-white border border-amber-200 rounded-xl text-xs font-bold text-slate-800 outline-none"
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {events.length > 0 && (
                                  <div>
                                    <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Event</label>
                                    <select
                                      value={editSaleForm.eventId}
                                      onChange={(e) => setEditSaleForm({ ...editSaleForm, eventId: e.target.value })}
                                      className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700"
                                    >
                                      <option value="">No Event</option>
                                      {events.map(event => (
                                        <option key={event.id} value={event.id}>{event.name}</option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                                <div className={events.length > 0 ? '' : 'sm:col-span-2'}>
                                  <label className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Notes</label>
                                  <input
                                    type="text"
                                    value={editSaleForm.notes}
                                    onChange={(e) => setEditSaleForm({ ...editSaleForm, notes: e.target.value })}
                                    placeholder="Sale notes..."
                                    className="w-full px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 outline-none focus:ring-2 focus:ring-blue-500"
                                  />
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <div className="text-xs font-bold text-slate-500">
                                  Updated Total:{' '}
                                  <span className="text-base font-black text-blue-600">
                                    ${((Math.max(1, parseInt(editSaleForm.quantity, 10) || 1)) * (Math.max(0, parseFloat(editSaleForm.unitPrice) || 0))).toFixed(2)}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={cancelEditingSale}
                                    className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-slate-200 text-slate-700 hover:bg-slate-300 text-xs font-black uppercase tracking-wider transition-colors"
                                  >
                                    <X size={13} /> Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={!String(editSaleForm.itemName || '').trim()}
                                    onClick={() => handleSaveSaleEdit(sale)}
                                    className="inline-flex items-center gap-1 px-5 py-2 rounded-xl bg-blue-600 text-white hover:bg-blue-700 text-xs font-black uppercase tracking-wider shadow-xs transition-colors disabled:opacity-40"
                                  >
                                    <Check size={13} /> Save Changes
                                  </button>
                                </div>
                              </div>
                            </div>
                          ) : (
                          <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
                            <div className="space-y-4 flex-1 min-w-0">
                              <div className="flex flex-wrap gap-6 items-start">
                                {/* Event Link */}
                                <div>
                                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 block mb-1">Link to Event</span>
                                  <select
                                    value={sale.eventId || ''}
                                    onChange={(e) => {
                                      const updatedSales = sales.map(s =>
                                        s.id === sale.id ? { ...s, eventId: e.target.value ? parseInt(e.target.value) : null } : s
                                      );
                                      saveToDisk({ ...library, sales: updatedSales });
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 min-w-[200px]"
                                  >
                                    <option value="">No Event</option>
                                    {events.map(event => (
                                      <option key={event.id} value={event.id}>{event.name}</option>
                                    ))}
                                  </select>
                                </div>

                                {/* Inventory Link */}
                                <div className="flex-1 min-w-[240px]">
                                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                    <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Link to Inventory Item</span>
                                    {linkedPart && linkedPart.name !== sale.itemName && (
                                      <button
                                        type="button"
                                        onClick={(e) => { e.stopPropagation(); handleRenameToLinked(sale, linkedPart); }}
                                        className="text-[10px] font-bold text-blue-600 hover:underline"
                                      >
                                        Rename sale to &ldquo;{linkedPart.name}&rdquo;
                                      </button>
                                    )}
                                  </div>
                                  {!sale.inventoryId && suggested.length > 0 && (
                                    <div className="mb-2.5 space-y-1.5" onClick={(e) => e.stopPropagation()}>
                                      <span className="text-[10px] font-bold text-blue-600 block">
                                        Suggested matches:
                                      </span>
                                      <div className="flex flex-wrap gap-1.5">
                                        {suggested.slice(0, 3).map(part => {
                                          const price = parseFloat(getPartPrice(part)) || 0;
                                          return (
                                            <button
                                              key={part.id}
                                              type="button"
                                              onClick={() => handleLinkInventory(sale, part.id)}
                                              className="px-3 py-1.5 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 rounded-xl text-xs font-bold transition-all text-left"
                                            >
                                              {part.name}
                                              <span className="opacity-70 font-medium">
                                                {' '}· ${price.toFixed(2)} · {part.qty ?? 0} left
                                              </span>
                                            </button>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                  <select
                                    value={sale.inventoryId || ''}
                                    onChange={(e) => handleLinkInventory(sale, e.target.value)}
                                    onClick={(e) => e.stopPropagation()}
                                    className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 min-w-[240px] max-w-full"
                                  >
                                    <option value="">Not linked</option>
                                    {sale.inventoryId && !linkedPart && (
                                      <option value={sale.inventoryId}>Removed item (ID: {sale.inventoryId})</option>
                                    )}
                                    {suggested.length > 0 ? (
                                      <>
                                        <optgroup label="Suggested Matches">
                                          {suggested.map(part => (
                                            <option key={part.id} value={part.id}>
                                              {part.name} (${(parseFloat(getPartPrice(part)) || 0).toFixed(2)} · {part.qty ?? 0} in stock)
                                            </option>
                                          ))}
                                        </optgroup>
                                        {others.length > 0 && (
                                          <optgroup label="All Inventory Items">
                                            {others.map(part => (
                                              <option key={part.id} value={part.id}>
                                                {part.name} ({part.qty ?? 0} in stock)
                                              </option>
                                            ))}
                                          </optgroup>
                                        )}
                                      </>
                                    ) : (
                                      sortedParts.map(part => (
                                        <option key={part.id} value={part.id}>
                                          {part.name} ({part.qty ?? 0} in stock)
                                        </option>
                                      ))
                                    )}
                                  </select>
                                  <label
                                    className="flex items-center gap-2 mt-2 cursor-pointer"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={adjustStockOnLink}
                                      onChange={(e) => setAdjustStockOnLink(e.target.checked)}
                                      className="!w-3.5 !h-3.5 !p-0 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                    />
                                    <span className="text-[11px] font-medium text-slate-500">
                                      Adjust inventory stock ({sale.inventoryId ? `restore old / deduct ${sale.quantity || 1}` : `-${sale.quantity || 1} on link`})
                                    </span>
                                  </label>
                                </div>
                              </div>
                              {saleFin.hasFeesOrShipping && (
                                <div className="flex flex-wrap gap-3 text-xs font-bold bg-amber-50/70 border border-amber-200/70 rounded-xl px-4 py-2.5 text-amber-900">
                                  <span>Channel: {saleChannelLabel}</span>
                                  {saleFin.shippingCharged > 0 && <span>• Ship Charged: +${saleFin.shippingCharged.toFixed(2)}</span>}
                                  {saleFin.marketplaceFees > 0 && <span>• Fees: -${saleFin.marketplaceFees.toFixed(2)}</span>}
                                  {saleFin.shippingCost > 0 && <span>• Label Cost: -${saleFin.shippingCost.toFixed(2)}</span>}
                                  <span className="text-emerald-700 font-black">• Net Payout: ${saleFin.netPayout.toFixed(2)}</span>
                                </div>
                              )}
                              {sale.notes && (
                                <div>
                                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Notes</span>
                                  <p className="text-sm text-slate-600 mt-1">{sale.notes}</p>
                                </div>
                              )}
                              {sale.squareOrderId && (
                                <div>
                                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Square Order</span>
                                  <p className="text-sm text-slate-600 mt-1 font-mono">
                                    {sale.squareOrderId}
                                    {sale.originalItemName && (
                                      <span className="font-sans text-xs text-slate-400 ml-2">
                                        (originally &ldquo;{sale.originalItemName}&rdquo;)
                                      </span>
                                    )}
                                  </p>
                                </div>
                              )}
                            </div>
                            <div className="flex flex-col items-end gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); startEditingSale(sale); }}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-600 hover:border-blue-400 hover:text-blue-600 transition-colors"
                              >
                                <Edit2 size={12} /> Edit Sale
                              </button>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); deleteSale(sale.id); }}
                                className="flex items-center gap-1 px-2 py-1 text-[9px] font-black uppercase text-red-400 hover:text-red-600 transition-colors"
                              >
                                <Trash2 size={12} /> Delete
                              </button>
                            </div>
                          </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SalesTab;
