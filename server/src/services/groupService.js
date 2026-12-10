import { Group } from '../models/Group.js';
import { User } from '../models/User.js';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import { computeBalances } from './balanceEngine.js';
import { simplifyDebts } from './settlementEngine.js';
import { logActivity } from './activityService.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { formatINR } from '../utils/money.js';

export const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, avatar: u.avatar });

/** The single authorization gate for anything that belongs to a group. */
export async function requireMembership(groupId, userId) {
  if (!/^[a-f\d]{24}$/i.test(String(groupId))) throw notFound('Group not found.');
  const group = await Group.findById(groupId);
  // Non-members get the same answer as a missing group, so ids cannot be probed.
  if (!group || !group.members.some((m) => String(m) === userId)) throw notFound('Group not found.');
  return group;
}

/** Balances for one group, including former members who still appear in its history. */
export async function groupBalances(group) {
  const [expenses, settlements] = await Promise.all([
    Expense.find({ groupId: group._id }).select('paidBy totalAmount participants date').lean(),
    Settlement.find({ groupId: group._id }).lean(),
  ]);
  const memberIds = group.members.map((m) => String(m._id || m));
  const rows = computeBalances(memberIds, expenses, settlements);
  const users = await User.find({ _id: { $in: rows.map((r) => r.userId) } });
  const byId = new Map(users.map((u) => [String(u._id), publicUser(u)]));
  const balances = rows
    .map((r) => ({ ...r, user: byId.get(r.userId), isMember: memberIds.includes(r.userId) }))
    .sort((a, b) => a.user.name.localeCompare(b.user.name));
  const suggestions = simplifyDebts(rows).map((s) => ({ ...s, fromUser: byId.get(s.from), toUser: byId.get(s.to) }));
  const totalSpending = expenses.reduce((a, e) => a + e.totalAmount, 0);
  return { balances, suggestions, totalSpending, expenseCount: expenses.length };
}

export async function createGroup(userId, data) {
  const ids = [...new Set([userId, ...(data.memberIds || [])])];
  if ((await User.countDocuments({ _id: { $in: ids } })) !== ids.length) throw badRequest('One of those users does not exist.');
  const group = await Group.create({ ...data, createdBy: userId, members: ids });
  await logActivity(group._id, userId, 'GROUP_CREATED', 'GROUP', group._id, { name: group.name });
  for (const id of ids.filter((i) => i !== userId)) {
    const member = await User.findById(id);
    await logActivity(group._id, userId, 'MEMBER_ADDED', 'MEMBER', member._id, { name: member.name });
  }
  return group;
}

export async function addMember(actorId, groupId, memberId) {
  const group = await requireMembership(groupId, actorId);
  const member = await User.findById(memberId);
  if (!member) throw notFound('That user does not exist.');
  if (group.members.some((m) => String(m) === memberId)) throw conflict(`${member.name} is already in this group.`);
  group.members.push(member._id);
  await group.save();
  await logActivity(group._id, actorId, 'MEMBER_ADDED', 'MEMBER', member._id, { name: member.name });
  return group;
}

/** Owners can remove anyone; everyone can remove themselves. Nobody leaves with money outstanding. */
export async function removeMember(actorId, groupId, memberId) {
  const group = await requireMembership(groupId, actorId);
  const leaving = actorId === memberId;
  if (!leaving && String(group.createdBy) !== actorId) throw forbidden('Only the group owner can remove other members.');
  if (!group.members.some((m) => String(m) === memberId)) throw notFound('That person is not in this group.');
  const { balances } = await groupBalances(group);
  const net = balances.find((b) => b.userId === memberId)?.net || 0;
  const member = await User.findById(memberId);
  if (net !== 0) {
    throw conflict(`${leaving ? 'You have' : `${member.name} has`} an unsettled balance of ${formatINR(net)}. Settle up first.`);
  }
  group.members = group.members.filter((m) => String(m) !== memberId);
  if (String(group.createdBy) === memberId && group.members.length) group.createdBy = group.members[0];
  await group.save();
  await logActivity(group._id, actorId, leaving ? 'MEMBER_LEFT' : 'MEMBER_REMOVED', 'MEMBER', member._id, { name: member.name });
  return group;
}
