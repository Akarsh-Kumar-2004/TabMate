import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { Receipt } from '../models/Receipt.js';
import { saveImage } from '../middleware/upload.js';
import { readReceipt } from '../services/ai/index.js';
import { requireMembership } from '../services/groupService.js';
import * as expenses from '../services/expenseService.js';
import { expenseSchema, objectId, parse } from '../validators/schemas.js';
import { badRequest, notFound } from '../utils/errors.js';
import { ok } from '../utils/respond.js';

const view = (r) => ({ id: String(r._id), mode: r.mode, expenseId: r.expenseId ? String(r.expenseId) : null, merchant: r.extracted?.merchant, createdAt: r.createdAt });

/** Reads a bill and returns editable data. No expense is created here. */
export async function scan(req, res) {
  const groupId = parse(objectId, req.body.groupId);
  await requireMembership(groupId, req.userId);
  const saved = await saveImage(req.file);
  let result;
  try {
    result = await readReceipt(req.file.buffer, saved.mimeType, { demo: req.body.demo === 'true' });
  } catch (err) {
    await fs.rm(path.join(env.uploadDir, saved.fileName), { force: true });
    throw err;
  }
  const receipt = await Receipt.create({ ...saved, uploadedBy: req.userId, groupId, mode: result.mode, extracted: result.receipt });
  ok(res, { receiptId: String(receipt._id), mode: result.mode, receipt: result.receipt }, 201);
}

/** Attaches a photo to a manually entered expense without reading it. */
export async function attach(req, res) {
  const groupId = parse(objectId, req.body.groupId);
  await requireMembership(groupId, req.userId);
  const saved = await saveImage(req.file);
  const receipt = await Receipt.create({ ...saved, uploadedBy: req.userId, groupId, mode: 'attachment' });
  ok(res, { receiptId: String(receipt._id) }, 201);
}

/** Saves the expense only after the user has reviewed it. */
export async function confirm(req, res) {
  const groupId = parse(objectId, req.body.groupId);
  if (req.body.reviewed !== true) throw badRequest('Review the bill before saving it.');
  const data = parse(expenseSchema, req.body.expense);
  if (!data.receiptId) throw badRequest('The scanned receipt is missing. Scan it again.');
  const { expense, duplicate } = await expenses.createExpense(req.userId, groupId, data);
  ok(res, { expense, duplicate }, duplicate ? 200 : 201);
}

export async function image(req, res) {
  const receipt = /^[a-f\d]{24}$/i.test(req.params.id) ? await Receipt.findById(req.params.id) : null;
  if (!receipt) throw notFound('Receipt not found.');
  await requireMembership(receipt.groupId, req.userId).catch(() => {
    throw notFound('Receipt not found.');
  });
  const file = path.join(env.uploadDir, path.basename(receipt.fileName));
  const data = await fs.readFile(file).catch(() => {
    throw notFound('The receipt image is no longer available.');
  });
  res.set('Cache-Control', 'private, max-age=3600').type(receipt.mimeType).send(data);
}

/** Photos tab: receipts attached to saved expenses. */
export async function listForGroup(req, res) {
  const group = await requireMembership(req.params.id, req.userId);
  const receipts = await Receipt.find({ groupId: group._id, expenseId: { $ne: null } }).sort({ createdAt: -1 }).limit(100);
  ok(res, { receipts: receipts.map(view) });
}
