import React, { useState } from 'react';
import {
  Plus, Trash2, Edit2, Check, X, ChevronDown, ChevronUp,
  CreditCard, ExternalLink, Receipt, Search
} from 'lucide-react';
import generateUniqueId from '../utils/idGenerator';
import Accordion from './Accordion';
import Tooltip from './Tooltip';

const EXPENSE_CATEGORIES = [
  'Shipping & Postage',
  'Packaging Supplies',
  'Materials & Hardware',
  'Event & Booth Fees',
  'Tools & Maintenance',
  'Software & Licenses',
  'Other',
];

const monthsBetween = (startDate, endDate) => {
  const start = new Date(startDate);
  const end = endDate ? new Date(endDate) : new Date();
  const months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  const dayDiff = end.getDate() - start.getDate();
  return Math.max(0, months + (dayDiff >= 0 ? 1 : 0));
};

const getTodayISO = () => new Date().toISOString().split('T')[0];

const ExpensesTab = ({ library, saveToDisk }) => {
  const expenses = library.expenses || [];
  const subscriptions = library.subscriptions || [];
  const events = library.events || [];

  // Logged expenses state
  const [newExpense, setNewExpense] = useState({
    date: getTodayISO(),
    description: '',
    category: 'Shipping & Postage',
    amount: '',
    eventId: '',
    notes: '',
  });
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState('All');

  // Subscriptions state
  const [newSubscription, setNewSubscription] = useState({
    name: '',
    monthlyCost: '',
    cycle: 'monthly',
    url: '',
  });
  const [editingSubId, setEditingSubId] = useState(null);
  const [editSubData, setEditSubData] = useState({});
  const [expandedSubId, setExpandedSubId] = useState(null);
  const [newPriceEntry, setNewPriceEntry] = useState({ price: '', startDate: '' });
  const [showPriceChangeForm, setShowPriceChangeForm] = useState(null);

  // Expense handlers
  const handleAddExpense = (e) => {
    e.preventDefault();
    if (!newExpense.description.trim() || !newExpense.amount) return;

    const entry = {
      id: generateUniqueId(),
      date: newExpense.date || getTodayISO(),
      description: newExpense.description.trim(),
      category: newExpense.category || 'Other',
      amount: Math.max(0, parseFloat(newExpense.amount) || 0),
      eventId: newExpense.eventId ? parseInt(newExpense.eventId) : null,
      notes: newExpense.notes.trim(),
    };

    saveToDisk({ ...library, expenses: [entry, ...expenses] });
    setNewExpense({
      date: getTodayISO(),
      description: '',
      category: newExpense.category,
      amount: '',
      eventId: '',
      notes: '',
    });
  };

  const deleteExpense = (id, description) => {
    if (window.confirm(`Delete expense "${description}"?`)) {
      saveToDisk({ ...library, expenses: expenses.filter(ex => ex.id !== id) });
    }
  };

  // Subscription handlers
  const handleAddSubscription = () => {
    if (!newSubscription.name.trim() || !newSubscription.monthlyCost) return;
    const updatedSubscriptions = [
      ...subscriptions,
      {
        id: generateUniqueId(),
        name: newSubscription.name.trim(),
        monthlyCost: parseFloat(newSubscription.monthlyCost) || 0,
        cycle: newSubscription.cycle,
        url: newSubscription.url.trim(),
      },
    ];
    saveToDisk({ ...library, subscriptions: updatedSubscriptions });
    setNewSubscription({ name: '', monthlyCost: '', cycle: 'monthly', url: '' });
  };

  const deleteSubscription = (id) => {
    if (window.confirm('Remove this subscription?')) {
      saveToDisk({ ...library, subscriptions: subscriptions.filter(s => s.id !== id) });
    }
  };

  const saveSubscription = () => {
    const updated = subscriptions.map(s =>
      s.id === editingSubId
        ? { ...editSubData, monthlyCost: parseFloat(editSubData.monthlyCost) || 0 }
        : s
    );
    saveToDisk({ ...library, subscriptions: updated });
    setEditingSubId(null);
  };

  const startPriceTracking = (subId) => {
    const sub = subscriptions.find(s => s.id === subId);
    if (!sub) return;

    const startDate = window.prompt('When did this subscription start? (YYYY-MM-DD)', getTodayISO());
    if (!startDate) return;

    const updated = subscriptions.map(s =>
      s.id === subId
        ? {
            ...s,
            priceHistory: [
              {
                id: generateUniqueId(),
                price: s.monthlyCost,
                startDate,
                endDate: null,
              },
            ],
          }
        : s
    );
    saveToDisk({ ...library, subscriptions: updated });
    setExpandedSubId(subId);
  };

  const addPricePeriod = (subId) => {
    if (!newPriceEntry.price || !newPriceEntry.startDate) return;

    const updated = subscriptions.map(s => {
      if (s.id !== subId) return s;

      const history = [...(s.priceHistory || [])];
      if (history.length > 0) {
        const lastIndex = history.length - 1;
        const prevEndDate = new Date(newPriceEntry.startDate);
        prevEndDate.setDate(prevEndDate.getDate() - 1);
        history[lastIndex] = { ...history[lastIndex], endDate: prevEndDate.toISOString().split('T')[0] };
      }
      history.push({
        id: generateUniqueId(),
        price: parseFloat(newPriceEntry.price) || 0,
        startDate: newPriceEntry.startDate,
        endDate: null,
      });

      return { ...s, priceHistory: history, monthlyCost: parseFloat(newPriceEntry.price) || 0 };
    });

    saveToDisk({ ...library, subscriptions: updated });
    setNewPriceEntry({ price: '', startDate: '' });
  };

  const deletePricePeriod = (subId, periodId) => {
    const updated = subscriptions.map(s => {
      if (s.id !== subId) return s;

      const history = (s.priceHistory || []).filter(p => p.id !== periodId);
      if (history.length > 0) {
        history[history.length - 1] = { ...history[history.length - 1], endDate: null };
      }
      return { ...s, priceHistory: history };
    });
    saveToDisk({ ...library, subscriptions: updated });
  };

  // Summary calculations
  const totalMonthlyCost = subscriptions.reduce((sum, s) => {
    return sum + (s.cycle === 'yearly' ? (s.monthlyCost || 0) / 12 : (s.monthlyCost || 0));
  }, 0);

  const currentYear = new Date().getFullYear();
  const ytdExpenses = expenses
    .filter(ex => ex.date && new Date(ex.date).getFullYear() === currentYear)
    .reduce((sum, ex) => sum + (parseFloat(ex.amount) || 0), 0);
  const totalLoggedExpenses = expenses.reduce((sum, ex) => sum + (parseFloat(ex.amount) || 0), 0);

  const filteredExpenses = expenses.filter(ex => {
    const matchesSearch =
      !expenseSearch ||
      ex.description?.toLowerCase().includes(expenseSearch.toLowerCase()) ||
      ex.notes?.toLowerCase().includes(expenseSearch.toLowerCase());
    const matchesCategory = expenseCategoryFilter === 'All' || ex.category === expenseCategoryFilter;
    return matchesSearch && matchesCategory;
  });

  const getEventName = (eventId) => events.find(e => e.id === eventId)?.name || null;

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 space-y-8">
      {/* HEADER */}
      <div>
        <h2 className="text-2xl font-black uppercase tracking-tight text-slate-800 flex items-center gap-3">
          <Receipt className="text-blue-600" size={28} /> Expenses & Overhead
        </h2>
        <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] mt-1">
          Recurring subscriptions, postage, booth fees & business purchases
        </p>
      </div>

      {/* SUMMARY CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-blue-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-blue-400 uppercase tracking-widest block mb-1">Subscriptions</span>
          <span className="text-2xl font-black text-blue-600">${totalMonthlyCost.toFixed(2)}/mo</span>
        </div>
        <div className="bg-slate-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">{currentYear} Logged Expenses</span>
          <span className="text-2xl font-black text-slate-800">${ytdExpenses.toFixed(2)}</span>
        </div>
        <div className="bg-slate-50 p-4 rounded-2xl text-center">
          <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest block mb-1">All-Time Logged</span>
          <span className="text-2xl font-black text-slate-800">${totalLoggedExpenses.toFixed(2)}</span>
        </div>
      </div>

      <div className="bg-white rounded-[2rem] p-6 shadow-sm border border-slate-100 space-y-4">
        {/* LOGGED BUSINESS EXPENSES */}
        <Accordion title={`Business Expenses (${expenses.length})`}>
          <form onSubmit={handleAddExpense} className="space-y-4 mb-6">
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
              <Plus size={12} /> Log Expense
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-2">
                <input
                  type="date"
                  value={newExpense.date}
                  onChange={(e) => setNewExpense({ ...newExpense, date: e.target.value })}
                  className="w-full px-3 py-3 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                />
              </div>
              <div className="lg:col-span-4">
                <input
                  type="text"
                  placeholder="Description (e.g. USPS Labels, 0.4mm Nozzles)"
                  value={newExpense.description}
                  onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                />
              </div>
              <div className="lg:col-span-3">
                <select
                  value={newExpense.category}
                  onChange={(e) => setNewExpense({ ...newExpense, category: e.target.value })}
                  className="w-full px-3 py-3 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                >
                  {EXPENSE_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
              <div className="lg:col-span-3 flex items-center gap-2 px-4 bg-white border border-slate-200 rounded-2xl">
                <span className="text-slate-400 font-bold">$</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Amount"
                  value={newExpense.amount}
                  onChange={(e) => setNewExpense({ ...newExpense, amount: e.target.value })}
                  className="input-nested w-full py-3 bg-transparent outline-none font-bold text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {events.length > 0 && (
                <select
                  value={newExpense.eventId}
                  onChange={(e) => setNewExpense({ ...newExpense, eventId: e.target.value })}
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                >
                  <option value="">Not tied to an event</option>
                  {events.map(ev => (
                    <option key={ev.id} value={ev.id}>{ev.name}</option>
                  ))}
                </select>
              )}
              <input
                type="text"
                placeholder="Notes (optional)"
                value={newExpense.notes}
                onChange={(e) => setNewExpense({ ...newExpense, notes: e.target.value })}
                className={`w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm ${
                  events.length === 0 ? 'sm:col-span-2' : ''
                }`}
              />
            </div>
            <button
              type="submit"
              disabled={!newExpense.description.trim() || !newExpense.amount}
              className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Add Expense
            </button>
          </form>

          {expenses.length > 0 && (
            <>
              <hr className="border-slate-200 mb-5" />
              <div className="flex flex-wrap gap-3 items-center justify-between mb-4">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl">
                    <Search className="ml-3 text-slate-400" size={14} />
                    <input
                      type="text"
                      placeholder="Search expenses..."
                      value={expenseSearch}
                      onChange={(e) => setExpenseSearch(e.target.value)}
                      className="input-nested w-full pl-2.5 pr-3 py-2.5 bg-transparent outline-none text-sm font-medium"
                    />
                  </div>
                </div>
                <select
                  value={expenseCategoryFilter}
                  onChange={(e) => setExpenseCategoryFilter(e.target.value)}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-600"
                >
                  <option value="All">All Categories</option>
                  {EXPENSE_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left text-xs text-slate-400 uppercase font-black border-b border-slate-100">
                  <th className="pb-3 pr-3">Date</th>
                  <th className="pb-3 px-3">Description</th>
                  <th className="pb-3 px-3">Category</th>
                  <th className="pb-3 px-3 text-right">Amount</th>
                  <th className="pb-3 pl-3 text-center"></th>
                </tr>
              </thead>
              <tbody>
                {filteredExpenses.map(ex => {
                  const evName = ex.eventId ? getEventName(ex.eventId) : null;
                  return (
                    <tr key={ex.id} className="border-b border-slate-100 last:border-b-0">
                      <td className="py-3.5 pr-3 text-xs font-bold text-slate-500 whitespace-nowrap">{ex.date}</td>
                      <td className="py-3.5 px-3">
                        <div className="font-bold text-sm text-slate-800">{ex.description}</div>
                        {(evName || ex.notes) && (
                          <div className="text-[11px] text-slate-400">
                            {evName && <span>Event: {evName}</span>}
                            {evName && ex.notes && <span> · </span>}
                            {ex.notes && <span>{ex.notes}</span>}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-600 whitespace-nowrap">
                          {ex.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-3 text-right font-black text-slate-800 whitespace-nowrap">
                        ${(parseFloat(ex.amount) || 0).toFixed(2)}
                      </td>
                      <td className="py-3.5 pl-3 text-center">
                        <button
                          type="button"
                          onClick={() => deleteExpense(ex.id, ex.description)}
                          className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                        >
                          <Trash2 size={15} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {expenses.length === 0 && (
              <p className="text-center text-slate-400 text-sm py-8">
                No one-off expenses logged yet. Track postage, tools, maintenance, or supplies above.
              </p>
            )}
            {expenses.length > 0 && filteredExpenses.length === 0 && (
              <p className="text-center text-slate-400 text-sm py-8">
                No expenses match your filter.
              </p>
            )}
          </div>
        </Accordion>

        {/* SUBSCRIPTIONS */}
        <Accordion title={`Subscriptions (${subscriptions.length})`}>
          <div className="space-y-4 mb-6">
            <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
              <Plus size={12} /> Add Subscription
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-center">
              <div className="lg:col-span-5">
                <Tooltip text="Name of the subscription (e.g., Patreon - Flexi Factory, Thangs, Fusion 360).">
                  <input
                    placeholder="Subscription Name"
                    value={newSubscription.name}
                    onChange={(e) => setNewSubscription({ ...newSubscription, name: e.target.value })}
                    className="w-full px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                  />
                </Tooltip>
              </div>
              <div className="lg:col-span-2 flex items-center gap-2 px-4 bg-white border border-slate-200 rounded-2xl">
                <span className="text-slate-400 font-bold">$</span>
                <Tooltip text="Cost per billing cycle.">
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Cost"
                    value={newSubscription.monthlyCost}
                    onChange={(e) => setNewSubscription({ ...newSubscription, monthlyCost: e.target.value })}
                    className="input-nested w-full py-4 bg-transparent outline-none font-bold text-sm"
                  />
                </Tooltip>
              </div>
              <div className="lg:col-span-2">
                <Tooltip text="How often you're billed.">
                  <select
                    value={newSubscription.cycle}
                    onChange={(e) => setNewSubscription({ ...newSubscription, cycle: e.target.value })}
                    className="w-full px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </Tooltip>
              </div>
              <div className="lg:col-span-3">
                <Tooltip text="Optional link to manage the subscription.">
                  <input
                    placeholder="URL (optional)"
                    value={newSubscription.url}
                    onChange={(e) => setNewSubscription({ ...newSubscription, url: e.target.value })}
                    className="w-full px-4 py-4 bg-slate-50 border border-slate-100 rounded-2xl outline-none font-bold text-sm"
                  />
                </Tooltip>
              </div>
            </div>
            <button
              type="button"
              onClick={handleAddSubscription}
              className="w-full py-4 bg-slate-900 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all"
            >
              Add Subscription
            </button>
          </div>

          <hr className="border-slate-200 mb-6" />

          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-left text-xs text-slate-400 uppercase font-black">
                  <th className="pb-4">Subscription</th>
                  <th className="pb-4 text-center">Cycle</th>
                  <th className="pb-4 text-center">Cost</th>
                  <th className="pb-4 text-center">Monthly</th>
                  <th className="pb-4 text-center"></th>
                </tr>
              </thead>
              <tbody>
                {subscriptions.map(sub => {
                  const isExpanded = expandedSubId === sub.id;
                  const hasHistory = sub.priceHistory && sub.priceHistory.length > 0;

                  return (
                    <React.Fragment key={sub.id}>
                      <tr className={`border-b border-slate-100 ${isExpanded ? 'bg-slate-50/50' : ''}`}>
                        {editingSubId === sub.id ? (
                          <>
                            <td className="py-3">
                              <input
                                className="w-full px-3 py-2 bg-white rounded-lg border font-bold text-sm outline-none"
                                value={editSubData.name}
                                onChange={e => setEditSubData({ ...editSubData, name: e.target.value })}
                                placeholder="Name"
                              />
                              <input
                                className="w-full px-3 py-2 mt-1 bg-white rounded-lg border font-medium text-xs outline-none text-slate-500"
                                value={editSubData.url || ''}
                                onChange={e => setEditSubData({ ...editSubData, url: e.target.value })}
                                placeholder="URL (optional)"
                              />
                            </td>
                            <td className="text-center">
                              <select
                                className="px-2 py-2 bg-white rounded-lg border font-bold text-xs"
                                value={editSubData.cycle}
                                onChange={e => setEditSubData({ ...editSubData, cycle: e.target.value })}
                              >
                                <option value="monthly">Monthly</option>
                                <option value="yearly">Yearly</option>
                              </select>
                            </td>
                            <td className="text-center">
                              <input
                                type="number"
                                step="0.01"
                                className="w-20 px-2 py-2 bg-white rounded-lg border font-bold text-sm text-center"
                                value={editSubData.monthlyCost}
                                onChange={e => setEditSubData({ ...editSubData, monthlyCost: e.target.value })}
                              />
                            </td>
                            <td></td>
                            <td className="text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button onClick={saveSubscription} className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition">
                                  <Check size={16} />
                                </button>
                                <button onClick={() => setEditingSubId(null)} className="p-2 text-slate-400 hover:bg-slate-100 rounded-lg transition">
                                  <X size={16} />
                                </button>
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-4">
                              <div className="flex items-center gap-2">
                                <button
                                  onClick={() => setExpandedSubId(isExpanded ? null : sub.id)}
                                  className="p-1 text-slate-400 hover:text-blue-500 transition"
                                >
                                  {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                                </button>
                                <CreditCard className="text-blue-500" size={16} />
                                {sub.url ? (
                                  <a
                                    href={sub.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-black uppercase text-sm text-blue-600 hover:text-blue-800 flex items-center gap-1"
                                  >
                                    {sub.name}
                                    <ExternalLink size={12} />
                                  </a>
                                ) : (
                                  <span className="font-black uppercase text-sm">{sub.name}</span>
                                )}
                              </div>
                            </td>
                            <td className="text-center">
                              <span className="text-xs font-bold text-slate-500 uppercase">{sub.cycle}</span>
                            </td>
                            <td className="text-center">
                              <span className="text-sm font-bold text-slate-700">${(sub.monthlyCost || 0).toFixed(2)}</span>
                            </td>
                            <td className="text-center">
                              <span className="text-sm font-bold text-blue-600">
                                ${(sub.cycle === 'yearly' ? (sub.monthlyCost || 0) / 12 : (sub.monthlyCost || 0)).toFixed(2)}
                              </span>
                            </td>
                            <td className="text-center">
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  onClick={() => { setEditingSubId(sub.id); setEditSubData(sub); }}
                                  className="p-2 text-slate-400 hover:text-blue-500 hover:bg-blue-50 rounded-lg transition"
                                >
                                  <Edit2 size={16} />
                                </button>
                                <button
                                  onClick={() => deleteSubscription(sub.id)}
                                  className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition"
                                >
                                  <Trash2 size={16} />
                                </button>
                              </div>
                            </td>
                          </>
                        )}
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan="5" className="px-6 py-4">
                            <div className="space-y-3">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                                  Price History
                                </span>
                              </div>

                              {hasHistory ? (
                                <div className="space-y-2">
                                  {sub.priceHistory.map((period, idx) => (
                                    <div key={period.id} className="flex items-center gap-4 bg-white px-4 py-2 rounded-xl border border-slate-200">
                                      <span className="text-sm font-bold text-blue-600 w-20">
                                        ${period.price.toFixed(2)}
                                      </span>
                                      <span className="text-xs text-slate-500 flex-1">
                                        {period.startDate}
                                        <span className="mx-2">→</span>
                                        {period.endDate || 'Current'}
                                      </span>
                                      <span className="text-xs font-bold text-slate-400">
                                        {monthsBetween(period.startDate, period.endDate)} mo
                                      </span>
                                      {idx === sub.priceHistory.length - 1 && (
                                        <button
                                          onClick={() => deletePricePeriod(sub.id, period.id)}
                                          className="p-1 text-slate-400 hover:text-red-500 transition"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      )}
                                    </div>
                                  ))}

                                  <div className="mt-3 pt-3 border-t border-slate-200">
                                    {showPriceChangeForm === sub.id ? (
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-[10px] font-bold text-slate-400 uppercase">New Price:</span>
                                        <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg px-3">
                                          <span className="text-slate-400">$</span>
                                          <input
                                            type="number"
                                            step="0.01"
                                            placeholder="0.00"
                                            value={newPriceEntry.price}
                                            onChange={e => setNewPriceEntry({ ...newPriceEntry, price: e.target.value })}
                                            className="input-nested w-24 py-2 bg-transparent outline-none text-sm font-bold"
                                          />
                                        </div>
                                        <span className="text-[10px] font-bold text-slate-400 uppercase">Starting:</span>
                                        <input
                                          type="date"
                                          value={newPriceEntry.startDate}
                                          onChange={e => setNewPriceEntry({ ...newPriceEntry, startDate: e.target.value })}
                                          className="px-2 py-1 bg-white border border-slate-200 rounded-lg text-sm outline-none"
                                        />
                                        <button
                                          onClick={() => { addPricePeriod(sub.id); setShowPriceChangeForm(null); }}
                                          disabled={!newPriceEntry.price || !newPriceEntry.startDate}
                                          className="px-3 py-1 bg-blue-600 text-white text-[10px] font-bold uppercase rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
                                        >
                                          Add
                                        </button>
                                        <button
                                          onClick={() => { setShowPriceChangeForm(null); setNewPriceEntry({ price: '', startDate: '' }); }}
                                          className="px-2 py-1 text-slate-400 hover:text-slate-600 text-[10px] font-bold uppercase transition"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        onClick={() => setShowPriceChangeForm(sub.id)}
                                        className="text-[10px] font-bold text-blue-500 hover:text-blue-700 flex items-center gap-1 transition"
                                      >
                                        <Plus size={12} /> Price Changed?
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <div className="text-center py-4">
                                  <p className="text-sm text-slate-400 mb-2">No price history tracked yet.</p>
                                  <button
                                    onClick={() => startPriceTracking(sub.id)}
                                    className="px-4 py-2 bg-blue-600 text-white text-[10px] font-bold uppercase rounded-lg hover:bg-blue-700 transition"
                                  >
                                    Start Tracking
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {subscriptions.length === 0 ? (
            <p className="text-center text-slate-400 text-sm py-8">
              No subscriptions added yet. Track your Patreon, software, or service costs here.
            </p>
          ) : (
            <div className="mt-6 p-4 bg-blue-50 rounded-2xl flex justify-between items-center">
              <span className="text-xs font-black uppercase tracking-widest text-blue-600">Total Monthly Cost</span>
              <span className="text-xl font-black text-blue-600">${totalMonthlyCost.toFixed(2)}/mo</span>
            </div>
          )}
        </Accordion>
      </div>
    </div>
  );
};

export default ExpensesTab;
