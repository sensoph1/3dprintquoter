import React, { useState } from 'react';
import { Calculator, FileText, Store, ChevronDown, ChevronRight } from 'lucide-react';
import ComboBox from './ComboBox';
import Tooltip from './Tooltip';
import FileImportCard from './FileImportCard';
import { getJobPlates, getTotalJobHours } from '../utils/plateUtils';
import { calculateMarketplacePricing } from '../utils/marketplaceFees';

const CalculatorTab = ({ job, setJob, library, saveToDisk, stats, marketplaceChannels = [], marketplaceStats = null, requests = [] }) => {
  const [costView, setCostView] = useState('total');
  const [showChannelCompare, setShowChannelCompare] = useState(false);
  const update = (field, val) => setJob({ ...job, [field]: val });
  
  const updateExtra = (index, field, val) => {
    const newExtras = [...(job.extras || [])];
    newExtras[index] = { ...newExtras[index], [field]: val };
    setJob({ ...job, extras: newExtras });
  };

  const defaultFilamentId = library.filaments[0]?.id || 1;
  const jobPlates = getJobPlates(job, defaultFilamentId);
  const totalJobHours = getTotalJobHours(job);
  const isMultiPlate = jobPlates.length > 1;

  const updatePlates = (newPlates) => {
    const flatMaterials = newPlates.flatMap(p => p.materials || []);
    const hasPlateHours = newPlates.some(p => p.hours !== undefined);
    const totalHours = hasPlateHours
      ? newPlates.reduce((sum, p) => sum + (parseFloat(p.hours) || 0), 0)
      : (parseFloat(job.hours) || 0);
    setJob({ ...job, plates: newPlates, materials: flatMaterials, hours: totalHours });
  };

  const handleSinglePlateHoursChange = (hoursVal) => {
    const updatedPlates = jobPlates.map((plate, idx) =>
      idx === 0 ? { ...plate, hours: hoursVal } : plate
    );
    setJob({ ...job, hours: hoursVal, plates: updatedPlates });
  };

  const updatePlateHours = (plateIndex, hoursVal) => {
    const newPlates = jobPlates.map((plate, pIdx) => ({
      ...plate,
      hours: pIdx === plateIndex ? hoursVal : (plate.hours ?? 0)
    }));
    updatePlates(newPlates);
  };

  const updatePlateMat = (plateIndex, matIndex, field, val) => {
    const newPlates = jobPlates.map((plate, pIdx) => {
      if (pIdx !== plateIndex) return plate;
      const newMats = (plate.materials || []).map((mat, mIdx) =>
        mIdx === matIndex ? { ...mat, [field]: val } : mat
      );
      return { ...plate, materials: newMats };
    });
    updatePlates(newPlates);
  };

  const addPlateFilament = (plateIndex) => {
    const newPlates = jobPlates.map((plate, pIdx) =>
      pIdx === plateIndex
        ? { ...plate, materials: [...(plate.materials || []), { filamentId: defaultFilamentId, grams: 0 }] }
        : plate
    );
    updatePlates(newPlates);
  };

  const removePlateFilament = (plateIndex, matIndex) => {
    const newPlates = jobPlates.map((plate, pIdx) => {
      if (pIdx !== plateIndex) return plate;
      const newMats = [...(plate.materials || [])];
      newMats.splice(matIndex, 1);
      return { ...plate, materials: newMats };
    });
    updatePlates(newPlates);
  };

  const addPlate = () => {
    const normalizedExisting = jobPlates.map((plate, idx) => ({
      ...plate,
      hours: plate.hours ?? (idx === 0 ? (parseFloat(job.hours) || 0) : 0)
    }));
    updatePlates([
      ...normalizedExisting,
      { name: `Plate ${normalizedExisting.length + 1}`, hours: 0, materials: [{ filamentId: defaultFilamentId, grams: 0 }] }
    ]);
  };

  const removePlate = (plateIndex) => {
    if (jobPlates.length <= 1) return;
    const newPlates = jobPlates
      .filter((_, idx) => idx !== plateIndex)
      .map((plate, idx) => ({ ...plate, name: `Plate ${idx + 1}` }));
    updatePlates(newPlates);
  };

  const inventoryItems = library.inventory || [];
  const jobExtras = job.extras || [];

  return (
    <div className="space-y-8">
      {/* HEADER */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-black uppercase tracking-tight text-slate-800 flex items-center gap-3">
            <Calculator className="text-blue-600" size={28} /> Job Calculator
          </h2>
          <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">Configure print job details & pricing</p>
        </div>
      </div>

      {/* 3MF / STL / G-CODE FILE IMPORTER */}
      <FileImportCard job={job} setJob={setJob} library={library} saveToDisk={saveToDisk} />

      {/* SECTION 1: CORE PROJECT DETAILS */}
      <div>
        {/* Project Name - full width */}
        <div className="mb-6">
          <Tooltip text="A descriptive name for your project or print job.">
            <label>Project Name</label>
          </Tooltip>
          <input type="text" className="w-full shadow-sm" value={job.name} onChange={(e) => update('name', e.target.value)} placeholder="e.g. Prototype_V1" />
        </div>

        {/* Category, Print Time, Quantity - same line */}
        <div className="grid grid-cols-3 gap-x-6 gap-y-4">
          <div>
            <Tooltip text="A category to organize your projects.">
              <label>Category</label>
            </Tooltip>
            <select className="w-full shadow-sm" value={job.category || ''} onChange={(e) => update('category', e.target.value)}>
              <option value="">Select a category...</option>
              {(library.categories || []).map((cat, index) => (
                <option key={index} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          <div>
            <Tooltip text={isMultiPlate ? "Total print time automatically summed from each plate below." : "The estimated time your 3D printer will be actively printing this job, in hours."}>
              <label>{isMultiPlate ? "Total Print Time (Hrs)" : "Print Time (Hours)"}</label>
            </Tooltip>
            {isMultiPlate ? (
              <input type="number" readOnly className="w-full shadow-sm opacity-70 cursor-not-allowed" value={totalJobHours} />
            ) : (
              <input type="number" className="w-full shadow-sm" value={job.hours} onChange={(e) => handleSinglePlateHoursChange(parseFloat(e.target.value) || 0)} />
            )}
          </div>

          <div>
            <Tooltip text="The total number of identical items you plan to produce in this print job.">
              <label>Quantity</label>
            </Tooltip>
            <input type="number" className="w-full shadow-sm" value={job.qty} onChange={(e) => update('qty', parseInt(e.target.value) || 1)} />
          </div>
        </div>

        <hr className="my-8 border-slate-100" />

        <div className="space-y-4">
          {jobPlates.map((plate, plateIndex) => {
            const plateMats = plate.materials || [];
            const plateGrams = plateMats.reduce((sum, m) => sum + (parseFloat(m.grams) || 0), 0);
            const plateHours = parseFloat(plate.hours) || 0;
            return (
              <div
                key={plateIndex}
                className={isMultiPlate ? 'p-5 bg-slate-50/70 rounded-2xl border border-slate-100 space-y-4' : 'space-y-4'}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-600">
                      {plate.name || `Plate ${plateIndex + 1}`}
                    </span>
                    {(plateGrams > 0 || (isMultiPlate && plateHours > 0)) && (
                      <span className="text-[10px] font-bold text-slate-400">
                        ({isMultiPlate ? `${plateHours} hrs • ` : ''}{plateGrams}g)
                      </span>
                    )}
                  </div>
                  {isMultiPlate && (
                    <button
                      type="button"
                      onClick={() => removePlate(plateIndex)}
                      className="text-xs font-bold text-red-500 hover:bg-red-100 px-3 py-1 rounded-lg transition-all"
                    >
                      Remove Plate
                    </button>
                  )}
                </div>

                {isMultiPlate && (
                  <div>
                    <Tooltip text="Estimated print time in hours for this plate.">
                      <label>Plate {plateIndex + 1} Print Time (Hours)</label>
                    </Tooltip>
                    <input
                      type="number"
                      className="w-full shadow-sm"
                      value={plate.hours ?? 0}
                      onChange={(e) => updatePlateHours(plateIndex, parseFloat(e.target.value) || 0)}
                    />
                  </div>
                )}

                {plateMats.map((mat, matIndex) => (
                  <div key={matIndex} className="grid grid-cols-2 gap-x-6 gap-y-4">
                    <div>
                      <label>Select Filament</label>
                      <ComboBox
                        items={library.filaments}
                        value={mat.filamentId}
                        onChange={(value) => updatePlateMat(plateIndex, matIndex, 'filamentId', value)}
                        placeholder="Search for a filament..."
                      />
                    </div>
                    <div className="flex items-end">
                      <div className="flex-grow">
                        <label>Usage (Grams)</label>
                        <input
                          type="number"
                          className="w-full shadow-sm"
                          value={mat.grams}
                          onChange={(e) => updatePlateMat(plateIndex, matIndex, 'grams', parseFloat(e.target.value) || 0)}
                        />
                      </div>
                      {plateMats.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePlateFilament(plateIndex, matIndex)}
                          className="ml-2 mb-1 px-3 py-2 text-red-500 hover:bg-red-100 rounded-lg"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => addPlateFilament(plateIndex)}
                  className="w-full py-3 bg-blue-50 text-blue-600 rounded-xl font-bold text-sm hover:bg-blue-100 transition-all"
                >
                  + Add another filament
                </button>
              </div>
            );
          })}

          <button
            type="button"
            onClick={addPlate}
            className="w-full py-3 bg-slate-100 text-slate-700 rounded-xl font-bold text-sm hover:bg-slate-200 transition-all"
          >
            + Add another plate
          </button>
        </div>
      </div>

      {/* SECTION 2: HARDWARE & EXTRAS */}
      <div className="space-y-6">
        {/* Printer & Labor */}
        <div className="grid grid-cols-2 gap-6">
          <div>
            <Tooltip text="The 3D printer that will be used for this print job. Select from your configured hardware list.">
              <label>Printer</label>
            </Tooltip>
            <select className="w-full shadow-sm" value={job.selectedPrinterId} onChange={(e) => update('selectedPrinterId', parseInt(e.target.value))}>
              {library.printers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <Tooltip text="The estimated time, in minutes, spent on pre- or post-processing for this specific print job (e.g., model preparation, support removal, assembly).">
              <label>Labor (Minutes)</label>
            </Tooltip>
            <input type="number" className="w-full shadow-sm" value={job.laborMinutes} onChange={(e) => update('laborMinutes', parseFloat(e.target.value) || 0)} />
          </div>
        </div>

        {/* Extra Items from Cost Management Inventory */}
        <div>
          {jobExtras.map((extra, index) => {
            const selectedItem = inventoryItems.find(i => String(i.id) === String(extra.itemId));
            const lineCost = selectedItem ? (parseFloat(extra.qty) || 0) * (parseFloat(selectedItem.unitCost) || 0) : 0;
            return (
              <div key={index} className="grid grid-cols-2 gap-x-6 gap-y-4 mb-4">
                <div>
                  <Tooltip text="Select an item from your Cost Management (Consumables & Shipping) inventory.">
                    <label>Select Extra Item</label>
                  </Tooltip>
                  <ComboBox
                    items={inventoryItems}
                    value={extra.itemId}
                    onChange={(value) => updateExtra(index, 'itemId', value)}
                    placeholder="Search for an inventory item..."
                    formatLabel={(item) => `${item.name} ($${(parseFloat(item.unitCost) || 0).toFixed(2)})`}
                  />
                </div>
                <div className="flex items-end">
                  <div className="flex-grow">
                    <Tooltip text="Total quantity of this inventory item used for this job.">
                      <label>
                        Quantity {selectedItem ? <span className="text-blue-600">(${lineCost.toFixed(2)})</span> : ''}
                      </label>
                    </Tooltip>
                    <input
                      type="number"
                      min="0"
                      className="w-full shadow-sm"
                      value={extra.qty}
                      onChange={(e) => updateExtra(index, 'qty', parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <button
                    onClick={() => {
                      const newExtras = [...jobExtras];
                      newExtras.splice(index, 1);
                      setJob({ ...job, extras: newExtras });
                    }}
                    className="ml-2 mb-1 px-3 py-2 text-red-500 hover:bg-red-100 rounded-lg"
                  >
                    Remove
                  </button>
                </div>
              </div>
            );
          })}
          <div>
            <button
              onClick={() => {
                if (inventoryItems.length === 0) return;
                const newExtras = [...jobExtras, { itemId: inventoryItems[0].id, qty: 1 }];
                setJob({ ...job, extras: newExtras });
              }}
              disabled={inventoryItems.length === 0}
              className="w-full py-3 bg-blue-50 text-blue-600 rounded-xl font-bold text-sm hover:bg-blue-100 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {inventoryItems.length === 0
                ? 'No items in Cost Management inventory'
                : jobExtras.length > 0
                  ? '+ Add another extra item'
                  : '+ Add extra item from inventory'}
            </button>
          </div>
          {job.extraCosts > 0 && (
            <div className="mt-4">
              <Tooltip text="Manual extra cost carried over from an earlier estimate.">
                <label>Legacy Extra ($)</label>
              </Tooltip>
              <input type="number" className="w-full shadow-sm" value={job.extraCosts} onChange={(e) => update('extraCosts', parseFloat(e.target.value) || 0)} />
            </div>
          )}
        </div>

        {/* Hourly Rate, Material Multiplier, Profit Margin, Rounding - same line */}
        <div className="grid grid-cols-4 gap-6">
          <div>
            <Tooltip text="Override the global print hour multiplier from settings for this specific job. Used in the time-based pricing strategy.">
              <label>Print Hour<br />Multiplier ($)</label>
            </Tooltip>
            <input type="number" className="w-full shadow-sm" value={job.overrideShopHourlyRate} onChange={(e) => update('overrideShopHourlyRate', parseFloat(e.target.value) || 0)} />
          </div>
          <div>
            <Tooltip text="A multiplier applied to the material cost to determine the final price using the 'Material Cost' pricing strategy. Useful for covering material waste, handling, or desired markup.">
              <label>Material<br />Multiplier</label>
            </Tooltip>
            <input type="number" className="w-full shadow-sm" value={job.materialCostMultiplier} onChange={(e) => update('materialCostMultiplier', parseFloat(e.target.value) || 0)} />
          </div>
          <div>
            <Tooltip text="Your desired profit margin as a percentage for this specific job. This is used in the 'Profit Margin' pricing strategy.">
              <label>Profit<br />Margin (%)</label>
            </Tooltip>
            <input type="number" className="w-full shadow-sm" value={job.profitMargin} onChange={(e) => update('profitMargin', parseFloat(e.target.value) || 0)} />
          </div>
          <div>
            <Tooltip text="Override the global price rounding setting for this specific job. Prices will be rounded up to the nearest value entered here (e.g., 1 for nearest dollar, 5 for nearest five dollars).">
              <label>Rounding<br />Up ($)</label>
            </Tooltip>
            <input type="number" className="w-full shadow-sm" value={job.rounding} onChange={(e) => update('rounding', parseFloat(e.target.value) || 0)} />
          </div>
        </div>
      </div>

      {/* SECTION 3: TECHNICAL SPECS & NOTES */}
      <div className="p-6 bg-slate-50 rounded-[2rem] border border-slate-100 shadow-inner">
        <div className="mb-4 px-1">
          <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-600">Technical Specs & Notes</h4>
        </div>

        <div className="grid grid-cols-3 gap-6 mb-6">
          <div>
            <Tooltip text="The density of the internal structure of your 3D print. Higher infill percentages use more material but result in stronger parts.">
              <label>Infill %</label>
            </Tooltip>
            <select value={job.infill} onChange={(e) => update('infill', e.target.value)} className="w-full border-none shadow-sm">
              <option>10%</option><option>15%</option><option>20%</option><option>40%</option><option>100%</option>
            </select>
          </div>
          <div>
            <Tooltip text="The number of perimeters or outer layers of your 3D print. More walls generally lead to stronger prints.">
              <label>Wall Count</label>
            </Tooltip>
            <select value={job.walls} onChange={(e) => update('walls', e.target.value)} className="w-full border-none shadow-sm">
              <option>2</option><option>3</option><option>4</option><option>6</option>
            </select>
          </div>
          <div>
            <Tooltip text="The height of each individual layer your 3D printer lays down. Smaller layer heights result in finer detail but longer print times.">
              <label>Layer Height</label>
            </Tooltip>
            <select value={job.layerHeight} onChange={(e) => update('layerHeight', e.target.value)} className="w-full border-none shadow-sm">
              <option>0.12mm</option><option>0.16mm</option><option>0.2mm</option><option>0.28mm</option>
            </select>
          </div>
        </div>

        {requests.length > 0 && (
          <div className="mb-6">
            <Tooltip text="Link this job to a customer quote request. Status will be updated to 'quoted' when saved.">
              <label className="flex items-center gap-2">
                <FileText size={14} className="text-blue-500" />
                Link to Request
              </label>
            </Tooltip>
            <select
              className="w-full border-none shadow-sm"
              value={job.requestId || ''}
              onChange={(e) => update('requestId', e.target.value || null)}
            >
              <option value="">No linked request</option>
              {requests.filter(r => r.status === 'new' || r.id === job.requestId).map(request => (
                <option key={request.id} value={request.id}>
                  {request.customer_name} - {request.description.substring(0, 50)}{request.description.length > 50 ? '...' : ''} ({request.status})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <Tooltip text="Any specific instructions or details for this production job, such as unique client requirements, support settings, or special print temperatures.">
            <label>Production Notes</label>
          </Tooltip>
          <textarea
            className="w-full bg-white border border-slate-200 rounded-2xl p-4 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition-all shadow-sm"
            rows="3"
            placeholder="Support settings, nozzle temp, or client notes..."
            value={job.notes || ""}
            onChange={(e) => update('notes', e.target.value)}
          />
        </div>
      </div>

      {/* COST BREAKDOWN */}
      {(() => {
        const qty = Math.max(1, parseFloat(job.qty) || 1);
        const isPerItem = costView === 'perItem';
        const divisor = isPerItem ? qty : 1;
        return (
          <div className="p-6 sm:p-8 bg-blue-50 rounded-[2rem] border border-blue-100 shadow-inner">
            <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
              <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-600">Cost Breakdown</h4>
              <div className="inline-flex bg-white/80 p-1 rounded-full border border-blue-100 shadow-sm">
                <button
                  type="button"
                  onClick={() => setCostView('total')}
                  className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider transition-all ${
                    !isPerItem ? 'bg-blue-600 text-white shadow-sm' : 'text-blue-600 hover:bg-blue-100/60'
                  }`}
                >
                  Total Cost
                </button>
                <button
                  type="button"
                  onClick={() => setCostView('perItem')}
                  className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider transition-all ${
                    isPerItem ? 'bg-blue-600 text-white shadow-sm' : 'text-blue-600 hover:bg-blue-100/60'
                  }`}
                >
                  Cost Per Item
                </button>
              </div>
            </div>
            <div className="space-y-4">
              <Tooltip text={isPerItem ? "Calculated as: (Filament Used (g) * Filament Cost/g) / Quantity" : "Calculated as: Filament Used (g) * Filament Cost/g"}>
                <div className="flex justify-between items-center bg-white/60 rounded-xl py-4 px-6">
                  <span className="text-[11px] uppercase font-bold text-blue-600 tracking-wide">Filament</span>
                  <span className="text-xl font-black text-blue-800">${(stats.matCost / divisor).toFixed(2)}</span>
                </div>
              </Tooltip>
              <Tooltip text={isPerItem ? "Calculated as: ((Print Time in Hours * (Printer Wattage / 1000)) * kWh Rate) / Quantity" : "Calculated as: (Print Time in Hours * (Printer Wattage / 1000)) * kWh Rate"}>
                <div className="flex justify-between items-center bg-white/60 rounded-xl py-4 px-6">
                  <span className="text-[11px] uppercase font-bold text-blue-600 tracking-wide">Energy Cost</span>
                  <span className="text-xl font-black text-blue-800">${(stats.energy / divisor).toFixed(2)}</span>
                </div>
              </Tooltip>
              <Tooltip text={isPerItem ? "Calculated as: ((Printer Cost / Printer Lifespan in Hours) * Print Time in Hours) / Quantity" : "Calculated as: (Printer Cost / Printer Lifespan in Hours) * Print Time in Hours"}>
                <div className="flex justify-between items-center bg-white/60 rounded-xl py-4 px-6">
                  <span className="text-[11px] uppercase font-bold text-blue-600 tracking-wide">Depreciation</span>
                  <span className="text-xl font-black text-blue-800">${(stats.depreciationCost / divisor).toFixed(2)}</span>
                </div>
              </Tooltip>
              <Tooltip text={isPerItem ? "Calculated as: Sum of (Extra Item Quantity * Unit Cost) / Quantity" : "Calculated as: Sum of (Extra Item Quantity * Unit Cost) from Cost Management inventory"}>
                <div className="flex justify-between items-center bg-white/60 rounded-xl py-4 px-6">
                  <span className="text-[11px] uppercase font-bold text-blue-600 tracking-wide">Extra Costs</span>
                  <span className="text-xl font-black text-blue-800">${((stats.extraCosts || 0) / divisor).toFixed(2)}</span>
                </div>
              </Tooltip>
              {isPerItem ? (
                <>
                  <Tooltip text="Calculated as: Total Base Cost / Quantity">
                    <div className="flex justify-between items-center bg-white/60 rounded-xl py-4 px-6">
                      <span className="text-[11px] uppercase font-bold text-blue-600 tracking-wide">Cost Per Item</span>
                      <span className="text-xl font-black text-blue-800">${stats.costPerItem.toFixed(2)}</span>
                    </div>
                  </Tooltip>
                  <Tooltip text="Calculated as: Filament + Energy Cost + Labor Cost + Extra Costs + Depreciation Cost">
                    <div className="flex justify-between items-center bg-white/60 rounded-xl py-4 px-6">
                      <span className="text-[11px] uppercase font-bold text-blue-600 tracking-wide">Total Item Cost</span>
                      <span className="text-xl font-black text-blue-800">${stats.baseCost.toFixed(2)}</span>
                    </div>
                  </Tooltip>
                </>
              ) : (
                <>
                  <Tooltip text="Calculated as: Material Cost + Energy Cost + Labor Cost + Extra Costs + Depreciation Cost">
                    <div className="flex justify-between items-center bg-white/60 rounded-xl py-4 px-6">
                      <span className="text-[11px] uppercase font-bold text-blue-600 tracking-wide">Base Cost</span>
                      <span className="text-xl font-black text-blue-800">${stats.baseCost.toFixed(2)}</span>
                    </div>
                  </Tooltip>
                  <Tooltip text="Calculated as: Total Base Cost / Quantity">
                    <div className="flex justify-between items-center bg-white/60 rounded-xl py-4 px-6">
                      <span className="text-[11px] uppercase font-bold text-blue-600 tracking-wide">Cost Per Item</span>
                      <span className="text-xl font-black text-blue-800">${stats.costPerItem.toFixed(2)}</span>
                    </div>
                  </Tooltip>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* MARKETPLACE & SHIPPING FEES */}
      {marketplaceStats && marketplaceChannels.length > 0 && (() => {
        const channel = marketplaceStats.channel;
        const isFreeShipping = job.freeShipping !== false;
        const feeFormulaHint = `${marketplaceStats.totalPercent.toFixed(2).replace(/\.00$/, '')}%${
          channel.feeOnShipping ? ' (on item + shipping)' : ' (on item)'
        } + $${(channel.flatFee || 0).toFixed(2)} flat`;
        return (
          <div className="p-6 sm:p-8 bg-amber-50/60 rounded-[2rem] border border-amber-200/80 shadow-inner space-y-6">
            <div className="flex flex-wrap justify-between items-center gap-3">
              <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-700 flex items-center gap-2">
                <Store size={14} className="text-amber-600" />
                Marketplace &amp; Shipping Fees
              </h4>
              <span className="text-[10px] font-bold text-amber-700/80 bg-white/80 px-3 py-1 rounded-full border border-amber-200/70">
                {channel.name}: {feeFormulaHint}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <Tooltip text="Choose an online marketplace or payment channel. Customize fee presets in Settings.">
                  <label>Sales Channel</label>
                </Tooltip>
                <select
                  className="w-full shadow-sm"
                  value={job.marketplaceChannelId || channel.id}
                  onChange={(e) => setJob({ ...job, marketplaceChannelId: e.target.value, marketplacePrice: null })}
                >
                  {marketplaceChannels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.name} ({ch.percentFee}% + ${(ch.flatFee || 0).toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between gap-1">
                  <Tooltip text="What the shipping label/postage actually costs you per item/order. Configure your studio default in Settings → Marketplace Fee Presets.">
                    <label>Shipping Label Cost ($)</label>
                  </Tooltip>
                  {(parseFloat(library.defaultShippingCost) || 0) > 0 &&
                    Math.abs((parseFloat(job.shippingCost) || 0) - (parseFloat(library.defaultShippingCost) || 0)) > 0.001 && (
                    <button
                      type="button"
                      onClick={() => update('shippingCost', parseFloat(library.defaultShippingCost) || 0)}
                      className="text-[9px] font-black uppercase tracking-wider text-amber-700 hover:underline mb-2 shrink-0"
                    >
                      Default (${(parseFloat(library.defaultShippingCost) || 0).toFixed(2)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="w-full shadow-sm"
                  value={job.shippingCost ?? 0}
                  onChange={(e) => update('shippingCost', parseFloat(e.target.value) || 0)}
                />
              </div>

              <div>
                <Tooltip text="Free Shipping bakes your label cost into the listing price. Buyer Pays lets you charge shipping separately (Etsy/eBay still charge % fees on shipping).">
                  <label>Shipping Mode</label>
                </Tooltip>
                <div className="grid grid-cols-2 bg-white p-1 rounded-xl border border-slate-200 shadow-sm h-[44px]">
                  <button
                    type="button"
                    onClick={() => update('freeShipping', true)}
                    className={`rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                      isFreeShipping ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-500 hover:bg-amber-50'
                    }`}
                  >
                    Free Ship
                  </button>
                  <button
                    type="button"
                    onClick={() => update('freeShipping', false)}
                    className={`rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                      !isFreeShipping ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-500 hover:bg-amber-50'
                    }`}
                  >
                    Buyer Pays
                  </button>
                </div>
              </div>

              {!isFreeShipping ? (
                <div>
                  <Tooltip text="The shipping amount you charge the buyer at checkout.">
                    <label>Buyer Shipping ($)</label>
                  </Tooltip>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    className="w-full shadow-sm"
                    value={job.buyerShipping ?? 0}
                    onChange={(e) => update('buyerShipping', parseFloat(e.target.value) || 0)}
                  />
                </div>
              ) : channel.supportsOffsiteAds ? (
                <div>
                  <Tooltip text="Etsy Offsite Ads adds 15% (under $10k/yr sales) or 12% (over $10k/yr) on orders driven by Etsy ads.">
                    <label>Offsite Ads</label>
                  </Tooltip>
                  <select
                    className="w-full shadow-sm"
                    value={job.offsiteAdsRate ?? 0}
                    onChange={(e) => update('offsiteAdsRate', parseFloat(e.target.value) || 0)}
                  >
                    <option value={0}>Off (0%)</option>
                    <option value={12}>12% (&gt;$10k/yr)</option>
                    <option value={15}>15% (Standard)</option>
                  </select>
                </div>
              ) : (
                <div className="flex items-end pb-2">
                  <p className="text-[11px] font-semibold text-amber-800/70">
                    Label cost is baked into your {channel.name} listing price.
                  </p>
                </div>
              )}
            </div>

            {!isFreeShipping && channel.supportsOffsiteAds && (
              <div className="max-w-xs">
                <Tooltip text="Etsy Offsite Ads adds 15% (under $10k/yr sales) or 12% (over $10k/yr) on orders driven by Etsy ads.">
                  <label>Offsite Ads</label>
                </Tooltip>
                <select
                  className="w-full shadow-sm"
                  value={job.offsiteAdsRate ?? 0}
                  onChange={(e) => update('offsiteAdsRate', parseFloat(e.target.value) || 0)}
                >
                  <option value={0}>Off (0%)</option>
                  <option value={12}>12% (&gt;$10k/yr)</option>
                  <option value={15}>15% (Standard)</option>
                </select>
              </div>
            )}

            <div className="space-y-3">
              <Tooltip text={`Calculated as: ${feeFormulaHint} on $${marketplaceStats.activeListingPrice.toFixed(2)}${marketplaceStats.chargedShipping > 0 ? ` + $${marketplaceStats.chargedShipping.toFixed(2)} shipping` : ''}`}>
                <div className="flex justify-between items-center bg-white/75 rounded-xl py-3.5 px-5">
                  <span className="text-[11px] uppercase font-bold text-amber-700 tracking-wide">
                    {channel.name} Fees ({marketplaceStats.totalPercent.toFixed(2).replace(/\.00$/, '')}% + ${(channel.flatFee || 0).toFixed(2)})
                  </span>
                  <span className="text-lg font-black text-amber-900">-${marketplaceStats.totalFees.toFixed(2)}</span>
                </div>
              </Tooltip>

              {(marketplaceStats.actualShipping > 0 || marketplaceStats.chargedShipping > 0) && (
                <Tooltip text={isFreeShipping ? 'Your shipping label cost covered by the listing price.' : 'Shipping charged to buyer minus your actual label cost.'}>
                  <div className="flex justify-between items-center bg-white/75 rounded-xl py-3.5 px-5">
                    <span className="text-[11px] uppercase font-bold text-amber-700 tracking-wide">
                      {isFreeShipping ? 'Free Shipping Label Cost' : `Shipping (Charged $${marketplaceStats.chargedShipping.toFixed(2)} − Label $${marketplaceStats.actualShipping.toFixed(2)})`}
                    </span>
                    <span className="text-lg font-black text-amber-900">
                      {isFreeShipping
                        ? `-$${marketplaceStats.actualShipping.toFixed(2)}`
                        : `${marketplaceStats.chargedShipping - marketplaceStats.actualShipping >= 0 ? '+' : '-'}$${Math.abs(marketplaceStats.chargedShipping - marketplaceStats.actualShipping).toFixed(2)}`}
                    </span>
                  </div>
                </Tooltip>
              )}

              <Tooltip text="What lands in your bank after marketplace fees and shipping label cost (before print cost).">
                <div className="flex justify-between items-center bg-white/75 rounded-xl py-3.5 px-5">
                  <span className="text-[11px] uppercase font-bold text-amber-700 tracking-wide">
                    Net Payout (After Fees &amp; Ship)
                  </span>
                  <span className="text-lg font-black text-slate-800">${marketplaceStats.netPayout.toFixed(2)}</span>
                </div>
              </Tooltip>

              <Tooltip text="Net Payout minus Cost Per Item — compared against your Direct/In-Person profit.">
                <div className="flex justify-between items-center bg-white rounded-xl py-4 px-5 border border-amber-200/80">
                  <div>
                    <span className="text-[11px] uppercase font-bold text-amber-700 tracking-wide block">
                      Net Profit on {channel.name}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      Direct profit: ${marketplaceStats.directProfit.toFixed(2)} • Online margin: {marketplaceStats.netMarginPercent.toFixed(1)}%
                    </span>
                  </div>
                  <span className={`text-xl font-black ${marketplaceStats.netProfit < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                    ${marketplaceStats.netProfit.toFixed(2)}
                  </span>
                </div>
              </Tooltip>
            </div>

            {/* Collapsible Side-by-Side Channel Comparison */}
            <div className="pt-2 border-t border-amber-200/70">
              <button
                type="button"
                onClick={() => setShowChannelCompare(prev => !prev)}
                className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.15em] text-amber-700 hover:text-amber-900 transition-colors"
              >
                {showChannelCompare ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                Compare All Channels ({marketplaceChannels.length + 1})
              </button>

              {showChannelCompare && (() => {
                const directPrice = job.landedPrice ?? stats.priceByProfitMargin;
                const directProfit = directPrice - stats.costPerItem;
                const directMargin = directPrice > 0 ? (directProfit / directPrice) * 100 : 0;
                const rounding = Math.max(0.01, parseFloat(job.rounding) || 1);
                const rows = [
                  {
                    id: 'direct',
                    name: 'Direct / Cash',
                    rateText: '0%',
                    price: directPrice,
                    fees: 0,
                    netProfit: directProfit,
                    margin: directMargin,
                    isSelected: false,
                  },
                  ...marketplaceChannels.map((ch) => {
                    const res = calculateMarketplacePricing({
                      directPrice,
                      costPerItem: stats.costPerItem,
                      channel: ch,
                      offsiteAdsRate: ch.supportsOffsiteAds ? (parseFloat(job.offsiteAdsRate) || 0) : 0,
                      shippingCost: ch.id === 'square' ? 0 : (parseFloat(job.shippingCost) || 0),
                      freeShipping: ch.id === 'square' ? true : isFreeShipping,
                      buyerShipping: ch.id === 'square' ? 0 : (parseFloat(job.buyerShipping) || 0),
                      rounding,
                    });
                    return {
                      id: ch.id,
                      name: ch.name,
                      rateText: `${res.totalPercent.toFixed(2).replace(/\.00$/, '')}% + $${(ch.flatFee || 0).toFixed(2)}`,
                      price: res.recommendedListingPrice,
                      fees: res.totalFees,
                      netProfit: res.netProfit,
                      margin: res.netMarginPercent,
                      isSelected: ch.id === channel.id,
                    };
                  }),
                ];

                return (
                  <div className="mt-3 bg-white rounded-xl border border-amber-200/70 overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-[9px] font-black uppercase tracking-wider text-slate-400">
                          <th className="py-2.5 px-3">Channel</th>
                          <th className="py-2.5 px-3 text-right">Suggested Price</th>
                          <th className="py-2.5 px-3 text-right">Fees</th>
                          <th className="py-2.5 px-3 text-right">Net Profit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr
                            key={r.id}
                            onClick={() => {
                              if (r.id !== 'direct') {
                                setJob({ ...job, marketplaceChannelId: r.id, marketplacePrice: null });
                              }
                            }}
                            className={`border-b last:border-b-0 border-slate-50 transition-colors ${
                              r.isSelected
                                ? 'bg-amber-50/80 font-bold'
                                : r.id !== 'direct'
                                  ? 'hover:bg-slate-50 cursor-pointer'
                                  : ''
                            }`}
                          >
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-slate-800">{r.name}</span>
                              <span className="block text-[9px] text-slate-400 font-semibold">{r.rateText}</span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-black text-slate-800 tabular-nums">
                              ${r.price.toFixed(2)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-amber-700 font-semibold tabular-nums">
                              {r.fees > 0 ? `-$${r.fees.toFixed(2)}` : '$0.00'}
                            </td>
                            <td className={`py-2.5 px-3 text-right font-black tabular-nums ${r.netProfit < 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                              ${r.netProfit.toFixed(2)}
                              <span className="text-[9px] text-slate-400 font-bold ml-1">({r.margin.toFixed(0)}%)</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default CalculatorTab;