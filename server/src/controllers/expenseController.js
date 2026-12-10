import mongoose from 'mongoose';
import { Expense } from '../models/Expense.js';
import * as expenses from '../services/expenseService.js';
import { requireMembership } from '../services/groupService.js';
import { calculateSplit } from '../services/splitEngine.js';
import { expenseSchema, itemSchema, parse, splitSchema } from '../validators/schemas.js';
import { badRequest, notFound } from '../utils/errors.js';
import { ok } from '../utils/respond.js';

const populate = (doc) =>
  doc.populate([
    { path: 'paidBy createdBy', select: 'name avatar' },
    { path: 'participants.userId', select: 'name avatar' },
    { path: 'items.assignedMembers', select: 'name avatar' },
    { path: 'groupId', select: 'name emoji' },
  ]);

export async function list(req, res) {
  const group = await requireMembership(req.params.id, req.userId);
  const items = await Expense.find({ groupId: group._id }).sort({ date: -1, createdAt: -1 }).populate('paidBy', 'name avatar');
  const mine = items.reduce((a, e) => a + (e.participants.find((p) => String(p.userId) === req.userId)?.amount || 0), 0);
  ok(res, { expenses: items, myExpenses: mine, totalExpenses: items.reduce((a, e) => a + e.totalAmount, 0) });
}

export async function create(req, res) {
  const { expense, duplicate } = await expenses.createExpense(req.userId, req.params.id, parse(expenseSchema, req.body));
  ok(res, { expense: await populate(expense), duplicate }, duplicate ? 200 : 201);
}

/** Calculates a split without saving anything, so the user can review it first. */
export async function preview(req, res) {
  const group = await requireMembership(req.params.id, req.userId);
  ok(res, expenses.previewSplit(group, parse(splitSchema, req.body)));
}

export async function show(req, res) {
  const { expense, group } = await expenses.getExpenseFor(req.userId, req.params.id);
  const input = expenses.toInput(expense);
  const breakdown = expense.splitType === 'ITEMIZED' ? calculateSplit(input).breakdown : undefined;
  ok(res, { expense: await populate(expense), input, breakdown, memberIds: group.members.map(String) });
}

async function applyChanges(req, changes) {
  const { expense } = await expenses.getExpenseFor(req.userId, req.params.id);
  const merged = { ...expenses.toInput(expense), ...changes };
  const updated = await expenses.updateExpense(req.userId, req.params.id, parse(expenseSchema, merged));
  return populate(updated);
}

export async function update(req, res) {
  ok(res, { expense: await applyChanges(req, req.body) });
}

export async function remove(req, res) {
  await expenses.deleteExpense(req.userId, req.params.id);
  ok(res, { deleted: req.params.id });
}

async function itemizedInput(req) {
  const { expense } = await expenses.getExpenseFor(req.userId, req.params.id);
  if (expense.splitType !== 'ITEMIZED') throw badRequest('This expense is not split by item.');
  return expenses.toInput(expense);
}

export async function addItem(req, res) {
  const input = await itemizedInput(req);
  const item = parse(itemSchema, req.body);
  ok(res, { expense: await applyChanges(req, { items: [...input.items, item] }) }, 201);
}

function findItem(input, itemId) {
  const index = mongoose.isValidObjectId(itemId) ? input.items.findIndex((i) => i.id === itemId) : -1;
  if (index < 0) throw notFound('Item not found.');
  return index;
}

export async function updateItem(req, res) {
  const input = await itemizedInput(req);
  const index = findItem(input, req.params.itemId);
  const next = { ...input.items[index], ...req.body };
  // A new quantity or unit price replaces the old line total.
  if (req.body.totalPrice === undefined && (req.body.unitPrice !== undefined || req.body.quantity !== undefined)) delete next.totalPrice;
  input.items[index] = next;
  ok(res, { expense: await applyChanges(req, { items: input.items }) });
}

export async function removeItem(req, res) {
  const input = await itemizedInput(req);
  input.items.splice(findItem(input, req.params.itemId), 1);
  ok(res, { expense: await applyChanges(req, { items: input.items }) });
}

/** Recalculates a saved expense with optional overrides, without saving. */
export async function calculate(req, res) {
  const { expense, group } = await expenses.getExpenseFor(req.userId, req.params.id);
  ok(res, expenses.previewSplit(group, parse(splitSchema, { ...expenses.toInput(expense), ...req.body })));
}
