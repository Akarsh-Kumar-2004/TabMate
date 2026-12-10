import { Expense } from '../models/Expense.js';
import { Receipt } from '../models/Receipt.js';
import { calculateSplit } from './splitEngine.js';
import { requireMembership } from './groupService.js';
import { logActivity } from './activityService.js';
import { badRequest, notFound } from '../utils/errors.js';

/** Every person named in an expense must belong to the group (or already be part of this expense). */
function assertMembers(group, data, existing) {
  const allowed = new Set(group.members.map(String));
  if (existing) {
    allowed.add(String(existing.paidBy));
    existing.participants.forEach((p) => allowed.add(String(p.userId)));
  }
  const named = [
    data.paidBy,
    ...(data.splitType === 'ITEMIZED' ? [] : (data.participants || []).map((p) => p.userId)),
    ...(data.splitType === 'ITEMIZED' ? (data.items || []).flatMap((i) => i.assignedMembers) : []),
  ].filter(Boolean);
  if (named.some((id) => !allowed.has(String(id)))) throw badRequest('Everyone on an expense must be a member of the group.');
}

export function previewSplit(group, data) {
  assertMembers(group, data);
  return calculateSplit(data);
}

function toDocument(data, split) {
  const itemized = data.splitType === 'ITEMIZED';
  return {
    title: data.title,
    description: data.description,
    category: data.category,
    date: data.date || new Date(),
    paidBy: data.paidBy,
    splitType: data.splitType,
    totalAmount: split.total,
    participants: split.shares,
    items: itemized ? split.items : [],
    taxAmount: itemized ? data.taxAmount : 0,
    serviceCharge: itemized ? data.serviceCharge : 0,
    tipAmount: itemized ? data.tipAmount : 0,
    discountAmount: itemized ? data.discountAmount : 0,
  };
}

export async function createExpense(userId, groupId, data) {
  const group = await requireMembership(groupId, userId);
  if (data.clientRequestId) {
    const duplicate = await Expense.findOne({ createdBy: userId, clientRequestId: data.clientRequestId });
    if (duplicate) return { expense: duplicate, duplicate: true };
  }
  assertMembers(group, data);
  const split = calculateSplit(data);

  let receipt;
  if (data.receiptId) {
    receipt = await Receipt.findOne({ _id: data.receiptId, uploadedBy: userId, groupId: group._id, expenseId: null });
    if (!receipt) throw badRequest('That receipt cannot be attached. Scan it again.');
  }

  let expense;
  try {
    expense = await Expense.create({
      ...toDocument(data, split),
      groupId: group._id,
      createdBy: userId,
      clientRequestId: data.clientRequestId,
      receipt: receipt ? { receiptId: receipt._id, merchant: receipt.extracted?.merchant } : undefined,
    });
  } catch (err) {
    if (err.code === 11000) {
      return { expense: await Expense.findOne({ createdBy: userId, clientRequestId: data.clientRequestId }), duplicate: true };
    }
    throw err;
  }
  if (receipt) {
    receipt.expenseId = expense._id;
    await receipt.save();
  }
  await group.updateOne({ updatedAt: new Date() });
  await logActivity(group._id, userId, 'EXPENSE_CREATED', 'EXPENSE', expense._id, { title: expense.title, amount: expense.totalAmount });
  if (receipt && receipt.mode !== 'attachment') {
    await logActivity(group._id, userId, 'RECEIPT_SCANNED', 'RECEIPT', expense._id, { title: expense.title, demo: receipt.mode === 'demo' });
  }
  return { expense, duplicate: false };
}

/** Loads an expense only if the user belongs to its group. */
export async function getExpenseFor(userId, expenseId) {
  const expense = /^[a-f\d]{24}$/i.test(expenseId) ? await Expense.findById(expenseId) : null;
  if (!expense) throw notFound('Expense not found.');
  const group = await requireMembership(expense.groupId, userId).catch(() => {
    throw notFound('Expense not found.');
  });
  return { expense, group };
}

/** The expense as an editable input object, used to apply partial changes. */
export function toInput(expense) {
  const e = expense.toObject();
  return {
    title: e.title,
    description: e.description,
    category: e.category,
    date: e.date,
    paidBy: String(e.paidBy),
    splitType: e.splitType,
    totalAmount: e.totalAmount,
    participants: e.participants.map((p) => ({ userId: String(p.userId), amount: p.amount, percentage: p.percentage })),
    items: e.items.map((i) => ({
      id: String(i._id),
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      totalPrice: i.totalPrice,
      assignedMembers: i.assignedMembers.map(String),
    })),
    taxAmount: e.taxAmount,
    serviceCharge: e.serviceCharge,
    tipAmount: e.tipAmount,
    discountAmount: e.discountAmount,
  };
}

/** `data` is a complete, validated expense input. The split is always recalculated. */
export async function updateExpense(userId, expenseId, data) {
  const { expense, group } = await getExpenseFor(userId, expenseId);
  assertMembers(group, data, expense);
  const split = calculateSplit(data);
  const assignments = (items) => JSON.stringify(items.map((i) => [i.name, [...i.assignedMembers].map(String).sort()]));
  const before = assignments(expense.items);
  const previousAmount = expense.totalAmount;
  expense.set(toDocument({ ...data, date: data.date || expense.date }, split));
  await expense.save();
  await logActivity(group._id, userId, 'EXPENSE_UPDATED', 'EXPENSE', expense._id, {
    title: expense.title,
    amount: expense.totalAmount,
    previousAmount,
  });
  if (data.splitType === 'ITEMIZED' && before !== assignments(expense.items)) {
    await logActivity(group._id, userId, 'ITEMS_REASSIGNED', 'EXPENSE', expense._id, { title: expense.title });
  }
  return expense;
}

export async function deleteExpense(userId, expenseId) {
  const { expense, group } = await getExpenseFor(userId, expenseId);
  await expense.deleteOne();
  await Receipt.updateMany({ expenseId: expense._id }, { $unset: { expenseId: 1 } });
  await logActivity(group._id, userId, 'EXPENSE_DELETED', 'EXPENSE', expense._id, { title: expense.title, amount: expense.totalAmount });
  return expense;
}
