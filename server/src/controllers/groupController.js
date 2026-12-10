import { Group } from '../models/Group.js';
import { Activity } from '../models/Activity.js';
import * as groups from '../services/groupService.js';
import { personalBalances, dashboard } from '../services/dashboardService.js';
import { addMemberSchema, groupSchema, groupUpdateSchema, parse } from '../validators/schemas.js';
import { ok } from '../utils/respond.js';

async function detail(group) {
  await group.populate('members', 'name email avatar');
  return {
    id: String(group._id),
    name: group.name,
    description: group.description,
    emoji: group.emoji,
    image: group.image,
    createdBy: String(group.createdBy),
    createdAt: group.createdAt,
    members: group.members.map(groups.publicUser),
  };
}

export async function list(req, res) {
  const summary = await personalBalances(req.userId);
  ok(res, { groups: summary.groups.map((g) => ({ ...g.group, net: g.net, totalSpending: g.totalSpending })) });
}

export async function create(req, res) {
  const group = await groups.createGroup(req.userId, parse(groupSchema, req.body));
  ok(res, { group: await detail(group) }, 201);
}

export async function show(req, res) {
  ok(res, { group: await detail(await groups.requireMembership(req.params.id, req.userId)) });
}

export async function update(req, res) {
  const group = await groups.requireMembership(req.params.id, req.userId);
  group.set(parse(groupUpdateSchema, req.body));
  await group.save();
  ok(res, { group: await detail(group) });
}

export async function addMember(req, res) {
  const { userId } = parse(addMemberSchema, req.body);
  ok(res, { group: await detail(await groups.addMember(req.userId, req.params.id, userId)) }, 201);
}

export async function removeMember(req, res) {
  await groups.removeMember(req.userId, req.params.id, req.params.memberId);
  ok(res, { removed: req.params.memberId });
}

export async function balances(req, res) {
  const group = await groups.requireMembership(req.params.id, req.userId);
  ok(res, await groups.groupBalances(group));
}

export async function myBalances(req, res) {
  ok(res, await personalBalances(req.userId));
}

export async function myDashboard(req, res) {
  ok(res, await dashboard(req.userId));
}

export async function activity(req, res) {
  const group = await groups.requireMembership(req.params.id, req.userId);
  const items = await Activity.find({ groupId: group._id }).sort({ createdAt: -1 }).limit(100).populate('actorId', 'name avatar');
  ok(res, { activity: items });
}

/** Recent actions by other people, shown behind the notification bell. */
export async function notifications(req, res) {
  const ids = (await Group.find({ members: req.userId }).select('_id')).map((g) => g._id);
  const items = await Activity.find({ groupId: { $in: ids }, actorId: { $ne: req.userId } })
    .sort({ createdAt: -1 })
    .limit(15)
    .populate('actorId', 'name avatar')
    .populate('groupId', 'name emoji');
  ok(res, { activity: items });
}
