import { Group } from '../models/Group.js';
import { Settlement } from '../models/Settlement.js';
import * as settlements from '../services/settlementService.js';
import { requireMembership } from '../services/groupService.js';
import { parse, settlementSchema, settlementUpdateSchema } from '../validators/schemas.js';
import { ok } from '../utils/respond.js';

const find = (filter) =>
  Settlement.find(filter).sort({ createdAt: -1 }).limit(100).populate('paidBy paidTo', 'name avatar').populate('groupId', 'name emoji');

export async function list(req, res) {
  const group = await requireMembership(req.params.id, req.userId);
  ok(res, { settlements: await find({ groupId: group._id }) });
}

export async function mine(req, res) {
  const ids = (await Group.find({ members: req.userId }).select('_id')).map((g) => g._id);
  ok(res, { settlements: await find({ groupId: { $in: ids } }) });
}

export async function create(req, res) {
  const settlement = await settlements.createSettlement(req.userId, req.params.id, parse(settlementSchema, req.body));
  ok(res, { settlement }, 201);
}

export async function update(req, res) {
  const { status } = parse(settlementUpdateSchema, req.body);
  ok(res, { settlement: await settlements.updateSettlement(req.userId, req.params.id, status) });
}
