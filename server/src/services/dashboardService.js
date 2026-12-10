import { Group } from '../models/Group.js';
import { Expense } from '../models/Expense.js';
import { Settlement } from '../models/Settlement.js';
import { groupBalances } from './groupService.js';

/** Overall position for one user, built from per-group balances. */
export async function personalBalances(userId) {
  const groups = await Group.find({ members: userId }).sort({ updatedAt: -1 });
  const perGroup = await Promise.all(
    groups.map(async (group) => {
      const data = await groupBalances(group);
      const mine = data.balances.find((b) => b.userId === userId);
      return {
        group: { id: String(group._id), name: group.name, emoji: group.emoji, image: group.image, memberCount: group.members.length },
        net: mine?.net || 0,
        paid: mine?.paid || 0,
        share: mine?.share || 0,
        totalSpending: data.totalSpending,
        payments: data.suggestions.filter((s) => s.from === userId || s.to === userId),
      };
    })
  );
  const sum = (fn) => perGroup.reduce((a, g) => a + fn(g), 0);
  return {
    totalPaid: sum((g) => g.paid),
    totalShare: sum((g) => g.share),
    youOwe: sum((g) => Math.max(0, -g.net)),
    owedToYou: sum((g) => Math.max(0, g.net)),
    net: sum((g) => g.net),
    groups: perGroup,
  };
}

export async function dashboard(userId) {
  const summary = await personalBalances(userId);
  const groupIds = summary.groups.map((g) => g.group.id);
  const since = new Date();
  since.setDate(1);
  since.setHours(0, 0, 0, 0);
  since.setMonth(since.getMonth() - 5);

  const [recentExpenses, recentSettlements, history] = await Promise.all([
    Expense.find({ groupId: { $in: groupIds } }).sort({ date: -1, createdAt: -1 }).limit(6).populate('paidBy', 'name avatar').populate('groupId', 'name emoji'),
    Settlement.find({ groupId: { $in: groupIds }, status: 'COMPLETED' }).sort({ settledAt: -1 }).limit(5).populate('paidBy paidTo', 'name avatar').populate('groupId', 'name'),
    Expense.find({ groupId: { $in: groupIds }, 'participants.userId': userId, date: { $gte: since } }).select('date category participants').lean(),
  ]);

  // Charts show the user's own share, which is what they actually spent.
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(since);
    d.setMonth(since.getMonth() + i);
    return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleString('en-IN', { month: 'short' }), amount: 0 };
  });
  const categories = new Map();
  for (const e of history) {
    const mine = e.participants.find((p) => String(p.userId) === userId)?.amount || 0;
    const month = months.find((m) => m.key === `${e.date.getFullYear()}-${e.date.getMonth()}`);
    if (month) month.amount += mine;
    categories.set(e.category, (categories.get(e.category) || 0) + mine);
  }

  return {
    ...summary,
    recentExpenses,
    recentSettlements,
    monthly: months.map(({ label, amount }) => ({ label, amount })),
    categories: [...categories].map(([category, amount]) => ({ category, amount })).filter((c) => c.amount).sort((a, b) => b.amount - a.amount),
  };
}
