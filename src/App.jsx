import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Calculator, Layers, Package, Receipt,
  Settings as SettingsIcon, History,
  Box, Menu, X, Calendar, Inbox, ShoppingCart, User,
  LogOut, CreditCard, Sparkles, BarChart3, ListOrdered
} from 'lucide-react';

import CalculatorTab from './components/CalculatorTab';
import PrintQueueTab from './components/PrintQueueTab';
import FilamentsTab from './components/FilamentsTab';
import SuppliesTab from './components/SuppliesTab';
import ExpensesTab from './components/ExpensesTab';
import SettingsTab from './components/SettingsTab';
import QuoteHistoryTab from './components/QuoteHistoryTab';
import InventoryTab from './components/InventoryTab';
import EventsTab from './components/EventsTab';
import SalesTab from './components/SalesTab';
import RequestsTab from './components/RequestsTab';
import DashboardTab from './components/DashboardTab';
import QuoteRequestForm from './components/QuoteRequestForm';
import AuthGate from './components/Auth';
import LandingPage from './components/LandingPage';
import UpgradePrompt from './components/UpgradePrompt';
import SignupPrompt from './components/SignupPrompt';
import FreshStartPrompt from './components/FreshStartPrompt';
import SpawnInventoryModal from './components/SpawnInventoryModal';

import { supabase } from './supabaseClient';
import generateUniqueId from './utils/idGenerator';
import { getJobPlates, getTotalJobHours } from './utils/plateUtils';
import { getMarketplaceChannels, calculateMarketplacePricing } from './utils/marketplaceFees';

const ensureNumber = (value, defaultValue = 0) => {
  const num = parseFloat(value);
  return isNaN(num) ? defaultValue : num;
};

const getOffsetIsoDate = (daysOffset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const getOffsetLocaleDate = (daysOffset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
};

const getOffsetIsoTimestamp = (hoursOffset = 0) => {
  return new Date(Date.now() + hoursOffset * 3600000).toISOString();
};

const DEFAULT_LIBRARY = {
  shopName: "My Studio",
  shopHourlyRate: 2.00,
  laborRate: 20.00,
  kwhRate: 0.12,
  defaultShippingCost: 5.50,
  nextQuoteNo: 1004,
  filaments: [
    { id: 1, brand: "Bambu Lab", name: "Matte PLA", colorName: "Charcoal Black", price: 22, grams: 1000, color: "#1e293b" },
    { id: 2, brand: "Polymaker", name: "PETG", colorName: "Arctic White", price: 28, grams: 1000, color: "#f8fafc" },
    { id: 3, brand: "eSUN", name: "Silk PLA", colorName: "Gold", price: 32, grams: 1000, color: "#eab308" },
    { id: 4, brand: "Bambu Lab", name: "PLA Basic", colorName: "Crimson Red", price: 24, grams: 1000, color: "#dc2626" }
  ],
  printers: [
    { id: 1, name: "Bambu Lab X1C", watts: 350, cost: 1449, hoursOfLife: 5000 },
    { id: 2, name: "Prusa MK4", watts: 150, cost: 799, hoursOfLife: 8000 }
  ],
  categories: ["Client Work", "Prototypes", "Personal"],
  printedParts: [
    { id: 101, name: "Phone Stand", category: "Client Work", qty: 5, unitPrice: 12.50, priceByProfitMargin: 12.50, priceByHourlyRate: 8.00, priceByMaterialMultiplier: 6.40, color: "Black" },
    { id: 102, name: "Cable Organizer", category: "Personal", qty: 12, unitPrice: 4.00, priceByProfitMargin: 4.00, priceByHourlyRate: 3.50, priceByMaterialMultiplier: 2.80, color: "White" },
    { id: 103, name: "Desk Nameplate", category: "Client Work", qty: 3, unitPrice: 18.00, priceByProfitMargin: 18.00, priceByHourlyRate: 15.00, priceByMaterialMultiplier: 9.60, color: "Gold" }
  ],
  inventory: [
    { id: 201, name: "6mm Magnets (100pk)", qty: 87, unitCost: 0.08, lowStockThreshold: 20 },
    { id: 202, name: "Small Shipping Boxes", qty: 24, unitCost: 0.95, lowStockThreshold: 10 },
    { id: 203, name: "Bubble Wrap Roll", qty: 3, unitCost: 12.00, lowStockThreshold: 2 }
  ],
  subscriptions: [
    { id: 301, name: "Thangs Pro", monthlyCost: 9.99, cycle: "monthly", url: "https://thangs.com/pro", priceHistory: [
      { id: 3011, price: 7.99, startDate: "2024-03-01", endDate: "2024-12-31" },
      { id: 3012, price: 9.99, startDate: "2025-01-01", endDate: null }
    ]},
    { id: 302, name: "Adobe Creative Cloud", monthlyCost: 59.99, cycle: "monthly", url: "https://www.adobe.com/creativecloud.html", priceHistory: [
      { id: 3021, price: 54.99, startDate: "2023-06-15", endDate: "2024-06-14" },
      { id: 3022, price: 59.99, startDate: "2024-06-15", endDate: null }
    ]},
    { id: 303, name: "Cloud Backup", monthlyCost: 99.99, cycle: "yearly", url: "", priceHistory: [
      { id: 3031, price: 99.99, startDate: "2024-01-01", endDate: null }
    ]}
  ],
  events: [
    { id: 401, name: "Downtown Craft Fair", date: "2025-01-18", location: "City Convention Center", boothFee: 150, otherCosts: 45, notes: "Corner booth near entrance" },
    { id: 402, name: "Maker Market", date: "2025-01-25", location: "Community Center", boothFee: 75, otherCosts: 20, notes: "Shared table with friend" },
    { id: 403, name: "Holiday Pop-Up Shop", date: "2024-12-14", location: "Main Street Plaza", boothFee: 200, otherCosts: 60, notes: "Great foot traffic" },
    { id: 404, name: "Tech Meetup Vendor Fair", date: "2024-11-20", location: "Innovation Hub", boothFee: 50, otherCosts: 15, notes: "Mostly prototypes shown" },
    { id: 405, name: "Weekend Maker Market", date: getOffsetIsoDate(4), status: "confirmed", location: "Riverside Pavilion", boothFee: 125, otherCosts: 30, notes: "Bring extra Phone Stands & Desk Nameplates" },
    { id: 406, name: "Artisan Pop-Up Expo", date: getOffsetIsoDate(16), status: "applied", location: "Downtown Fairgrounds", boothFee: 85, otherCosts: 20, notes: "Outdoor booth - bring canopy & weights" }
  ],
  sales: [
    { id: "sale-501", date: "12/14/2024", itemName: "Phone Stand", quantity: 3, unitPrice: 12.50, total: 37.50, paymentMethod: "card", eventId: 403, inventoryId: 101, notes: "" },
    { id: "sale-502", date: "12/14/2024", itemName: "Cable Organizer", quantity: 5, unitPrice: 4.00, total: 20.00, paymentMethod: "cash", eventId: 403, inventoryId: 102, notes: "" },
    { id: "sale-503", date: "12/14/2024", itemName: "Desk Nameplate", quantity: 2, unitPrice: 18.00, total: 36.00, paymentMethod: "card", eventId: 403, inventoryId: 103, notes: "Custom engraving" },
    { id: "sale-504", date: "11/20/2024", itemName: "Phone Stand", quantity: 1, unitPrice: 12.50, total: 12.50, paymentMethod: "cash", eventId: 404, inventoryId: 101, notes: "" },
    { id: "sale-505", date: "1/18/2025", itemName: "Cable Organizer", quantity: 8, unitPrice: 4.00, total: 32.00, paymentMethod: "card", eventId: 401, inventoryId: 102, notes: "" },
    { id: "sale-506", date: "1/18/2025", itemName: "Desk Nameplate", quantity: 4, unitPrice: 18.00, total: 72.00, paymentMethod: "card", eventId: 401, inventoryId: 103, notes: "" },
    { id: "sale-507", date: "1/25/2025", itemName: "Phone Stand", quantity: 2, unitPrice: 12.50, total: 25.00, paymentMethod: "cash", eventId: 402, inventoryId: 101, notes: "" },
    { id: "sale-508", date: "2/5/2025", itemName: "Custom Order", quantity: 1, unitPrice: 45.00, total: 45.00, paymentMethod: "card", eventId: null, inventoryId: null, notes: "Commission piece" },
    { id: "sale-509", date: getOffsetLocaleDate(-6), itemName: "Desk Nameplate", quantity: 2, unitPrice: 24.00, total: 48.00, paymentMethod: "online", channelId: "etsy", marketplaceFee: 5.01, shippingCharged: 0, shippingCost: 5.85, eventId: null, inventoryId: 103, notes: "Etsy free-shipping order" },
    { id: "sale-510", date: getOffsetLocaleDate(-3), itemName: "Phone Stand", quantity: 3, unitPrice: 16.00, total: 48.00, paymentMethod: "online", channelId: "etsy", marketplaceFee: 5.42, shippingCharged: 6.00, shippingCost: 5.40, eventId: null, inventoryId: 101, notes: "Etsy buyer-paid shipping" },
    { id: "sale-511", date: getOffsetLocaleDate(-1), itemName: "Cable Organizer", quantity: 4, unitPrice: 5.50, total: 22.00, paymentMethod: "online", channelId: "shopify", marketplaceFee: 0.94, shippingCharged: 4.50, shippingCost: 4.25, eventId: null, inventoryId: 102, notes: "Shopify storefront order" }
  ],
  expenses: [
    { id: 601, date: getOffsetIsoDate(-14), description: "0.4mm Hardened Steel Nozzles (2pk)", category: "Tools & Maintenance", amount: 29.98, eventId: null, notes: "Spare nozzles for X1C & MK4" },
    { id: 602, date: getOffsetIsoDate(-9), description: "Poly Mailers & Thermal Shipping Labels", category: "Packaging Supplies", amount: 24.50, eventId: null, notes: "Restock for Etsy orders" },
    { id: 603, date: getOffsetIsoDate(-5), description: "99% Isopropyl Alcohol & Bed Adhesive", category: "Tools & Maintenance", amount: 16.75, eventId: null, notes: "PEI plate cleaning" },
    { id: 604, date: getOffsetIsoDate(-2), description: "Canopy Tent Sandbag Weights", category: "Event & Booth Fees", amount: 38.00, eventId: 406, notes: "Required for outdoor fairgrounds" }
  ],
  printQueue: [
    {
      id: 701,
      title: "Phone Stand Batch — Plate 1",
      projectName: "Phone Stand Batch",
      fileName: "phone_stand_v3.gcode.3mf",
      plateIndex: 1,
      plateName: "Plate 1",
      plateGcodePath: "Metadata/plate_1.gcode",
      isSlicedGcode: true,
      hours: 3.5,
      qty: 4,
      printerId: 1,
      materials: [{ filamentId: 1, grams: 165 }],
      status: "printing",
      eventId: 405,
      inventoryId: 101,
      accuracy: "exact",
      notes: "",
      createdAt: getOffsetIsoTimestamp(-3),
      startedAt: getOffsetIsoTimestamp(-1.2),
      completedAt: null,
      externalJobId: null
    },
    {
      id: 702,
      title: "Desk Nameplate Batch — Plate 2",
      projectName: "Desk Nameplate Batch",
      fileName: "desk_nameplate_batch.gcode.3mf",
      plateIndex: 2,
      plateName: "Plate 2",
      plateGcodePath: "Metadata/plate_2.gcode",
      isSlicedGcode: true,
      hours: 4.25,
      qty: 3,
      printerId: 1,
      materials: [{ filamentId: 1, grams: 110 }, { filamentId: 3, grams: 48 }],
      status: "queued",
      eventId: 405,
      inventoryId: 103,
      accuracy: "exact",
      notes: "Use 5mm brim — corner lifted on Plate 1 without brim",
      createdAt: getOffsetIsoTimestamp(-2),
      startedAt: null,
      completedAt: null,
      externalJobId: null
    },
    {
      id: 703,
      title: "Flexi Keychains — 12pk",
      projectName: "Flexi Keychains",
      fileName: "flexi_keychains_12pk.gcode.3mf",
      plateIndex: 1,
      plateName: "Plate 1",
      plateGcodePath: "Metadata/plate_1.gcode",
      isSlicedGcode: true,
      hours: 2.75,
      qty: 12,
      printerId: 2,
      materials: [{ filamentId: 4, grams: 96 }, { filamentId: 2, grams: 24 }],
      status: "queued",
      eventId: 405,
      inventoryId: null,
      accuracy: "exact",
      notes: "",
      createdAt: getOffsetIsoTimestamp(-2),
      startedAt: null,
      completedAt: null,
      externalJobId: null
    },
    {
      id: 704,
      title: "Cable Organizer — 6pk Plate",
      projectName: "Cable Organizer",
      fileName: "cable_organizer_6pk.gcode.3mf",
      plateIndex: 1,
      plateName: "Plate 1",
      plateGcodePath: "Metadata/plate_1.gcode",
      isSlicedGcode: true,
      hours: 1.5,
      qty: 6,
      printerId: null,
      materials: [{ filamentId: 2, grams: 72 }],
      status: "queued",
      eventId: 405,
      inventoryId: 102,
      accuracy: "exact",
      notes: "Great quick daytime filler print",
      createdAt: getOffsetIsoTimestamp(-1),
      startedAt: null,
      completedAt: null,
      externalJobId: null
    },
    {
      id: 705,
      title: "Crystal Dragon Display — Overnight",
      projectName: "Crystal Dragon Display",
      fileName: "crystal_dragon_v2.3mf",
      plateIndex: 1,
      plateName: "Plate 1",
      plateGcodePath: "",
      isSlicedGcode: false,
      hours: 9.5,
      qty: 1,
      printerId: null,
      materials: [{ filamentId: 3, grams: 240 }],
      status: "queued",
      eventId: 406,
      inventoryId: null,
      accuracy: "estimated",
      notes: "Best run overnight at 10 PM",
      createdAt: getOffsetIsoTimestamp(-1),
      startedAt: null,
      completedAt: null,
      externalJobId: null
    },
    {
      id: 706,
      title: "Phone Stand Batch — Plate 0",
      projectName: "Phone Stand Batch",
      fileName: "phone_stand_v3.gcode.3mf",
      plateIndex: 1,
      plateName: "Plate 1",
      plateGcodePath: "Metadata/plate_1.gcode",
      isSlicedGcode: true,
      hours: 3.5,
      actualHours: 3.6,
      qty: 4,
      printerId: 1,
      materials: [{ filamentId: 1, grams: 165 }],
      status: "completed",
      eventId: 405,
      inventoryId: 101,
      accuracy: "exact",
      notes: "Clean finish on 0.2mm standard profile",
      createdAt: getOffsetIsoTimestamp(-28),
      startedAt: getOffsetIsoTimestamp(-26),
      completedAt: getOffsetIsoTimestamp(-22.4),
      externalJobId: null
    },
    {
      id: 707,
      title: "Desk Nameplate Batch — Plate 1",
      projectName: "Desk Nameplate Batch",
      fileName: "desk_nameplate_batch.gcode.3mf",
      plateIndex: 1,
      plateName: "Plate 1",
      plateGcodePath: "Metadata/plate_1.gcode",
      isSlicedGcode: true,
      hours: 4.0,
      actualHours: 1.4,
      qty: 3,
      printerId: 1,
      materials: [{ filamentId: 1, grams: 110 }, { filamentId: 3, grams: 48 }],
      status: "failed",
      failedAtPct: 35,
      failureReason: "Bed Adhesion",
      eventId: 405,
      inventoryId: 103,
      accuracy: "exact",
      notes: "Corner lifted — wash PEI plate and add 5mm brim next run",
      createdAt: getOffsetIsoTimestamp(-18),
      startedAt: getOffsetIsoTimestamp(-16),
      completedAt: getOffsetIsoTimestamp(-14.6),
      externalJobId: null
    }
  ],
  rounding: 1
};

const DEFAULT_HISTORY = [
  {
    id: 1001,
    date: "1/18/2025",
    quoteNo: "Q-1001",
    name: "Custom Phone Stand",
    category: "Client Work",
    unitPrice: 12.50,
    priceByProfitMargin: 12.50,
    priceByHourlyRate: 8.00,
    priceByMaterialMultiplier: 6.40,
    costPerItem: 3.20,
    notes: "Sold at craft fair",
    status: "sold",
    eventId: 401,
    details: { name: "Custom Phone Stand", category: "Client Work", qty: 5, hours: 2.5, laborMinutes: 15, extraCosts: 0, materials: [{ filamentId: 1, grams: 45 }], selectedPrinterId: 1, profitMargin: 20 }
  },
  {
    id: 1002,
    date: "1/18/2025",
    quoteNo: "Q-1002",
    name: "Desk Organizer Set",
    category: "Prototypes",
    unitPrice: 24.00,
    priceByProfitMargin: 24.00,
    priceByHourlyRate: 18.00,
    priceByMaterialMultiplier: 14.40,
    costPerItem: 7.20,
    notes: "Popular item at fair",
    status: "sold",
    eventId: 401,
    details: { name: "Desk Organizer Set", category: "Prototypes", qty: 2, hours: 4, laborMinutes: 30, extraCosts: 0, materials: [{ filamentId: 2, grams: 120 }], selectedPrinterId: 1, profitMargin: 20 }
  },
  {
    id: 1003,
    date: "1/25/2025",
    quoteNo: "Q-1003",
    name: "Trophy Base",
    category: "Client Work",
    unitPrice: 18.00,
    priceByProfitMargin: 18.00,
    priceByHourlyRate: 15.00,
    priceByMaterialMultiplier: 9.60,
    costPerItem: 4.80,
    notes: "Sold at maker market",
    status: "sold",
    eventId: 402,
    details: { name: "Trophy Base", category: "Client Work", qty: 3, hours: 3, laborMinutes: 20, extraCosts: 0, materials: [{ filamentId: 3, grams: 85 }], selectedPrinterId: 2, profitMargin: 20 }
  },
  {
    id: 1004,
    date: "12/14/2024",
    quoteNo: "Q-1004",
    name: "Holiday Ornament Set",
    category: "Personal",
    unitPrice: 8.00,
    priceByProfitMargin: 8.00,
    priceByHourlyRate: 6.00,
    priceByMaterialMultiplier: 4.80,
    costPerItem: 2.40,
    notes: "Best seller at holiday pop-up",
    status: "sold",
    eventId: 403,
    details: { name: "Holiday Ornament Set", category: "Personal", qty: 15, hours: 1.5, laborMinutes: 10, extraCosts: 0, materials: [{ filamentId: 3, grams: 25 }], selectedPrinterId: 1, profitMargin: 20 }
  },
  {
    id: 1005,
    date: "12/14/2024",
    quoteNo: "Q-1005",
    name: "Gift Box Inserts",
    category: "Client Work",
    unitPrice: 5.00,
    priceByProfitMargin: 5.00,
    priceByHourlyRate: 4.00,
    priceByMaterialMultiplier: 3.00,
    costPerItem: 1.50,
    notes: "Custom order from holiday event",
    status: "sold",
    eventId: 403,
    details: { name: "Gift Box Inserts", category: "Client Work", qty: 20, hours: 2, laborMinutes: 5, extraCosts: 0, materials: [{ filamentId: 2, grams: 15 }], selectedPrinterId: 2, profitMargin: 20 }
  }
];

// Subscription tier limits
const TIER_LIMITS = {
  free: { maxHistory: 10, maxEvents: 1, squareSync: false },
  pro: { maxHistory: Infinity, maxEvents: Infinity, squareSync: true },
};

const App = () => {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('calculator');
  const [lastTabByGroup, setLastTabByGroup] = useState({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  // Subscription tier (Supabase for logged-in users, localStorage fallback for guests)
  const [userTier, setUserTier] = useState(() => {
    return localStorage.getItem('user_tier') || 'free';
  });

  const tierLimits = TIER_LIMITS[userTier];

  const loadUserTier = async (userId) => {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('tier')
      .eq('id', userId)
      .single();

    if (data?.tier) {
      setUserTier(data.tier);
      localStorage.setItem('user_tier', data.tier);
    } else if (error?.code === 'PGRST116') {
      // No profile yet - create one (trigger should handle this, but just in case)
      await supabase.from('user_profiles').insert({ id: userId, tier: 'free' });
      setUserTier('free');
    }
  };

  // Check for public quote request form URL parameter
  const urlParams = new URLSearchParams(window.location.search);
  const requestUserId = urlParams.get('request');

  // Check for Stripe checkout success
  const checkoutSuccess = urlParams.get('success');
  const checkoutCanceled = urlParams.get('canceled');

  const [library, setLibrary] = useState(() => {
    const saved = localStorage.getItem('studio_db');
    return saved ? JSON.parse(saved) : DEFAULT_LIBRARY;
  });

  const categoryThresholds = library.categoryThresholds || {};
  const lowStockPartsCount = (library.printedParts || []).filter(p => {
    const threshold = p.category && categoryThresholds[p.category] !== undefined
      ? categoryThresholds[p.category]
      : 3;
    return threshold > 0 && p.qty <= threshold;
  }).length;
  const lowStockFilamentsCount = (library.filaments || []).filter(f => (parseFloat(f.grams) || 0) < 100).length;
  const lowStockSuppliesCount = (library.inventory || []).filter(i => (i.qty || 0) < (i.lowStockThreshold ?? 10)).length;
  const activeQueueCount = (library.printQueue || []).filter(q => q.status === 'queued' || q.status === 'printing').length;

  const tabs = {
    calculator: { name: 'Calculator', shortName: 'Calc', icon: Calculator },
    queue: { name: 'Print Queue', shortName: 'Queue', icon: ListOrdered, badge: activeQueueCount || null },
    dashboard: { name: 'Dashboard', icon: BarChart3 },
    quoteHistory: { name: 'Estimates', icon: History },
    events: { name: 'Events', icon: Calendar },
    sales: { name: 'Sales', icon: ShoppingCart },
    requests: { name: 'Requests', icon: Inbox },
    inventory: { name: 'Products', icon: Box, badge: lowStockPartsCount || null },
    filaments: { name: 'Filaments', icon: Layers, badge: lowStockFilamentsCount || null },
    supplies: { name: 'Supplies', icon: Package, badge: lowStockSuppliesCount || null },
    expenses: { name: 'Expenses', icon: Receipt },
    settings: { name: 'Settings', icon: SettingsIcon },
  };

  const navGroups = [
    { id: 'dashboard', name: 'Dashboard', items: ['dashboard'] },
    { id: 'pricing', name: 'Pricing', items: ['calculator', 'quoteHistory', 'requests'] },
    { id: 'queue', name: 'Print Queue', items: ['queue'] },
    { id: 'commerce', name: 'Events & Sales', items: ['events', 'sales'] },
    { id: 'operations', name: 'Inventory & Costs', items: ['inventory', 'filaments', 'supplies', 'expenses'] },
    { id: 'settings', name: 'Settings', items: ['settings'] },
  ];

  const activeGroup = navGroups.find(g => g.items.includes(activeTab)) || navGroups[1];

  const selectTab = (tabKey) => {
    const group = navGroups.find(g => g.items.includes(tabKey));
    setActiveTab(tabKey);
    if (group) {
      setLastTabByGroup(prev => ({ ...prev, [group.id]: tabKey }));
    }
  };

  const selectGroup = (group) => {
    if (group.items.length === 1) {
      selectTab(group.items[0]);
      return;
    }
    if (activeGroup.id === group.id) return;
    const targetTab = lastTabByGroup[group.id] || group.items[0];
    selectTab(targetTab);
  };

  const getGroupBadge = (group) => {
    const total = group.items.reduce((sum, key) => sum + (Number(tabs[key]?.badge) || 0), 0);
    return total > 0 ? total : null;
  };

  const getDefaultJob = (library) => {
    const defaultFilamentId = library.filaments?.[0]?.id || 1;
    return {
      name: "",
      category: "",
      qty: 1,
      hours: 0,
      laborMinutes: 0,
      extraCosts: 0,
      extras: [],
      infill: "15%",
      walls: "3",
      layerHeight: "0.2mm",
      notes: "",
      materials: [{ filamentId: defaultFilamentId, grams: 0 }],
      plates: [{ name: "Plate 1", hours: 0, materials: [{ filamentId: defaultFilamentId, grams: 0 }] }],
      selectedPrinterId: 1,
      overrideShopHourlyRate: ensureNumber(library.shopHourlyRate, 0),
      materialCostMultiplier: 2,
      profitMargin: 20,
      rounding: ensureNumber(library.rounding, 1),
      requestId: null,
      landedPrice: null,
      marketplaceChannelId: 'etsy',
      offsiteAdsRate: 0,
      shippingCost: ensureNumber(library.defaultShippingCost, 0),
      freeShipping: true,
      buyerShipping: 0,
      marketplacePrice: null
    };
  };

  const [job, setJob] = useState(() => getDefaultJob(library));

  const [history, setHistory] = useState(() => {
    const saved = localStorage.getItem('studio_history');
    return saved ? JSON.parse(saved) : DEFAULT_HISTORY;
  });
  const [editingJobId, setEditingJobId] = useState(null);
  const [reEvaluatePartId, setReEvaluatePartId] = useState(null);
  const [spawnModalOpen, setSpawnModalOpen] = useState(false);
  const [requests, setRequests] = useState([]);
  const [toast, setToast] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [guestMode, setGuestMode] = useState(false);
  const [showFreshStartPrompt, setShowFreshStartPrompt] = useState(false);
  const [upgradePrompt, setUpgradePrompt] = useState(null); // null | 'history' | 'events' | 'square'
  const [signupPrompt, setSignupPrompt] = useState(null); // null | 'save' | 'sync'

  const showToast = (message) => {
    setToast(message);
    setTimeout(() => setToast(null), 3000);
  };

  // Load quote requests from Supabase
  const loadRequests = async (uid) => {
    if (!uid) {
      setRequests([]);
      return;
    }
    const { data, error } = await supabase
      .from('quote_requests')
      .select('*')
      .eq('user_id', uid)
      .order('created_at', { ascending: false });

    if (!error && data) {
      setRequests(data);
    }
  };

  // Auth state and data loading
  useEffect(() => {
    // Check current session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) {
        loadFromSupabase(session.user.id);
        loadUserTier(session.user.id);
        loadRequests(session.user.id);
      }
      setLoading(false);
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) {
        loadFromSupabase(session.user.id);
        loadUserTier(session.user.id);
        loadRequests(session.user.id);
      } else {
        setRequests([]);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Handle Stripe checkout return
  useEffect(() => {
    if (checkoutSuccess && session?.user?.id) {
      // Reload tier after successful checkout
      loadUserTier(session.user.id);
      showToast('Welcome to Pro! Your subscription is active.');
      // Clean up URL
      window.history.replaceState({}, '', window.location.pathname);
    } else if (checkoutCanceled) {
      showToast('Checkout canceled');
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [checkoutSuccess, checkoutCanceled, session]);

  // Flush pending saves on visibility change (more reliable than beforeunload)
  useEffect(() => {
    const flushPendingSave = () => {
      if (pendingSaveRef.current && session?.user?.id && saveTimerRef.current) {
        // Clear the debounce timer and save immediately
        clearTimeout(saveTimerRef.current);
        const pending = pendingSaveRef.current;
        supabase
          .from('user_data')
          .upsert({
            user_id: session.user.id,
            library: pending.library,
            history: pending.history,
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id' });
        pendingSaveRef.current = null;
      }
    };

    // Flush when tab becomes hidden (user switching away)
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSave();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      flushPendingSave();
    };
  }, [session?.user?.id]);

  const loadFromSupabase = async (userId) => {
    const { data, error } = await supabase
      .from('user_data')
      .select('library, history')
      .eq('user_id', userId)
      .single();

    if (data) {
      // Existing user - load their data
      if (data.library) {
        setLibrary(data.library);
        localStorage.setItem('studio_db', JSON.stringify(data.library));
      }
      if (data.history) {
        setHistory(data.history);
        localStorage.setItem('studio_history', JSON.stringify(data.history));
      }
    } else if (error && error.code === 'PGRST116') {
      // New user - no data yet, show fresh start prompt
      setShowFreshStartPrompt(true);
    } else if (error) {
      console.error('Error loading data:', error);
    }
  };

  // Debounce timer ref for batching saves
  const saveTimerRef = useRef(null);
  const pendingSaveRef = useRef(null);

  const saveToSupabase = useCallback(async (newLib, newHist) => {
    if (!session?.user?.id) return;

    // Store pending data
    pendingSaveRef.current = { library: newLib, history: newHist };

    // Clear existing timer
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }

    // Debounce: wait 1.5s before saving to batch rapid changes
    saveTimerRef.current = setTimeout(async () => {
      const pending = pendingSaveRef.current;
      if (!pending) return;

      const { error } = await supabase
        .from('user_data')
        .upsert({
          user_id: session.user.id,
          library: pending.library,
          history: pending.history,
          updated_at: new Date().toISOString()
        }, { onConflict: 'user_id' });

      if (error) {
        console.error('Error saving to cloud:', error);
      }
      pendingSaveRef.current = null;
    }, 1500);
  }, [session?.user?.id]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSession(null);
  };

  const jobPlates = getJobPlates(job);
  const jobHours = getTotalJobHours(job);

  const matCost = jobPlates.reduce((total, plate) => {
    return total + (plate.materials || []).reduce((sum, m) => {
      const f = library.filaments.find(x => String(x.id) === String(m.filamentId)) || { price: 0, grams: 1 }; // Default filament if not found
      return sum + (ensureNumber(m.grams) * (ensureNumber(f.price) / Math.max(1, ensureNumber(f.grams))));
    }, 0);
  }, 0);

  const selectedPrinter = library.printers.find(p => p.id === job.selectedPrinterId);
  const printer = selectedPrinter || { watts: 0, cost: 0, hoursOfLife: 1 }; // Default printer if not found, hoursOfLife defaults to 1 to prevent division by zero

  const energy = (jobHours * (ensureNumber(printer.watts) / 1000)) * ensureNumber(library.kwhRate);
  const labor = (ensureNumber(job.laborMinutes) / 60) * ensureNumber(library.laborRate);
  
  const hourlyAmortization = (ensureNumber(printer.cost) / Math.max(1, ensureNumber(printer.hoursOfLife)));
  const depreciationCost = hourlyAmortization * jobHours;

  const extrasItemCost = (job.extras || []).reduce((sum, ex) => {
    const item = (library.inventory || []).find(i => String(i.id) === String(ex.itemId));
    return sum + (item ? ensureNumber(ex.qty) * ensureNumber(item.unitCost) : 0);
  }, 0);
  const extraCostsTotal = extrasItemCost + ensureNumber(job.extraCosts);

  const baseCost = matCost + energy + labor + extraCostsTotal + depreciationCost;

  const qty = Math.max(1, ensureNumber(job.qty));
  const rounding = Math.max(0.01, ensureNumber(job.rounding));
  const costPerItem = baseCost / qty;

  const unroundedPriceByProfitMargin = costPerItem / Math.max(0.01, (1 - (ensureNumber(job.profitMargin) / 100)));
  const unroundedPriceByHourlyRate = (jobHours * ensureNumber(job.overrideShopHourlyRate)) / qty;
  const unroundedPriceByMaterialMultiplier = (matCost * ensureNumber(job.materialCostMultiplier)) / qty;
  const materialCostPerItemAdvanced = (matCost * ensureNumber(job.materialCostMultiplier)) / qty;

  const stats = {
    baseCost, // This remains the total base cost for the job
    energy,
    depreciationCost,
    matCost,
    extraCosts: extraCostsTotal,
    hourlyAmortization,
    priceByProfitMargin: Math.ceil(unroundedPriceByProfitMargin / rounding) * rounding,
    priceByHourlyRate: Math.ceil(unroundedPriceByHourlyRate / rounding) * rounding,
    priceByMaterialMultiplier: Math.ceil(unroundedPriceByMaterialMultiplier / rounding) * rounding,
    costPerItem: costPerItem,
    materialCostPerItemAdvanced: materialCostPerItemAdvanced
  };

  const marketplaceChannels = getMarketplaceChannels(library);
  const selectedMarketplaceChannel =
    marketplaceChannels.find(c => c.id === (job.marketplaceChannelId || 'etsy')) ||
    marketplaceChannels[0];
  const directTargetPrice = job.landedPrice ?? stats.priceByProfitMargin;
  const marketplaceStats = calculateMarketplacePricing({
    directPrice: directTargetPrice,
    costPerItem: stats.costPerItem,
    channel: selectedMarketplaceChannel,
    offsiteAdsRate: ensureNumber(job.offsiteAdsRate, 0),
    shippingCost: ensureNumber(job.shippingCost, 0),
    freeShipping: job.freeShipping !== false,
    buyerShipping: ensureNumber(job.buyerShipping, 0),
    customListingPrice: job.marketplacePrice,
    rounding,
  });

  const saveToDisk = (newLib, newHist = history) => {
    setLibrary(newLib);
    setHistory(newHist);
    localStorage.setItem('studio_db', JSON.stringify(newLib));
    localStorage.setItem('studio_history', JSON.stringify(newHist));
    // Sync to Supabase if logged in
    saveToSupabase(newLib, newHist);
  };

  const buildEstimateEntry = (finalPrice) => ({
    id: generateUniqueId(),
    date: new Date().toLocaleDateString(),
    quoteNo: `Q-${library.nextQuoteNo}`,
    name: job.name || "Untitled Project",
    category: job.category || "",
    unitPrice: finalPrice,
    landedPrice: finalPrice,
    priceByProfitMargin: stats.priceByProfitMargin,
    priceByHourlyRate: stats.priceByHourlyRate,
    priceByMaterialMultiplier: stats.priceByMaterialMultiplier,
    costPerItem: stats.costPerItem,
    notes: job.notes,
    requestId: job.requestId || null,
    status: job.requestId ? 'quoted' : 'draft',
    details: { ...job }
  });

  const handleLogProduction = async () => {
    // Check if guest mode - prompt to sign up
    if (guestMode) {
      setSignupPrompt('save');
      return;
    }

    // Check tier limit for saved quotes
    if (history.length >= tierLimits.maxHistory) {
      setUpgradePrompt('history');
      return;
    }

    const finalPrice = job.landedPrice ?? stats.priceByProfitMargin;
    const newEntry = buildEstimateEntry(finalPrice);

    let updatedLibrary = { ...library, nextQuoteNo: library.nextQuoteNo + 1 };

    // If this was a re-evaluation or estimate from inventory, prompt to update inventory item
    if (reEvaluatePartId) {
      const part = library.printedParts.find(p => p.id === reEvaluatePartId);
      if (part && window.confirm(`Update "${part.name}" in inventory with the new price ($${finalPrice.toFixed(2)}) and print details?`)) {
        updatedLibrary = {
          ...updatedLibrary,
          printedParts: library.printedParts.map(p =>
            p.id === reEvaluatePartId
              ? {
                  ...p,
                  sellingPrice: finalPrice,
                  unitPrice: finalPrice,
                  costPerItem: stats.costPerItem,
                  category: job.category || p.category || "",
                  estimateId: newEntry.id,
                  details: { ...job }
                }
              : p
          )
        };
      }
      setReEvaluatePartId(null);
    }

    saveToDisk(updatedLibrary, [newEntry, ...history]);

    // Update request status to "quoted" if linked to a request
    if (job.requestId) {
      await supabase
        .from('quote_requests')
        .update({ status: 'quoted' })
        .eq('id', job.requestId);
      loadRequests(session?.user?.id); // Refresh requests list
    }

    showToast("Estimate saved!");
  };

  const handleUpdateJob = () => {
    const finalPrice = job.landedPrice ?? stats.priceByProfitMargin;
    const newHistory = history.map(item => {
      if (item.id === editingJobId) {
        return {
          ...item,
          name: job.name,
          category: job.category || "",
          unitPrice: finalPrice,
          landedPrice: finalPrice,
          priceByProfitMargin: stats.priceByProfitMargin,
          priceByHourlyRate: stats.priceByHourlyRate,
          priceByMaterialMultiplier: stats.priceByMaterialMultiplier,
          costPerItem: stats.costPerItem,
          notes: job.notes,
          requestId: job.requestId || null,
          details: { ...job }
        };
      }
      return item;
    });
    saveToDisk(library, newHistory);
    setEditingJobId(null);
    setJob(getDefaultJob(library));
    showToast("Job updated!");
  };

  const handleSpawnToInventory = async ({ items, saveEstimate }) => {
    if (!items || items.length === 0) return;

    let nextHistory = history;
    let nextQuoteNo = library.nextQuoteNo;
    let savedEstimateId = null;

    if (saveEstimate) {
      if (guestMode) {
        setSpawnModalOpen(false);
        setSignupPrompt('save');
        return;
      }
      if (history.length >= tierLimits.maxHistory) {
        setSpawnModalOpen(false);
        setUpgradePrompt('history');
        return;
      }
      const finalPrice = job.landedPrice ?? stats.priceByProfitMargin;
      const newEntry = buildEstimateEntry(finalPrice);
      savedEstimateId = newEntry.id;
      nextHistory = [newEntry, ...history];
      nextQuoteNo += 1;
    }

    const nextParts = [...(library.printedParts || [])];
    const nextCategories = [...(library.categories || [])];
    const baseId = generateUniqueId();

    items.forEach((item, idx) => {
      if (item.category && !nextCategories.some(c => c.toLowerCase() === item.category.toLowerCase())) {
        nextCategories.push(item.category);
      }

      const existingIdx = nextParts.findIndex(
        p => (p.name || '').trim().toLowerCase() === item.name.toLowerCase()
      );

      if (existingIdx > -1) {
        nextParts[existingIdx] = {
          ...nextParts[existingIdx],
          qty: (nextParts[existingIdx].qty || 0) + item.qty,
          sellingPrice: item.sellingPrice,
          unitPrice: item.sellingPrice,
          costPerItem: item.costPerItem,
          category: item.category || nextParts[existingIdx].category || "",
          details: { ...job },
          ...(savedEstimateId ? { estimateId: savedEstimateId } : {}),
        };
      } else {
        nextParts.push({
          id: baseId + idx,
          name: item.name,
          category: item.category,
          qty: item.qty,
          sellingPrice: item.sellingPrice,
          unitPrice: item.sellingPrice,
          costPerItem: item.costPerItem,
          details: { ...job },
          ...(savedEstimateId ? { estimateId: savedEstimateId } : {}),
        });
      }
    });

    saveToDisk(
      {
        ...library,
        nextQuoteNo,
        printedParts: nextParts,
        categories: nextCategories,
      },
      nextHistory
    );

    if (saveEstimate && job.requestId) {
      await supabase
        .from('quote_requests')
        .update({ status: 'quoted' })
        .eq('id', job.requestId);
      loadRequests(session?.user?.id);
    }

    setReEvaluatePartId(null);
    setSpawnModalOpen(false);
    showToast(
      `Added ${items.length} ${items.length === 1 ? 'item' : 'items'} to inventory${saveEstimate ? ' & saved estimate!' : '!'}`
    );
  };

  const handleCancelEdit = () => {
    setEditingJobId(null);
    setJob(getDefaultJob(library));
  };

  const handleAddJobToQueue = () => {
    const plates = getJobPlates(job, library.filaments?.[0]?.id || 1);
    const totalHrs = getTotalJobHours(job);
    const projectName = (job.name || '').trim() || 'Untitled Print';
    const createdAt = new Date().toISOString();
    const isMulti = plates.length > 1;

    const newQueueItems = plates.map((plate, idx) => {
      const plateHours = isMulti
        ? (parseFloat(plate.hours) || 0)
        : (parseFloat(plate.hours) || totalHrs || 0.5);
      const plateLabel = plate.name || `Plate ${idx + 1}`;
      return {
        id: generateUniqueId(),
        title: isMulti ? `${projectName} — ${plateLabel}` : projectName,
        projectName,
        fileName: job.sourceFileName || '',
        plateIndex: idx + 1,
        plateName: plateLabel,
        hours: Math.max(0.05, plateHours),
        qty: idx === plates.length - 1 ? Math.max(1, parseInt(job.qty, 10) || 1) : 1,
        printerId: null, // Land in "To Be Printed" backlog first
        materials: (plate.materials || []).filter(m => (parseFloat(m.grams) || 0) > 0),
        status: 'queued',
        eventId: null,
        inventoryId: reEvaluatePartId && idx === plates.length - 1 ? reEvaluatePartId : null,
        accuracy: 'calculator',
        notes: job.notes || '',
        createdAt,
        startedAt: null,
        completedAt: null,
        externalJobId: null,
      };
    });

    saveToDisk({
      ...library,
      printQueue: [...(library.printQueue || []), ...newQueueItems],
    });
    showToast(
      `Added ${newQueueItems.length} ${newQueueItems.length === 1 ? 'plate' : 'plates'} to "To Be Printed"!`
    );
  };

  const handleJobLoad = (jobDetails, jobId = null) => {
    setJob(jobDetails);
    setEditingJobId(jobId);
    selectTab('calculator');
  };

  const handleAddToInventory = (item) => {
    const existingPartIndex = library.printedParts.findIndex(p => p.name.toLowerCase() === item.name.toLowerCase());
    let newPrintedParts = [...library.printedParts];

    if (existingPartIndex > -1) {
      newPrintedParts[existingPartIndex].qty += item.details.qty;
    } else {
      newPrintedParts.push({
        id: generateUniqueId(),
        name: item.name,
        category: item.category || "",
        qty: item.details.qty,
        sellingPrice: item.unitPrice,
        estimateId: item.id,
        details: item.details,
        costPerItem: item.costPerItem || 0
      });
    }
    saveToDisk({ ...library, printedParts: newPrintedParts });
    showToast(`${item.details.qty} x ${item.name} added to inventory`);
  };

  const handleReEvaluate = (part) => {
    const baseJob = getDefaultJob(library);
    const nextJob = part.details
      ? {
          ...baseJob,
          ...part.details,
          name: part.name || part.details.name || '',
          category: part.category || part.details.category || '',
        }
      : {
          ...baseJob,
          name: part.name || '',
          category: part.category || '',
          landedPrice: part.sellingPrice ?? part.unitPrice ?? null,
        };
    setEditingJobId(null);
    setJob(nextJob);
    setReEvaluatePartId(part.id);
    selectTab('calculator');
  };

  // Show loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-slate-500 font-bold uppercase text-xs tracking-widest">Loading...</p>
        </div>
      </div>
    );
  }

  // Show public quote request form if URL parameter is present
  if (requestUserId) {
    return <QuoteRequestForm userId={requestUserId} shopName={library.shopName} />;
  }

  const enterOfflineMode = () => {
    const savedLib = localStorage.getItem('studio_db');
    const savedHist = localStorage.getItem('studio_history');
    if (savedLib) setLibrary(JSON.parse(savedLib));
    if (savedHist) setHistory(JSON.parse(savedHist));
    setGuestMode(true);
  };

  if (!session && !guestMode) {
    if (showAuth) {
      return <AuthGate onBack={() => setShowAuth(false)} onOfflineMode={enterOfflineMode} />;
    }
    return <LandingPage onGetStarted={() => setShowAuth(true)} onTryDemo={() => {
      // Load sample data for demo
      setLibrary(DEFAULT_LIBRARY);
      setHistory(DEFAULT_HISTORY);
      setGuestMode(true);
    }} />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-12 font-sans">
      {/* Toast notification */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-6 py-3 bg-slate-900 text-white rounded-2xl shadow-xl font-bold text-sm animate-in fade-in slide-in-from-top-2 duration-300">
          {toast}
        </div>
      )}

      {/* Upgrade prompt modal */}
      {upgradePrompt && (
        <UpgradePrompt
          feature={upgradePrompt}
          onClose={() => setUpgradePrompt(null)}
          session={session}
        />
      )}

      {/* Signup prompt modal (for guest users) */}
      {signupPrompt && (
        <SignupPrompt
          feature={signupPrompt}
          onClose={() => setSignupPrompt(null)}
          onSignup={() => {
            setSignupPrompt(null);
            setGuestMode(false);
            setShowAuth(true);
          }}
        />
      )}

      {/* Spawn Inventory Item(s) modal */}
      {spawnModalOpen && (
        <SpawnInventoryModal
          job={job}
          finalPrice={job.landedPrice ?? stats.priceByProfitMargin}
          costPerItem={stats.costPerItem}
          categories={library.categories || []}
          printedParts={library.printedParts || []}
          showSaveEstimateOption={!editingJobId}
          defaultSaveEstimate={!guestMode && !editingJobId && history.length < tierLimits.maxHistory}
          onClose={() => setSpawnModalOpen(false)}
          onConfirm={handleSpawnToInventory}
        />
      )}

      {/* Fresh start prompt (for new users from guest mode) */}
      {showFreshStartPrompt && (
        <FreshStartPrompt
          onFreshStart={() => {
            // Clear to empty state
            const freshLibrary = {
              ...DEFAULT_LIBRARY,
              shopName: library.shopName, // Keep their shop name if they set one
              printedParts: [],
              inventory: [],
              events: [],
              sales: [],
              expenses: [],
              printQueue: [],
            };
            const freshHistory = [];
            setLibrary(freshLibrary);
            setHistory(freshHistory);
            saveToDisk(freshLibrary, freshHistory);
            setShowFreshStartPrompt(false);
            showToast("You're all set! Start creating estimates.");
          }}
          onKeepSamples={() => {
            // Keep current sample data and save to cloud
            saveToDisk(library, history);
            setShowFreshStartPrompt(false);
            showToast("Sample data saved. Explore away!");
          }}
        />
      )}
      {/* Guest mode banner */}
      {guestMode && (
        <div className="bg-blue-600 text-white py-2 px-4 text-center text-sm">
          <span className="font-medium">You're in demo mode.</span>
          {' '}
          <button
            onClick={() => { setGuestMode(false); setShowAuth(true); }}
            className="font-bold underline hover:no-underline"
          >
            Create a free account
          </button>
          {' '}to save your work.
        </div>
      )}
      <header className="max-w-[1600px] mx-auto pt-6 pb-6 px-4 sm:px-8 flex justify-between items-center">
        <div className="flex items-center gap-4">
          <div className="bg-slate-900 p-2.5 rounded-2xl text-white shadow-lg"><tabs.calculator.icon size={22} /></div>
          <h1 className="text-xl font-black tracking-tight">
            3DPrintCompanion
          </h1>
        </div>

        {/* Mobile hamburger button */}
        <button
          className="mobile-menu-btn p-3 bg-white rounded-2xl shadow-sm border border-slate-100"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
        >
          {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>

        {/* Desktop nav */}
        <nav className="desktop-nav bg-white p-1.5 rounded-full shadow-sm border border-slate-100 items-center">
          {navGroups.map((group) => {
            const isActiveGroup = activeGroup.id === group.id;
            const groupBadge = getGroupBadge(group);
            return (
              <button
                key={group.id}
                onClick={() => selectGroup(group)}
                className={`relative px-4 py-2 sm:px-6 sm:py-3 rounded-full font-black text-[10px] uppercase tracking-widest transition-all whitespace-nowrap ${isActiveGroup ? 'bg-slate-900 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'}`}
              >
                {group.name}
                {groupBadge && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center">{groupBadge}</span>
                )}
              </button>
            );
          })}
          {session && (
            <>
              <div className="w-px h-6 bg-slate-200 mx-2" />
              <div className="relative">
                <button
                  onClick={() => setAccountMenuOpen(!accountMenuOpen)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-full font-bold text-[10px] uppercase tracking-widest transition-all ${accountMenuOpen ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-600 hover:bg-slate-50'}`}
                >
                  <User size={14} />
                </button>
                {accountMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-40" onClick={() => setAccountMenuOpen(false)} />
                    <div className="absolute right-0 top-full mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-100 p-4 z-50 space-y-4">
                      <div>
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Signed in as</p>
                        <p className="font-bold text-slate-800 truncate">{session.user?.email}</p>
                      </div>
                      <div className="border-t border-slate-100 pt-4">
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Plan</p>
                            <p className="font-bold text-slate-800 capitalize flex items-center gap-1">
                              {userTier === 'pro' && <Sparkles size={12} className="text-blue-600" />}
                              {userTier}
                            </p>
                          </div>
                          {userTier === 'pro' ? (
                            <button
                              onClick={async () => {
                                try {
                                  const { data } = await supabase.functions.invoke('stripe-portal', {
                                    body: { userId: session.user?.id, returnUrl: window.location.origin },
                                  });
                                  if (data?.url) window.location.href = data.url;
                                } catch (err) {
                                  console.error('Portal error:', err);
                                }
                              }}
                              className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-200 transition"
                            >
                              <CreditCard size={12} /> Billing
                            </button>
                          ) : (
                            <button
                              onClick={() => { setAccountMenuOpen(false); setUpgradePrompt('account'); }}
                              className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 transition"
                            >
                              <Sparkles size={12} /> Upgrade
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="border-t border-slate-100 pt-4">
                        <button
                          onClick={() => { handleLogout(); setAccountMenuOpen(false); }}
                          className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-red-50 text-red-600 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-red-100 transition-all"
                        >
                          <LogOut size={14} /> Sign Out
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </nav>
      </header>

      {/* Mobile menu overlay */}
      {mobileMenuOpen && (
        <div className="mobile-only fixed inset-0 z-50 bg-black/50" onClick={() => setMobileMenuOpen(false)}>
          <nav
            className="absolute top-0 right-0 h-full w-72 bg-white shadow-2xl p-6 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-center mb-8">
              <h2 className="font-black uppercase text-sm tracking-tight">Menu</h2>
              <button onClick={() => setMobileMenuOpen(false)} className="p-2 hover:bg-slate-100 rounded-xl">
                <X size={24} />
              </button>
            </div>
            <div className="space-y-5">
              {navGroups.map((group) => (
                <div key={group.id} className="space-y-1.5">
                  {group.items.length > 1 && (
                    <div className="px-3 text-[10px] font-black uppercase tracking-widest text-slate-400">
                      {group.name}
                    </div>
                  )}
                  {group.items.map((tab) => {
                    const TabIcon = tabs[tab].icon;
                    return (
                      <button
                        key={tab}
                        onClick={() => { selectTab(tab); setMobileMenuOpen(false); }}
                        className={`w-full flex items-center gap-4 px-4 py-3.5 rounded-2xl font-black text-sm uppercase tracking-wide transition-all ${activeTab === tab ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                      >
                        <TabIcon size={18} />
                        {tabs[tab].name}
                        {tabs[tab].badge && (
                          <span className="ml-auto bg-red-500 text-white text-[9px] font-black w-5 h-5 rounded-full flex items-center justify-center">{tabs[tab].badge}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
            {session && (
              <div className="mt-6 pt-6 border-t border-slate-100 space-y-4">
                <div className="px-4">
                  <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Signed in as</p>
                  <p className="font-bold text-slate-800 truncate">{session.user?.email}</p>
                </div>
                <div className="px-4 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Plan</p>
                    <p className="font-bold text-slate-800 capitalize flex items-center gap-1">
                      {userTier === 'pro' && <Sparkles size={12} className="text-blue-600" />}
                      {userTier}
                    </p>
                  </div>
                  {userTier === 'pro' ? (
                    <button
                      onClick={async () => {
                        try {
                          const { data } = await supabase.functions.invoke('stripe-portal', {
                            body: { userId: session.user?.id, returnUrl: window.location.origin },
                          });
                          if (data?.url) window.location.href = data.url;
                        } catch (err) {
                          console.error('Portal error:', err);
                        }
                      }}
                      className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-200 transition"
                    >
                      <CreditCard size={12} /> Billing
                    </button>
                  ) : (
                    <button
                      onClick={() => { setMobileMenuOpen(false); setUpgradePrompt('account'); }}
                      className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 text-white rounded-lg text-xs font-bold hover:bg-blue-700 transition"
                    >
                      <Sparkles size={12} /> Upgrade
                    </button>
                  )}
                </div>
                <button
                  onClick={() => { handleLogout(); setMobileMenuOpen(false); }}
                  className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-red-50 text-red-600 rounded-xl font-black text-[10px] uppercase tracking-widest hover:bg-red-100 transition-all"
                >
                  <LogOut size={14} /> Sign Out
                </button>
              </div>
            )}
          </nav>
        </div>
      )}

      {/* Mobile/tablet sub-navigation strip for multi-tab stages */}
      {activeGroup.items.length > 1 && (
        <div className="mobile-only max-w-6xl mx-auto px-4 sm:px-8 mb-6">
          <div className="inline-flex flex-wrap items-center gap-1.5 bg-white p-1.5 rounded-2xl shadow-sm border border-slate-100">
            {activeGroup.items.map((tabKey) => {
              const TabIcon = tabs[tabKey].icon;
              const isActive = activeTab === tabKey;
              return (
                <button
                  key={tabKey}
                  onClick={() => selectTab(tabKey)}
                  className={`relative flex items-center gap-2 px-4 py-2 rounded-xl font-black text-[10px] uppercase tracking-widest transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  <TabIcon size={14} />
                  {tabs[tabKey].name}
                  {tabs[tabKey].badge && (
                    <span className="bg-red-500 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                      {tabs[tabKey].badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <main className="max-w-[1600px] mx-auto px-4 sm:px-8">
        <div className={activeGroup.items.length > 1 ? 'max-w-[1256px] mx-auto flex items-start gap-5' : ''}>
          {/* Desktop sticky left sub-navigation rail */}
          {activeGroup.items.length > 1 && (
            <aside
              aria-label={`${activeGroup.name} navigation`}
              className="desktop-nav flex-col gap-2 bg-white p-2 rounded-[2rem] shadow-sm border border-slate-100 sticky top-8 shrink-0 w-[82px]"
            >
              {activeGroup.items.map((tabKey) => {
                const TabIcon = tabs[tabKey].icon;
                const isActive = activeTab === tabKey;
                const shortLabel = tabs[tabKey].shortName || tabs[tabKey].name;
                return (
                  <button
                    key={tabKey}
                    onClick={() => selectTab(tabKey)}
                    title={tabs[tabKey].name}
                    className={`relative w-full flex flex-col items-center justify-center gap-1 py-3 px-1.5 rounded-2xl transition-all ${
                      isActive
                        ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                        : 'text-slate-400 hover:text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <TabIcon size={18} />
                    <span className="text-[8.5px] font-black uppercase tracking-wider leading-tight text-center">
                      {shortLabel}
                    </span>
                    {tabs[tabKey].badge && (
                      <span className="absolute top-1.5 right-1.5 bg-red-500 text-white text-[8px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                        {tabs[tabKey].badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </aside>
          )}

          <div className={activeGroup.items.length > 1 ? 'flex-1 min-w-0' : ''}>
        {activeTab === 'calculator' ? (
          <div className="studio-cockpit max-w-6xl mx-auto">
            <div className="left-workbench bg-white rounded-studio border border-slate-100 shadow-sm">
              <CalculatorTab
                job={job}
                setJob={setJob}
                library={library}
                saveToDisk={saveToDisk}
                stats={stats}
                marketplaceChannels={marketplaceChannels}
                marketplaceStats={marketplaceStats}
                requests={requests}
              />
            </div>
            <div className="right-engine">
              <div className="bg-[#1e60ff] rounded-studio p-6 sm:p-8 text-white shadow-2xl flex flex-col">
                <div className="mb-8 px-1 flex justify-between items-start">
                  <div>
                    <h3 className="text-[10px] font-black uppercase tracking-[0.3em] opacity-60 mb-1">Pricing Engine</h3>
                    <p className="text-[9px] font-bold opacity-40 uppercase tracking-widest">Live Quote v2.4</p>
                  </div>
                  <div className="text-right">
                    <span className="text-[9px] font-black opacity-50 block mb-1">Cost Per Item</span>
                    <h3 className="text-lg sm:text-xl font-black text-blue-200">${stats.costPerItem.toFixed(2)}</h3>
                  </div>
                </div>
                <div className="space-y-4 flex-grow">
                  <div
                    onClick={() => setJob({ ...job, landedPrice: stats.priceByProfitMargin })}
                    className="bg-white/10 border border-white/20 rounded-[2rem] p-6 cursor-pointer hover:bg-white/20 transition-all"
                  >
                    <span className="text-[9px] font-black uppercase tracking-widest block mb-1 opacity-40">Profit Margin ({job.profitMargin}%)</span>
                    <h2 className="text-2xl sm:text-3xl font-black tabular-nums">${stats.priceByProfitMargin.toFixed(2)}</h2>
                  </div>
                  <div
                    onClick={() => setJob({ ...job, landedPrice: stats.priceByHourlyRate })}
                    className="bg-white/10 border border-white/20 rounded-[2rem] p-6 cursor-pointer hover:bg-white/20 transition-all"
                  >
                    <span className="text-[9px] font-black uppercase tracking-widest block mb-1 opacity-40">Hourly Rate (${job.overrideShopHourlyRate}/hr)</span>
                    <h2 className="text-2xl sm:text-3xl font-black tabular-nums">${stats.priceByHourlyRate.toFixed(2)}</h2>
                  </div>
                  <div
                    onClick={() => setJob({ ...job, landedPrice: stats.priceByMaterialMultiplier })}
                    className="bg-white/10 border border-white/20 rounded-[2rem] p-6 cursor-pointer hover:bg-white/20 transition-all"
                  >
                    <span className="text-[9px] font-black uppercase tracking-widest block mb-1 opacity-40">Material Cost (x{job.materialCostMultiplier})</span>
                    <h2 className="text-2xl sm:text-3xl font-black tabular-nums">${stats.priceByMaterialMultiplier.toFixed(2)}</h2>
                  </div>
                  {(() => {
                    const directNetProfit = directTargetPrice - stats.costPerItem;
                    const directMarginPct = directTargetPrice > 0 ? (directNetProfit / directTargetPrice) * 100 : 0;
                    const onlineSurcharge = marketplaceStats.activeListingPrice - directTargetPrice;
                    const profitDelta = marketplaceStats.netProfit - directNetProfit;
                    return (
                      <>
                        <div className="bg-white rounded-[2rem] p-6">
                          <span className="text-[9px] font-black uppercase tracking-widest block mb-1 text-blue-400">Landed Price (In-Person)</span>
                          <div className="flex items-baseline text-blue-600">
                            <span className="text-2xl sm:text-3xl font-black">$</span>
                            <input
                              type="number"
                              step="0.01"
                              value={job.landedPrice ?? ''}
                              onChange={(e) => setJob({ ...job, landedPrice: e.target.value === '' ? null : parseFloat(e.target.value) })}
                              placeholder={stats.priceByProfitMargin.toFixed(2)}
                              className="landed-price-input font-black tabular-nums text-blue-600 placeholder:text-blue-300"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-2 text-[10px] font-bold text-slate-400">
                            <span>Cost ${stats.costPerItem.toFixed(2)}</span>
                            <span className={directNetProfit < 0 ? 'text-red-600 font-black' : 'text-emerald-600 font-black'}>
                              • Net ${directNetProfit.toFixed(2)} ({directMarginPct.toFixed(0)}%)
                            </span>
                          </div>
                        </div>
                        <div className="bg-amber-50 border-2 border-amber-200/90 rounded-[2rem] p-6">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[9px] font-black uppercase tracking-widest text-amber-700 truncate">
                              If Selling on {selectedMarketplaceChannel.name}
                            </span>
                            {marketplaceStats.hasCustomOverride && (
                              <button
                                type="button"
                                onClick={() => setJob({ ...job, marketplacePrice: null })}
                                className="text-[9px] font-black uppercase tracking-wider text-amber-800 bg-amber-200/80 hover:bg-amber-200 px-2 py-0.5 rounded-full transition-colors shrink-0"
                              >
                                Match In-Person (${marketplaceStats.recommendedListingPrice.toFixed(0)})
                              </button>
                            )}
                          </div>
                          <div className="flex items-baseline text-amber-800">
                            <span className="text-2xl sm:text-3xl font-black">$</span>
                            <input
                              type="number"
                              step="0.01"
                              value={job.marketplacePrice ?? ''}
                              onChange={(e) => setJob({ ...job, marketplacePrice: e.target.value === '' ? null : parseFloat(e.target.value) })}
                              placeholder={marketplaceStats.recommendedListingPrice.toFixed(2)}
                              className="landed-price-input font-black tabular-nums text-amber-800 placeholder:text-amber-500/70"
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-2 text-[10px] font-bold text-amber-800/80">
                            <span>Fees -${marketplaceStats.totalFees.toFixed(2)}</span>
                            {marketplaceStats.actualShipping > 0 && (
                              <span>
                                • {marketplaceStats.freeShipping
                                  ? `Free Ship -$${marketplaceStats.actualShipping.toFixed(2)}`
                                  : `Ship +$${marketplaceStats.chargedShipping.toFixed(2)} / -$${marketplaceStats.actualShipping.toFixed(2)}`}
                              </span>
                            )}
                            <span className={marketplaceStats.netProfit < 0 ? 'text-red-600 font-black' : 'text-emerald-700 font-black'}>
                              • Net ${marketplaceStats.netProfit.toFixed(2)} ({marketplaceStats.netMarginPercent.toFixed(0)}%)
                            </span>
                          </div>
                          {directTargetPrice > 0 && (
                            <div className="mt-1.5 text-[10px] font-bold">
                              {!marketplaceStats.hasCustomOverride ? (
                                <span className="text-amber-700/80">
                                  {onlineSurcharge >= 0 ? `+$${onlineSurcharge.toFixed(2)}` : `-$${Math.abs(onlineSurcharge).toFixed(2)}`} surcharge • Matches in-person profit
                                </span>
                              ) : (
                                <span className={profitDelta < -0.01 ? 'text-red-600' : 'text-emerald-700'}>
                                  {profitDelta >= 0 ? `+$${profitDelta.toFixed(2)}` : `-$${Math.abs(profitDelta).toFixed(2)}`} vs. in-person profit
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </>
                    );
                  })()}
                </div>
                <div className="mt-8"></div>
                {editingJobId ? (
                  <div className="flex flex-col sm:flex-row gap-4">
                    <button onClick={handleUpdateJob} className="w-full py-4 sm:py-5 bg-blue-500 hover:bg-blue-600 text-white rounded-2xl font-black text-[11px] uppercase tracking-[0.3em] shadow-2xl transition-all">
                      Save Changes
                    </button>
                    <button onClick={handleCancelEdit} className="w-full py-4 sm:py-5 bg-slate-600 hover:bg-slate-700 text-white rounded-2xl font-black text-[11px] uppercase tracking-[0.3em] shadow-2xl transition-all">
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button onClick={handleLogProduction} className="w-full py-4 sm:py-5 bg-slate-900 hover:bg-black text-white rounded-2xl font-black text-[11px] uppercase tracking-[0.3em] shadow-2xl transition-all">
                    Save Estimate
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSpawnModalOpen(true)}
                  className="mt-3 w-full py-3.5 bg-white/15 hover:bg-white/25 border border-white/25 text-white rounded-2xl font-black text-[10px] uppercase tracking-[0.25em] transition-all flex items-center justify-center gap-2"
                >
                  <Box size={14} /> Add to Inventory
                </button>
                <button
                  type="button"
                  onClick={handleAddJobToQueue}
                  className="mt-2.5 w-full py-3 bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-2xl font-black text-[10px] uppercase tracking-[0.25em] transition-all flex items-center justify-center gap-2"
                >
                  <ListOrdered size={14} /> Add to Print Queue
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto bg-white rounded-studio border border-slate-100 shadow-sm p-4 sm:p-6">
             {activeTab === 'dashboard' && <DashboardTab library={library} history={history} />}
             {activeTab === 'queue' && <PrintQueueTab library={library} saveToDisk={saveToDisk} showToast={showToast} session={session} />}
             {activeTab === 'events' && <EventsTab library={library} history={history} saveToDisk={saveToDisk} tierLimits={tierLimits} onUpgradeClick={() => setUpgradePrompt('events')} />}
             {activeTab === 'sales' && <SalesTab library={library} saveToDisk={saveToDisk} />}
             {activeTab === 'requests' && <RequestsTab session={session} history={history} />}
             {activeTab === 'inventory' && <InventoryTab library={library} history={history} saveToDisk={saveToDisk} handleReEvaluate={handleReEvaluate} />}
             {activeTab === 'filaments' && <FilamentsTab library={library} saveToDisk={saveToDisk} />}
             {activeTab === 'supplies' && <SuppliesTab library={library} saveToDisk={saveToDisk} />}
             {activeTab === 'expenses' && <ExpensesTab library={library} saveToDisk={saveToDisk} />}
             {activeTab === 'quoteHistory' && <QuoteHistoryTab history={history} saveToDisk={saveToDisk} library={library} handleJobLoad={handleJobLoad} handleAddToInventory={handleAddToInventory} requests={requests} />}
             {activeTab === 'settings' && <SettingsTab library={library} saveToDisk={saveToDisk} history={history} session={session} tierLimits={tierLimits} onUpgradeClick={() => setUpgradePrompt('square')} />}
          </div>
        )}
          </div>
        </div>
      </main>
    </div>
  );
};

export default App;