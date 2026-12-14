import React, { useState, useEffect, useCallback } from 'react';
import {
  Link, Check, RefreshCw, Upload, LogOut,
  AlertCircle, Store, MapPin, Clock, FlaskConical
} from 'lucide-react';
import { supabase } from '../supabaseClient';

const SquareIntegration = ({
  session,
  library,
  saveToDisk,
}) => {
  const [connection, setConnection] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [pushing, setPushing] = useState(false);
  const [creatingTestOrders, setCreatingTestOrders] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  // Sync options — persisted in library
  const syncOptions = library.squareSyncOptions || { linkToEvent: true, updateInventory: true, initialSyncDays: 30 };
  const setSyncOptions = (opts) => saveToDisk({ ...library, squareSyncOptions: opts });

  // Check for connection status
  const checkConnection = useCallback(async () => {
    if (!session?.user?.id) {
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('square_connections')
        .select('merchant_id, merchant_name, location_id, location_name, last_sync_at')
        .eq('user_id', session.user.id)
        .single();

      if (error && error.code !== 'PGRST116') {
        console.error('Error checking connection:', error);
      }

      setConnection(data);
    } catch (err) {
      console.error('Connection check error:', err);
    } finally {
      setLoading(false);
    }
  }, [session?.user?.id]);

  useEffect(() => {
    checkConnection();

    // Check for OAuth callback parameters
    const urlParams = new URLSearchParams(window.location.search);
    const squareConnected = urlParams.get('square_connected');
    const squareError = urlParams.get('square_error');

    if (squareConnected === 'true') {
      setSuccessMessage('Successfully connected to Square!');
      checkConnection();
      // Clean up URL
      window.history.replaceState({}, '', window.location.pathname);
    } else if (squareError) {
      setError(decodeURIComponent(squareError));
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [session, checkConnection]);

  const handleConnect = async () => {
    setError(null);
    setLoading(true);

    try {
      const { data, error } = await supabase.functions.invoke('square-auth-url');

      if (error) throw error;
      if (data?.url) {
        window.location.href = data.url;
      } else {
        throw new Error('No authorization URL returned');
      }
    } catch (err) {
      console.error('Connect error:', err);
      setError(err.message || 'Failed to start connection');
      setLoading(false);
    }
  };

  const handleDisconnect = async () => {
    if (!window.confirm('Disconnect from Square? This will stop syncing sales data.')) {
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const { error } = await supabase.functions.invoke('square-disconnect');

      if (error) throw error;

      setConnection(null);
      setSuccessMessage('Disconnected from Square');
    } catch (err) {
      console.error('Disconnect error:', err);
      setError(err.message || 'Failed to disconnect');
    } finally {
      setLoading(false);
    }
  };

  const handleSync = async (fullResync = false) => {
    setError(null);
    setSuccessMessage(null);
    setSyncing(true);

    try {
      const { data, error } = await supabase.functions.invoke('square-sync', {
        body: {
          action: 'pull',
          lastSyncTime: fullResync ? null : connection?.last_sync_at,
          initialSyncDays: syncOptions.initialSyncDays || 30
        }
      });

      if (error) throw error;

      if (data?.transactions?.length > 0) {
        const existingSales = library.sales || [];

        // Build date-to-event lookup for auto-linking
        const events = library.events || [];
        const eventByDate = {};
        if (syncOptions.linkToEvent) {
          for (const event of events) {
            if (event.date) {
              const dateStr = new Date(event.date + 'T00:00:00').toLocaleDateString();
              eventByDate[dateStr] = event.id;
            }
          }
        }

        // Convert Square transactions to sale records
        const filteredTransactions = data.transactions
          .filter(t => !existingSales.some(s => s.squareOrderId === t.squareOrderId));

        const txCatalogIds = filteredTransactions.map(t => t.category || '');
        const newSales = filteredTransactions.map(t => {
          const saleDate = new Date(t.date).toLocaleDateString();
          return {
            id: `sale-sq-${t.squareOrderId}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
            date: saleDate,
            itemName: t.name,
            quantity: t.quantity || 1,
            unitPrice: t.unitPrice,
            total: (t.quantity || 1) * t.unitPrice,
            paymentMethod: 'square',
            eventId: eventByDate[saleDate] || null,
            inventoryId: null,
            squareOrderId: t.squareOrderId,
            squareSource: true,
            notes: 'Imported from Square',
          };
        });

        if (newSales.length > 0) {
          let updatedParts = library.printedParts || [];
          let decrementedCount = 0;

          // Auto-decrement inventory quantities and record inventoryId on matched sales
          if (syncOptions.updateInventory && updatedParts.length > 0) {
            updatedParts = [...updatedParts];

            for (let i = 0; i < newSales.length; i++) {
              const sale = newSales[i];
              const catalogObjId = txCatalogIds[i];
              const txName = sale.itemName?.trim().toLowerCase();
              const txQty = sale.quantity || 1;

              const matchIdx = updatedParts.findIndex(p =>
                (catalogObjId && (p.squareVariationId === catalogObjId || p.squareCatalogId === catalogObjId)) ||
                (txName && p.name?.trim().toLowerCase() === txName)
              );

              if (matchIdx !== -1) {
                updatedParts[matchIdx] = {
                  ...updatedParts[matchIdx],
                  qty: Math.max(0, (updatedParts[matchIdx].qty || 0) - txQty),
                };
                newSales[i] = {
                  ...sale,
                  inventoryId: updatedParts[matchIdx].id,
                };
                decrementedCount++;
              }
            }
          }

          const updatedLibrary = {
            ...library,
            sales: [...newSales, ...existingSales],
            ...(decrementedCount > 0 ? { printedParts: updatedParts } : {}),
          };

          saveToDisk(updatedLibrary);

          const inventoryMsg = decrementedCount > 0
            ? `, updated inventory for ${decrementedCount} item(s)`
            : '';
          const linkedCount = newSales.filter(s => s.eventId).length;
          const eventMsg = linkedCount > 0 ? `, linked ${linkedCount} to events` : '';
          setSuccessMessage(`Imported ${newSales.length} new sale(s) from Square${inventoryMsg}${eventMsg}`);
        } else {
          setSuccessMessage('No new transactions to import');
        }
      } else {
        setSuccessMessage('No transactions found');
      }

      // Refresh connection to update last_sync_at
      checkConnection();
    } catch (err) {
      console.error('Sync error:', err);
      setError(err.message || 'Failed to sync');
    } finally {
      setSyncing(false);
    }
  };

  const handlePushInventory = async () => {
    setError(null);
    setSuccessMessage(null);
    setPushing(true);

    try {
      // Get printedParts to push
      const itemsToPush = library.printedParts.map(p => ({
        id: p.id,
        name: p.name,
        category: p.category,
        unitPrice: p.sellingPrice ?? p.unitPrice ?? p.priceByProfitMargin ?? 0,
        qty: p.qty || 0,
        squareCatalogId: p.squareCatalogId,
        squareVariationId: p.squareVariationId,
      }));

      if (itemsToPush.length === 0) {
        setSuccessMessage('No inventory items to push');
        setPushing(false);
        return;
      }

      const { data, error } = await supabase.functions.invoke('square-sync', {
        body: {
          action: 'push',
          items: itemsToPush
        }
      });

      if (error) throw error;

      // Update local items with Square IDs
      if (data?.pushResults) {
        const updatedParts = library.printedParts.map(p => {
          const result = data.pushResults.find(r => r.id === p.id);
          if (result?.success) {
            return {
              ...p,
              squareCatalogId: result.squareCatalogId,
              squareVariationId: result.squareVariationId,
            };
          }
          return p;
        });

        saveToDisk({ ...library, printedParts: updatedParts });

        const succeeded = data.pushResults.filter(r => r.success);
        const failed = data.pushResults.filter(r => !r.success);

        const successNames = succeeded.map(r => r.name).join(', ');
        const failNames = failed.map(r => r.name).join(', ');

        if (failed.length > 0 && succeeded.length > 0) {
          setSuccessMessage(`Pushed: ${successNames}. Failed: ${failNames}`);
        } else if (failed.length > 0) {
          setError(`Failed to push: ${failNames}`);
        } else {
          setSuccessMessage(`Pushed: ${successNames}`);
        }
      }
    } catch (err) {
      console.error('Push error:', err);
      setError(err.message || 'Failed to push inventory');
    } finally {
      setPushing(false);
    }
  };

  const handleCreateTestOrders = async () => {
    setError(null);
    setSuccessMessage(null);
    setCreatingTestOrders(true);

    try {
      const { data, error } = await supabase.functions.invoke('square-test-orders', {
        body: { count: 3 }
      });

      if (error) throw error;

      if (data?.orders?.length > 0) {
        const orderList = data.orders.map(o => `${o.quantity}x ${o.item} ($${o.total.toFixed(2)})`).join(', ');
        setSuccessMessage(`Created ${data.orders.length} test orders: ${orderList}. Click "Sync Sales" to import them.`);
      } else {
        setError('No test orders created');
      }
    } catch (err) {
      console.error('Test orders error:', err);
      setError(err.message || 'Failed to create test orders');
    } finally {
      setCreatingTestOrders(false);
    }
  };

  const formatLastSync = (timestamp) => {
    if (!timestamp) return 'Never';
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} minute${diffMins !== 1 ? 's' : ''} ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? 's' : ''} ago`;
    return `${diffDays} day${diffDays !== 1 ? 's' : ''} ago`;
  };

  if (!session) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
            <Link size={12} /> Square POS
          </div>
        </div>
        <div className="p-6 bg-slate-50 rounded-2xl border border-slate-100 text-center">
          <p className="text-sm text-slate-500">Sign in to connect your Square account</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
          <Link size={12} /> Square POS
        </div>
        <div className="p-6 bg-slate-50 rounded-2xl border border-slate-100 text-center">
          <RefreshCw size={20} className="animate-spin mx-auto text-slate-400" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-blue-600 bg-blue-50 w-fit px-3 py-1 rounded-full">
          <Link size={12} /> Square POS
        </div>
        {connection && (
          <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-green-600 bg-green-50 px-3 py-1 rounded-full">
            <Check size={12} /> Connected
          </div>
        )}
      </div>

      {/* Error/Success Messages */}
      {error && (
        <div className="flex items-center gap-2 p-4 bg-red-50 border border-red-100 rounded-2xl text-red-600">
          <AlertCircle size={16} />
          <span className="text-sm font-medium">{error}</span>
          <button
            onClick={() => setError(null)}
            className="ml-auto text-red-400 hover:text-red-600"
          >
            ×
          </button>
        </div>
      )}

      {successMessage && (
        <div className="flex items-center gap-2 p-4 bg-green-50 border border-green-100 rounded-2xl text-green-600">
          <Check size={16} />
          <span className="text-sm font-medium">{successMessage}</span>
          <button
            onClick={() => setSuccessMessage(null)}
            className="ml-auto text-green-400 hover:text-green-600"
          >
            ×
          </button>
        </div>
      )}

      {connection ? (
        /* Connected State */
        <div className="space-y-4">
          {/* Connection Info */}
          <div className="p-5 bg-slate-50 rounded-2xl border border-slate-100 space-y-3">
            <div className="flex items-center gap-3">
              <Store size={16} className="text-slate-400" />
              <div>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Merchant</p>
                <p className="font-bold text-slate-800">{connection.merchant_name || connection.merchant_id}</p>
              </div>
            </div>
            {connection.location_name && (
              <div className="flex items-center gap-3">
                <MapPin size={16} className="text-slate-400" />
                <div>
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Location</p>
                  <p className="font-bold text-slate-800">{connection.location_name}</p>
                </div>
              </div>
            )}
            <div className="flex items-center gap-3">
              <Clock size={16} className="text-slate-400" />
              <div>
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Last Sync</p>
                <p className="font-bold text-slate-800">{formatLastSync(connection.last_sync_at)}</p>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => handleSync(false)}
              disabled={syncing}
              className="flex items-center gap-2 px-5 py-3 bg-blue-600 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-blue-700 transition-all disabled:opacity-50"
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              {syncing ? 'Syncing...' : 'Sync Sales'}
            </button>
            <button
              onClick={() => handleSync(true)}
              disabled={syncing}
              className="flex items-center gap-2 px-5 py-3 bg-blue-50 text-blue-600 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-blue-100 transition-all disabled:opacity-50"
              title="Ignore last sync time and pull from the selected time period"
            >
              <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
              Full Re-sync
            </button>
            <button
              onClick={handlePushInventory}
              disabled={pushing}
              className="flex items-center gap-2 px-5 py-3 bg-slate-900 text-white rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all disabled:opacity-50"
            >
              <Upload size={14} className={pushing ? 'animate-pulse' : ''} />
              {pushing ? 'Pushing...' : 'Push Inventory'}
            </button>
            <button
              onClick={handleDisconnect}
              className="flex items-center gap-2 px-5 py-3 bg-red-50 text-red-600 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-red-100 transition-all"
            >
              <LogOut size={14} />
              Disconnect
            </button>
            <button
              onClick={handleCreateTestOrders}
              disabled={creatingTestOrders}
              className="flex items-center gap-2 px-5 py-3 bg-amber-50 text-amber-700 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-amber-100 transition-all disabled:opacity-50"
              title="Create test orders in Square Sandbox"
            >
              <FlaskConical size={14} className={creatingTestOrders ? 'animate-pulse' : ''} />
              {creatingTestOrders ? 'Creating...' : 'Test Orders'}
            </button>
          </div>

          {/* Sync Options - 3 column grid */}
          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <label className="flex items-center gap-3 cursor-pointer p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-all">
              <input
                type="checkbox"
                checked={syncOptions.linkToEvent}
                onChange={(e) => setSyncOptions({ ...syncOptions, linkToEvent: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-bold text-slate-600">Auto-link to events</span>
            </label>
            <label className="flex items-center gap-3 cursor-pointer p-3 bg-slate-50 rounded-xl hover:bg-slate-100 transition-all">
              <input
                type="checkbox"
                checked={syncOptions.updateInventory}
                onChange={(e) => setSyncOptions({ ...syncOptions, updateInventory: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-bold text-slate-600">Update inventory qty</span>
            </label>
            <div className="flex items-center gap-2 p-3 bg-slate-50 rounded-xl">
              <span className="text-xs font-bold text-slate-600">Initial sync:</span>
              <select
                value={syncOptions.initialSyncDays || 30}
                onChange={(e) => setSyncOptions({ ...syncOptions, initialSyncDays: parseInt(e.target.value) })}
                className="text-xs font-bold text-slate-700 bg-white border border-slate-200 rounded-lg px-2 py-1"
              >
                <option value={30}>30 days</option>
                <option value={60}>60 days</option>
                <option value={90}>90 days</option>
                <option value={180}>180 days</option>
                <option value={365}>1 year</option>
              </select>
            </div>
          </div>
        </div>
      ) : (
        /* Disconnected State */
        <div className="p-6 bg-slate-50 rounded-2xl border border-slate-100 text-center space-y-4">
          <p className="text-sm text-slate-600">
            Connect your Square account to sync sales and inventory automatically.
          </p>
          <button
            onClick={handleConnect}
            className="inline-flex items-center gap-2 px-6 py-4 bg-slate-900 text-white rounded-2xl font-black text-[10px] uppercase tracking-widest hover:bg-slate-800 transition-all"
          >
            <Link size={14} />
            Connect to Square
          </button>
        </div>
      )}
    </div>
  );
};

export default SquareIntegration;
