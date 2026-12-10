import { Settlement } from '../models/Settlement.js';
import { User } from '../models/User.js';
import { requireMembership } from './groupService.js';
import { logActivity } from './activityService.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';

async function record(group, actorId, settlement) {
  const [from, to] = await Promise.all([User.findById(settlement.paidBy), User.findById(settlement.paidTo)]);
  await logActivity(group._id, actorId, 'SETTLEMENT_RECORDED', 'SETTLEMENT', settlement._id, {
    from: from.name,
    to: to.name,
    amount: settlement.amount,
  });
}

export async function createSettlement(userId, groupId, data) {
  const group = await requireMembership(groupId, userId);
  if (data.paidBy === data.paidTo) throw badRequest('The payer and receiver must be different people.');
  const members = new Set(group.members.map(String));
  if (!members.has(data.paidBy) || !members.has(data.paidTo)) throw badRequest('Both people must be members of the group.');
  // You can only record payments you are part of.
  if (userId !== data.paidBy && userId !== data.paidTo) throw forbidden('Only the payer or the receiver can record this payment.');
  if (data.clientRequestId) {
    const duplicate = await Settlement.findOne({ createdBy: userId, clientRequestId: data.clientRequestId });
    if (duplicate) return duplicate;
  }
  const settlement = await Settlement.create({
    ...data,
    groupId: group._id,
    createdBy: userId,
    settledAt: data.status === 'COMPLETED' ? new Date() : undefined,
  });
  if (settlement.status === 'COMPLETED') await record(group, userId, settlement);
  return settlement;
}

export async function updateSettlement(userId, id, status) {
  const settlement = /^[a-f\d]{24}$/i.test(id) ? await Settlement.findById(id) : null;
  if (!settlement) throw notFound('Payment not found.');
  const group = await requireMembership(settlement.groupId, userId);
  if (![String(settlement.paidBy), String(settlement.paidTo)].includes(userId)) {
    throw forbidden('Only the payer or the receiver can change this payment.');
  }
  if (settlement.status === 'CANCELLED') throw conflict('This payment was already cancelled.');
  if (settlement.status === status) return settlement;
  settlement.status = status;
  settlement.settledAt = status === 'COMPLETED' ? new Date() : undefined;
  await settlement.save();
  if (status === 'COMPLETED') await record(group, userId, settlement);
  else await logActivity(group._id, userId, 'SETTLEMENT_CANCELLED', 'SETTLEMENT', settlement._id, { amount: settlement.amount });
  return settlement;
}
