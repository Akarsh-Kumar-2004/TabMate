import { env } from '../../config/env.js';
import * as claude from './claudeProvider.js';
import * as gemini from './geminiProvider.js';
import { parseCommand } from './ruleParser.js';
import { intentSchema } from './intentSchema.js';
import { AppError } from '../../utils/errors.js';

const hasAnthropic = () => Boolean(env.anthropicApiKey || process.env.ANTHROPIC_AUTH_TOKEN || process.env.AI_ENABLED === 'true');

/** 'gemini', 'anthropic' or null (demo mode). AI_PROVIDER wins; otherwise whichever key is set. */
export function providerName() {
  if (env.isTest) return null;
  if (env.aiProvider === 'gemini') return env.geminiApiKey ? 'gemini' : null;
  if (env.aiProvider === 'anthropic') return hasAnthropic() ? 'anthropic' : null;
  if (env.geminiApiKey) return 'gemini';
  return hasAnthropic() ? 'anthropic' : null;
}

export const aiEnabled = () => providerName() !== null;
const provider = () => (providerName() === 'gemini' ? gemini : claude);

/** Text -> validated intent. `engine` tells the user which interpreter actually answered. */
export async function interpretText(text, context) {
  let notice;
  if (aiEnabled()) {
    try {
      return { intent: intentSchema.parse(await provider().interpretCommand(text, context)), engine: 'ai' };
    } catch (err) {
      console.error('AI interpretation failed:', err.message);
      notice = 'The AI service is unavailable, so I used the basic command parser.';
    }
  }
  return { intent: intentSchema.parse(parseCommand(text, context)), engine: 'basic', notice };
}

const DEMO_RECEIPT = {
  isReceipt: true,
  merchant: 'Demo Diner (sample data)',
  date: '',
  items: [
    { name: 'Pizza', quantity: 1, unitPrice: 500, lineTotal: 500, uncertain: false },
    { name: 'Coke', quantity: 2, unitPrice: 50, lineTotal: 100, uncertain: false },
    { name: 'Pasta', quantity: 1, unitPrice: 400, lineTotal: 400, uncertain: false },
    { name: 'Nachos', quantity: 1, unitPrice: 300, lineTotal: 300, uncertain: true },
    { name: 'Garlic Bread', quantity: 2, unitPrice: 200, lineTotal: 400, uncertain: false },
  ],
  subtotal: 1700,
  tax: 85,
  serviceCharge: 0,
  tip: 0,
  discount: 0,
  total: 1785,
};

const toPaise = (rupees) => Math.max(0, Math.round((Number(rupees) || 0) * 100));

/** Converts a provider's rupee figures to paise and flags anything the user should check. */
export function normaliseReceipt(raw) {
  const items = (Array.isArray(raw.items) ? raw.items : [])
    .map((i) => {
      const quantity = i.quantity > 0 ? i.quantity : 1;
      const totalPrice = toPaise(i.lineTotal || i.unitPrice * quantity);
      return {
        name: String(i.name || 'Unnamed item').slice(0, 100),
        quantity,
        unitPrice: toPaise(i.unitPrice) || Math.round(totalPrice / quantity),
        totalPrice,
        uncertain: Boolean(i.uncertain) || !totalPrice,
      };
    })
    .slice(0, 200);
  const receipt = {
    merchant: String(raw.merchant || '').slice(0, 100),
    date: /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : '',
    items,
    subtotal: toPaise(raw.subtotal),
    taxAmount: toPaise(raw.tax),
    serviceCharge: toPaise(raw.serviceCharge),
    tipAmount: toPaise(raw.tip),
    discountAmount: toPaise(raw.discount),
    total: toPaise(raw.total),
  };
  const warnings = [];
  const itemsTotal = items.reduce((a, i) => a + i.totalPrice, 0);
  const computed = itemsTotal + receipt.taxAmount + receipt.serviceCharge + receipt.tipAmount - receipt.discountAmount;
  if (!items.length) warnings.push('No items could be read. Add them by hand.');
  if (items.some((i) => i.uncertain)) warnings.push('Some items were hard to read. Check the highlighted rows.');
  if (receipt.subtotal && receipt.subtotal !== itemsTotal) warnings.push('The items do not add up to the printed subtotal. An item may be missing or misread.');
  if (receipt.total && receipt.total !== computed) warnings.push('The calculated total does not match the total printed on the bill.');
  return { ...receipt, warnings };
}

/** Never passes demo data off as a real reading: mode is 'demo' and a warning says so. */
export async function readReceipt(buffer, mimeType, { demo = false } = {}) {
  if (demo || !aiEnabled()) {
    const receipt = normaliseReceipt(DEMO_RECEIPT);
    receipt.warnings.unshift(
      'DEMO MODE: your image was not read. These are sample items. Edit them to match your bill, or set GEMINI_API_KEY (free) or ANTHROPIC_API_KEY on the server to enable scanning.'
    );
    return { mode: 'demo', receipt };
  }
  let raw;
  try {
    raw = await provider().extractReceipt(buffer, mimeType);
  } catch (err) {
    console.error('Receipt extraction failed:', err.message);
    throw new AppError(502, 'The receipt could not be read because the AI service failed. Try again, or enter the items by hand.');
  }
  if (!raw.isReceipt) throw new AppError(422, 'That image does not look like a bill. Try a clearer photo.');
  return { mode: 'ai', receipt: normaliseReceipt(raw) };
}
