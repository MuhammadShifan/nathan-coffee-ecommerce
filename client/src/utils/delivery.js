export const DELIVERY_RATE_PER_KG = 40;

export const parseWeightInGrams = (weightStr) => {
  if (weightStr === null || weightStr === undefined) return 0;
  const clean = String(weightStr).trim().toLowerCase();
  if (!clean) return 0;

  const match = clean.match(/(\d+(?:\.\d+)?)\s*(kg|kgs|g|gm|gms|gram|grams)\b/i);
  if (match) {
    const value = parseFloat(match[1]);
    if (isNaN(value) || value <= 0) return 0;
    const unit = match[2].toLowerCase();
    if (unit.startsWith('kg')) {
      return Math.round(value * 1000);
    }
    return Math.round(value);
  }

  return 0;
};

export const calculateTotalWeightGrams = (items = []) => {
  if (!Array.isArray(items) || items.length === 0) return 0;
  return items.reduce((total, item) => {
    const unitWeightGrams = parseWeightInGrams(item?.weight || item?.selectedWeight);
    const qty = Math.max(1, parseInt(item?.quantity, 10) || 1);
    return total + unitWeightGrams * qty;
  }, 0);
};

export const calculateDeliveryCharge = (items = []) => {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const totalWeightGrams = calculateTotalWeightGrams(items);
  if (totalWeightGrams <= 1000) return DELIVERY_RATE_PER_KG;
  return Math.max(1, Math.ceil(totalWeightGrams / 1000)) * DELIVERY_RATE_PER_KG;
};

