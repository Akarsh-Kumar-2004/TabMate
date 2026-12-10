// Deterministic split calculations. Pure functions, integer paise only.
import { badRequest } from '../utils/errors.js';
import { formatINR } from '../utils/money.js';

export const MAX_PAISE = 1_000_000_000_00; // ₹100 crore

function assertAmount(value, label, { allowZero = false } = {}) {
  if (!Number.isInteger(value) || value < (allowZero ? 0 : 1) || value > MAX_PAISE) {
    throw badRequest(`${label} must be ${allowZero ? 'zero or more' : 'greater than zero'}.`);
  }
}

function assertUnique(ids, label) {
  if (!ids.length) throw badRequest(`Select at least one ${label}.`);
  if (new Set(ids).size !== ids.length) throw badRequest(`Each ${label} can only appear once.`);
}

/**
 * Split `total` in proportion to integer `weights` (largest remainder method).
 * Leftover paise go to the largest fractional parts; ties go to the earlier entry.
 * The result always sums to exactly `total`. BigInt keeps total * weight exact.
 */
export function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) throw badRequest('Cannot split across zero weight.');
  const parts = weights.map((w, index) => {
    const product = BigInt(total) * BigInt(w);
    return { index, share: Number(product / BigInt(sum)), remainder: Number(product % BigInt(sum)) };
  });
  let left = total - parts.reduce((a, p) => a + p.share, 0);
  for (const part of [...parts].sort((a, b) => b.remainder - a.remainder || a.index - b.index)) {
    if (left <= 0) break;
    part.share += 1;
    left -= 1;
  }
  return parts.map((p) => p.share);
}

export function splitEqual(total, participantIds) {
  assertAmount(total, 'Amount');
  assertUnique(participantIds, 'participant');
  // Sorting makes the remainder paise land on the same people whatever order they were ticked in.
  const ids = [...participantIds].sort();
  const shares = allocate(total, ids.map(() => 1));
  return ids.map((userId, i) => ({ userId, amount: shares[i] }));
}

export function splitCustom(total, entries) {
  assertAmount(total, 'Amount');
  assertUnique(entries.map((e) => e.userId), 'participant');
  entries.forEach((e) => assertAmount(e.amount, 'Each share', { allowZero: true }));
  const sum = entries.reduce((a, e) => a + e.amount, 0);
  if (sum !== total) {
    const diff = total - sum;
    throw badRequest(
      `Shares add up to ${formatINR(sum)}, but the total is ${formatINR(total)}. ` +
        `${formatINR(Math.abs(diff))} ${diff > 0 ? 'is still unassigned' : 'too much has been assigned'}.`
    );
  }
  return entries.map(({ userId, amount }) => ({ userId, amount }));
}

/** Percentages may have up to two decimals; they are compared as integer basis points. */
export function splitPercentage(total, entries) {
  assertAmount(total, 'Amount');
  assertUnique(entries.map((e) => e.userId), 'participant');
  const points = entries.map((e) => {
    const bp = Math.round(Number(e.percentage) * 100);
    if (!Number.isFinite(bp) || bp < 0 || bp > 10000) throw badRequest('Each percentage must be between 0 and 100.');
    return bp;
  });
  const sum = points.reduce((a, b) => a + b, 0);
  if (sum !== 10000) throw badRequest(`Percentages add up to ${sum / 100}%. They must add up to 100%.`);
  const shares = allocate(total, points);
  return entries.map((e, i) => ({ userId: e.userId, amount: shares[i], percentage: points[i] / 100 }));
}

/**
 * Item-wise split.
 * 1. Each item is divided equally between the people assigned to it.
 * 2. Tax, service charge and tip are added, and discount subtracted, in proportion
 *    to each person's item subtotal.
 * total = items + tax + serviceCharge + tip - discount
 */
export function splitItemized({ items, taxAmount = 0, serviceCharge = 0, tipAmount = 0, discountAmount = 0 }) {
  if (!items?.length) throw badRequest('Add at least one item.');
  for (const [label, value] of [['Tax', taxAmount], ['Service charge', serviceCharge], ['Tip', tipAmount], ['Discount', discountAmount]]) {
    assertAmount(value, label, { allowZero: true });
  }

  const unassigned = items.filter((i) => !i.assignedMembers?.length).map((i) => i.name);
  if (unassigned.length) throw badRequest(`Assign someone to: ${unassigned.join(', ')}.`, { unassigned });

  const subtotals = new Map();
  const computedItems = items.map((item) => {
    const quantity = item.quantity ?? 1;
    if (!(quantity > 0)) throw badRequest(`Quantity for "${item.name}" must be greater than zero.`);
    const totalPrice = item.totalPrice ?? Math.round(quantity * item.unitPrice);
    assertAmount(totalPrice, `Price of "${item.name}"`);
    const unitPrice = item.unitPrice ?? Math.round(totalPrice / quantity);
    const individualShares = splitEqual(totalPrice, item.assignedMembers);
    individualShares.forEach((s) => subtotals.set(s.userId, (subtotals.get(s.userId) || 0) + s.amount));
    return { ...(item.id && { _id: item.id }), name: item.name, quantity, unitPrice, totalPrice, assignedMembers: item.assignedMembers, individualShares };
  });

  const itemsTotal = computedItems.reduce((a, i) => a + i.totalPrice, 0);
  const total = itemsTotal + taxAmount + serviceCharge + tipAmount - discountAmount;
  assertAmount(total, 'Bill total after discount');

  const ids = [...subtotals.keys()].sort();
  const weights = ids.map((id) => subtotals.get(id));
  const finals = allocate(total, weights);
  const parts = (value) => allocate(value, weights);
  const tax = parts(taxAmount);
  const service = parts(serviceCharge);
  const tip = parts(tipAmount);
  const discount = parts(discountAmount);

  const breakdown = ids.map((userId, i) => ({
    userId,
    itemsSubtotal: weights[i],
    tax: tax[i],
    serviceCharge: service[i],
    tip: tip[i],
    discount: discount[i],
    // Each column is rounded separately; this keeps the row adding up to the final share.
    rounding: finals[i] - (weights[i] + tax[i] + service[i] + tip[i] - discount[i]),
    amount: finals[i],
  }));

  return { total, itemsTotal, items: computedItems, breakdown, shares: breakdown.map(({ userId, amount }) => ({ userId, amount })) };
}

/** Single entry point used by every route that creates, edits or previews an expense. */
export function calculateSplit(input) {
  const { splitType } = input;
  let result;
  if (splitType === 'ITEMIZED') {
    result = splitItemized(input);
  } else {
    const total = input.totalAmount;
    const participants = input.participants || [];
    if (splitType === 'EQUAL') result = { total, shares: splitEqual(total, participants.map((p) => p.userId)) };
    else if (splitType === 'CUSTOM') result = { total, shares: splitCustom(total, participants) };
    else if (splitType === 'PERCENTAGE') result = { total, shares: splitPercentage(total, participants) };
    else throw badRequest('Unknown split method.');
  }
  const sum = result.shares.reduce((a, s) => a + s.amount, 0);
  if (sum !== result.total) throw new Error(`Split invariant broken: ${sum} != ${result.total}`);
  return result;
}
