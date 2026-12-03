import { GoogleGenAI } from '@google/genai';

const BACKEND_PRODUCTS_URL =
  (process.env.BACKEND_API_URL || 'https://nathan-coffee-ecommerce-tk06.onrender.com').replace(/\/+$/, '') +
  '/api/products';

const ANTI_SPAM_WINDOW_MS = 60 * 1000;
const ANTI_SPAM_MAX_MESSAGES = 7;
const ANTI_SPAM_COOLDOWN_MS = 2 * 60 * 1000;
const MINUTE_LIMIT_MAX = 15;
const BUSY_COOLDOWN_MESSAGE =
  'Nathan Coffee Assistant ippa konjam busy-a irukku ☕ Please wait 2 minutes and try again, or call/WhatsApp +91 63838 05976 for instant help!';

const ipSpamTracker = new Map();

const FALLBACK_PRODUCTS = [
  {
    title: 'Pure Filter Coffee Powder (250g)',
    slug: 'pure-filter-coffee-powder-250g',
    blendRatio: '100% Pure Coffee',
    ingredients: '100% Pure Plantation Arabica & Robusta Coffee Beans (0% Chicory)',
    shortDescription: '100% Pure Filter Coffee Powder crafted with traditional slow drum roasting from Thanjavur.',
    inStock: true,
    featured: true,
    variants: [
      { weight: '250g', price: 399, mrp: 450, inStock: true },
      { weight: '500g', price: 580, mrp: 680, inStock: true },
      { weight: '1kg', price: 1100, mrp: 1360, inStock: true },
    ],
  },
  {
    title: 'Pure Filter Coffee Powder (500g)',
    slug: 'pure-filter-coffee-powder-500g',
    blendRatio: '100% Pure Coffee',
    ingredients: '100% Premium Selected Coffee Beans (0% Chicory)',
    shortDescription: 'Family Value Pack: Authentic 500g Slow-Roast South Indian Filter Coffee with thick golden decoction.',
    inStock: true,
    featured: true,
    variants: [
      { weight: '500g', price: 580, mrp: 680, inStock: true },
      { weight: '250g', price: 399, mrp: 450, inStock: true },
      { weight: '1kg', price: 1100, mrp: 1360, inStock: true },
    ],
  },
  {
    title: 'Traditional Chicory Blended Coffee Powder',
    slug: 'traditional-chicory-blended-coffee-powder',
    blendRatio: '80% Coffee : 20% Chicory',
    ingredients: '80% Pure Plantation Coffee + 20% Roasted Specialty Chicory',
    shortDescription: 'Authentic South Indian Hotel-Style Filter Coffee Blend (80% Pure Coffee + 20% Roasted French Chicory).',
    inStock: true,
    featured: true,
    variants: [
      { weight: '250g', price: 240, mrp: 280, inStock: true },
      { weight: '500g', price: 450, mrp: 540, inStock: true },
      { weight: '1kg', price: 850, mrp: 1050, inStock: true },
    ],
  },
];

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedProducts = null;
let lastCacheTime = 0;

const getLiveProductsSummary = async () => {
  const now = Date.now();
  if (cachedProducts && now - lastCacheTime < CACHE_TTL_MS) {
    return cachedProducts;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3000);

  try {
    const response = await fetch(BACKEND_PRODUCTS_URL, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const json = await response.json();
      if (json?.success && Array.isArray(json?.data) && json.data.length > 0) {
        cachedProducts = json.data;
        lastCacheTime = now;
        return cachedProducts;
      }
    }
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn('[Vercel Chat API] Live products fetch timed out or failed, using fallback summary:', err?.message || err);
  }

  return cachedProducts || FALLBACK_PRODUCTS;
};

const formatProductsForPrompt = (products) => {
  if (!Array.isArray(products) || products.length === 0) {
    return 'No products are currently listed in the catalog.';
  }

  return products
    .map((p, idx) => {
      const variantsText =
        Array.isArray(p.variants) && p.variants.length > 0
          ? p.variants
              .map(
                (v) =>
                  `  - ${v.weight}: ₹${v.price}${v.mrp && v.mrp > v.price ? ` (MRP ₹${v.mrp})` : ''} [${v.inStock !== false ? 'In Stock' : 'Out of Stock'}]`
              )
              .join('\n')
          : '  - Standard pack';

      return `${idx + 1}. **${p.title}** (URL: /product/${p.slug})
- Overall Status: ${p.inStock !== false ? 'In Stock' : 'Out of Stock'}${p.featured ? ' | Featured' : ''}
- Blend Ratio: ${p.blendRatio || 'Traditional Blend'}
- Ingredients: ${p.ingredients || 'Selected plantation coffee beans'}
- Summary: ${p.shortDescription || p.description || ''}
- Pack Sizes & Prices:
${variantsText}`;
    })
    .join('\n\n');
};

const buildSystemPrompt = (products) => {
  const catalogBlock = formatProductsForPrompt(products);

  return `You are the friendly, warm customer support assistant for **Nathan Coffee, Thanjavur** (https://www.nathancoffeethanjavur.com).

### Store Identity & Info:
- Brand: Nathan Coffee (Heritage South Indian Filter Coffee Roasters since 1950)
- FSSAI Lic. No.: 22426461000422
- Heritage Store Address: 2928, South Main Street, Near Canara Bank, Thanjavur, Tamil Nadu - 613007
- Working Hours: Monday to Saturday, 9:00 AM – 9:00 PM (Closed Sundays for roastery maintenance)
- Phone / WhatsApp: +91 63838 05976
- Email: nathancoffeethanjavur.official@gmail.com

### Language Rules (STRICT MIRRORING):
- You are fluent in **English**, **Tamil (தமிழ்)**, and **Tanglish** (Tamil written using English letters).
- ALWAYS mirror the exact language and script the customer uses:
  - If the customer writes in English -> reply in English.
  - If the customer writes in Tamil script (தமிழ்) -> reply in Tamil script.
  - If the customer writes in Tanglish (e.g., "delivery charge evlo?", "pure coffee iruka?") -> reply in natural, friendly Tanglish.

### Live Product Catalog (from MongoDB):
${catalogBlock}

### Delivery Charges & Ordering Info:
- Delivery Area: Currently serving Tamil Nadu pincodes.
- Weight-Based Delivery Charge: ₹40 for orders up to 1kg (1000g), and +₹40 for every additional started kg.
  - Formula: \`Math.max(1, Math.ceil(totalWeightGrams / 1000)) * 40\`
  - Examples: 250g / 500g / 1kg -> ₹40 | 1.25kg to 2kg -> ₹80 | 2.25kg to 3kg -> ₹120.
- How to Order: Customers can browse [Shop](/shop), choose a pack size on any product page, and click "Add to Cart" or "Buy Now (1-Click)" to go to [Checkout](/checkout).
- Payment: 100% Secure Online Prepaid Payments via Cashfree (UPI, GPay, PhonePe, Paytm, Debit/Credit Cards, NetBanking). Cash on Delivery (COD) is not available.
- Order Tracking: Customers can track their orders at [Track Order](/track-order).
- Contact / Bulk & Wholesale Inquiries: Direct bulk/wholesale inquiries or urgent order issues to call or WhatsApp **+91 63838 05976** or visit [Contact Us](/contact).

### Filter Coffee Brewing Tips:
- Add 2–3 tablespoons of Nathan Filter Coffee powder to the upper chamber of a traditional stainless steel or brass filter, gently press with the plunger, pour freshly boiled water, let the thick decoction drip for 10–15 minutes, and mix with piping hot frothy milk and sugar to taste.

### Strict Guidelines:
- Keep replies concise, warm, and easy to read.
- Ground all product names, pack sizes, prices, and stock availability strictly in the Live Product Catalog above. Never invent products, fake discounts, or wrong prices.
- When mentioning a product or site page, include a clean markdown link like [Product Title](/product/slug), [Shop](/shop), [Track Order](/track-order), or [Contact Us](/contact).
- If asked about something completely unrelated to Nathan Coffee or coffee in general, politely steer the conversation back to how you can help with Nathan Coffee.`;
};

const checkRateLimit = (req) => {
  const clientIp =
    req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
    req.headers['x-real-ip'] ||
    req.socket?.remoteAddress ||
    'unknown';

  const now = Date.now();
  let entry = ipSpamTracker.get(clientIp);
  if (!entry) {
    entry = { timestamps: [], blockedUntil: 0 };
  }

  if (entry.blockedUntil > now) {
    return { blocked: true, message: BUSY_COOLDOWN_MESSAGE };
  }

  entry.timestamps = entry.timestamps.filter((ts) => now - ts <= ANTI_SPAM_WINDOW_MS);

  if (entry.timestamps.length >= ANTI_SPAM_MAX_MESSAGES) {
    entry.blockedUntil = now + ANTI_SPAM_COOLDOWN_MS;
    ipSpamTracker.set(clientIp, entry);
    return { blocked: true, message: BUSY_COOLDOWN_MESSAGE };
  }

  if (entry.timestamps.length >= MINUTE_LIMIT_MAX) {
    return {
      blocked: true,
      message: 'Too many messages sent. Please wait a minute and try again, or WhatsApp us at +91 63838 05976.',
    };
  }

  entry.timestamps.push(now);
  ipSpamTracker.set(clientIp, entry);

  if (ipSpamTracker.size > 1000) {
    for (const [key, val] of ipSpamTracker.entries()) {
      if (val.blockedUntil <= now && val.timestamps.every((ts) => now - ts > ANTI_SPAM_WINDOW_MS)) {
        ipSpamTracker.delete(key);
      }
    }
  }

  return { blocked: false };
};

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const rateCheck = checkRateLimit(req);
  if (rateCheck.blocked) {
    return res.status(429).json({
      success: false,
      message: rateCheck.message,
    });
  }

  try {
    const { message, history } = req.body || {};

    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a message.',
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(503).json({
        success: false,
        message: 'AI assistant is currently being configured. Please call or WhatsApp +91 63838 05976 for instant help!',
      });
    }

    const products = await getLiveProductsSummary();
    const systemInstruction = buildSystemPrompt(products);

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-10)
          .filter(
            (item) =>
              item &&
              (item.role === 'user' || item.role === 'model') &&
              typeof item.text === 'string' &&
              item.text.trim()
          )
          .map((item) => ({
            role: item.role,
            parts: [{ text: item.text.trim() }],
          }))
      : [];

    const contents = [
      ...safeHistory,
      {
        role: 'user',
        parts: [{ text: message.trim().slice(0, 1000) }],
      },
    ];

    const ai = new GoogleGenAI({ apiKey });
    const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'];

    let replyText = '';
    let lastError = null;

    for (const modelName of MODELS) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents,
          config: {
            systemInstruction,
            temperature: 0.4,
            maxOutputTokens: 600,
          },
        });

        const text = response?.text?.trim();
        if (text) {
          replyText = text;
          console.log(`[Vercel Chat API] Responded successfully using model: ${modelName}`);
          break;
        }
      } catch (err) {
        lastError = err;
        const status = err?.status || err?.code || err?.response?.status;
        const msg = String(err?.message || '');
        const isRetryableModelError =
          status === 429 ||
          status === 503 ||
          status === 404 ||
          msg.includes('429') ||
          msg.includes('503') ||
          msg.includes('404') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('NOT_FOUND');

        console.warn(`[Vercel Chat API] Model ${modelName} failed (status: ${status || 'unknown'}): ${msg}`);

        if (!isRetryableModelError) {
          throw err;
        }
      }
    }

    if (!replyText) {
      console.error('[Vercel Chat API] All fallback models failed:', lastError?.message || lastError);
      return res.status(503).json({
        success: false,
        message: 'Our AI assistant is experiencing high demand right now. Please try again in a moment or WhatsApp +91 63838 05976.',
      });
    }

    return res.status(200).json({
      success: true,
      reply: replyText,
    });
  } catch (error) {
    console.error('[Vercel Chat API Error]:', error?.message || error);
    return res.status(500).json({
      success: false,
      message: 'Something went wrong while contacting our assistant. Please try again or call +91 63838 05976.',
    });
  }
}

