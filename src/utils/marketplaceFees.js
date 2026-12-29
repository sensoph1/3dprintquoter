/**
 * Marketplace fee presets and back-calculation utilities for online selling
 * (Etsy, Shopify, eBay, Square, and custom channels) with shipping support.
 */

export const DEFAULT_MARKETPLACE_CHANNELS = [
  {
    id: 'etsy',
    name: 'Etsy',
    percentFee: 9.5,
    flatFee: 0.45,
    feeOnShipping: true,
    supportsOffsiteAds: true,
    notes: '6.5% transaction + 3% + $0.25 payment + $0.20 listing',
  },
  {
    id: 'shopify',
    name: 'Shopify',
    percentFee: 2.9,
    flatFee: 0.30,
    feeOnShipping: true,
    supportsOffsiteAds: false,
    notes: '2.9% + $0.30 online payment processing',
  },
  {
    id: 'ebay',
    name: 'eBay',
    percentFee: 13.25,
    flatFee: 0.30,
    feeOnShipping: true,
    supportsOffsiteAds: false,
    notes: '13.25% final value fee + $0.30 per order',
  },
  {
    id: 'square',
    name: 'Square (In-Person)',
    percentFee: 2.6,
    flatFee: 0.15,
    feeOnShipping: false,
    supportsOffsiteAds: false,
    notes: '2.6% + $0.15 tap/chip card fee',
  },
];

export const getMarketplaceChannels = (library) => {
  if (Array.isArray(library?.marketplaceChannels) && library.marketplaceChannels.length > 0) {
    return library.marketplaceChannels;
  }
  return DEFAULT_MARKETPLACE_CHANNELS;
};

/**
 * Calculate recommended marketplace listing price (preserving exact direct-sale profit)
 * and full fee/shipping/net-profit breakdown for the active listing price.
 */
export const calculateMarketplacePricing = ({
  directPrice = 0,
  costPerItem = 0,
  channel = DEFAULT_MARKETPLACE_CHANNELS[0],
  offsiteAdsRate = 0,
  shippingCost = 0,
  freeShipping = true,
  buyerShipping = 0,
  customListingPrice = null,
  rounding = 1,
} = {}) => {
  const safeDirect = Math.max(0, Number(directPrice) || 0);
  const safeCost = Math.max(0, Number(costPerItem) || 0);
  const safeShippingCost = Math.max(0, Number(shippingCost) || 0);
  const chargedShipping = freeShipping ? 0 : Math.max(0, Number(buyerShipping) || 0);

  const basePercent = Math.max(0, Number(channel?.percentFee) || 0);
  const adsPercent = channel?.supportsOffsiteAds ? Math.max(0, Number(offsiteAdsRate) || 0) : 0;
  const totalPercent = Math.min(95, basePercent + adsPercent);
  const r = totalPercent / 100;
  const flatFee = Math.max(0, Number(channel?.flatFee) || 0);
  const feeOnShipping = channel?.feeOnShipping !== false;
  const rShip = feeOnShipping ? r : 0;

  // Back-calculate listing price so net payout after marketplace fees & actual shipping == directPrice
  // P + chargedShipping - ((P + (feeOnShipping ? chargedShipping : 0)) * r + flatFee) - actualShipping = directPrice
  // => P * (1 - r) = directPrice + actualShipping - chargedShipping * (1 - rShip) + flatFee
  const numerator = safeDirect + safeShippingCost - chargedShipping * (1 - rShip) + flatFee;
  const unroundedRecommended = safeDirect > 0 || safeShippingCost > 0
    ? Math.max(0, numerator / Math.max(0.05, 1 - r))
    : 0;

  const safeRounding = Math.max(0.01, Number(rounding) || 1);
  const recommendedListingPrice = unroundedRecommended > 0
    ? Math.ceil(unroundedRecommended / safeRounding) * safeRounding
    : 0;

  const hasCustomOverride =
    customListingPrice !== null &&
    customListingPrice !== undefined &&
    customListingPrice !== '' &&
    !Number.isNaN(Number(customListingPrice));
  const activeListingPrice = hasCustomOverride
    ? Math.max(0, Number(customListingPrice))
    : recommendedListingPrice;

  const orderTotal = activeListingPrice + chargedShipping;
  const feeableBase = activeListingPrice + (feeOnShipping ? chargedShipping : 0);
  const percentFeeAmount = activeListingPrice > 0 || chargedShipping > 0 ? feeableBase * r : 0;
  const appliedFlatFee = activeListingPrice > 0 || chargedShipping > 0 ? flatFee : 0;
  const totalFees = percentFeeAmount + appliedFlatFee;

  const netPayout = orderTotal - totalFees - safeShippingCost;
  const netProfit = netPayout - safeCost;
  const netMarginPercent = orderTotal > 0 ? (netProfit / orderTotal) * 100 : 0;
  const directProfit = safeDirect - safeCost;

  return {
    channel,
    totalPercent,
    flatFee: appliedFlatFee,
    feeOnShipping,
    chargedShipping,
    actualShipping: safeShippingCost,
    freeShipping,
    recommendedListingPrice,
    activeListingPrice,
    hasCustomOverride,
    orderTotal,
    percentFeeAmount,
    totalFees,
    netPayout,
    netProfit,
    netMarginPercent,
    directProfit,
  };
};

/**
 * Estimate marketplace fees for an actual sale given item total, shipping charged, and channel preset.
 */
export const estimateSaleFees = ({
  itemTotal = 0,
  shippingCharged = 0,
  channel = null,
  offsiteAdsRate = 0,
} = {}) => {
  if (!channel) return 0;
  const safeTotal = Math.max(0, Number(itemTotal) || 0);
  const safeShip = Math.max(0, Number(shippingCharged) || 0);
  if (safeTotal <= 0 && safeShip <= 0) return 0;

  const basePercent = Math.max(0, Number(channel.percentFee) || 0);
  const adsPercent = channel.supportsOffsiteAds ? Math.max(0, Number(offsiteAdsRate) || 0) : 0;
  const r = Math.min(95, basePercent + adsPercent) / 100;
  const flatFee = Math.max(0, Number(channel.flatFee) || 0);
  const feeable = safeTotal + (channel.feeOnShipping !== false ? safeShip : 0);
  return Math.round((feeable * r + flatFee) * 100) / 100;
};

/**
 * Resolve the normalized channel ID for a sale record (handles legacy Square & manual sales).
 */
export const getSaleChannelId = (sale) => {
  if (sale?.channel) return sale.channel;
  if (sale?.squareSource || sale?.paymentMethod === 'square') return 'square';
  return 'direct';
};

/**
 * Resolve human-readable channel label for a sale record.
 */
export const getSaleChannelLabel = (sale, channels = DEFAULT_MARKETPLACE_CHANNELS) => {
  const id = getSaleChannelId(sale);
  if (id === 'direct') return 'Direct / In-Person';
  const match = (channels || DEFAULT_MARKETPLACE_CHANNELS).find(c => c.id === id);
  return match ? match.name : id;
};

/**
 * Compute consistent financial metrics for a sale record (used by SalesTab, DashboardTab, and CSV export).
 */
export const computeSaleFinancials = (sale, printedParts = []) => {
  const itemRevenue = Math.max(0, Number(sale?.total) || 0);
  const shippingCharged = Math.max(0, Number(sale?.shippingCharged) || 0);
  const shippingCost = Math.max(0, Number(sale?.shippingCost) || 0);
  const marketplaceFees = Math.max(0, Number(sale?.marketplaceFees) || 0);
  const grossRevenue = itemRevenue + shippingCharged;
  const netPayout = grossRevenue - marketplaceFees - shippingCost;

  const linkedPart = sale?.inventoryId
    ? (printedParts || []).find(p => String(p.id) === String(sale.inventoryId)) || null
    : null;
  const qty = Math.max(1, Number(sale?.quantity) || 1);
  const unitCost = linkedPart ? Math.max(0, Number(linkedPart.costPerItem) || 0) : 0;
  const cogs = unitCost * qty;
  const netProfit = netPayout - cogs;

  return {
    itemRevenue,
    shippingCharged,
    shippingCost,
    marketplaceFees,
    grossRevenue,
    netPayout,
    cogs,
    netProfit,
    linkedPart,
    category: linkedPart?.category || null,
    hasFeesOrShipping: marketplaceFees > 0 || shippingCharged > 0 || shippingCost > 0,
  };
};
