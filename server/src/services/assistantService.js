// Turns an interpreted command into an answer, a question, or a proposal the user must confirm.
// Nothing here writes to the database except execute(), which re-validates everything and goes
// through the same services (and permission checks) as the ordinary API routes.
import crypto from 'node:crypto';
import { z } from 'zod';
import { Group } from '../models/Group.js';
import { User } from '../models/User.js';
import { Expense } from '../models/Expense.js';
import { interpretText } from './ai/index.js';
import { intentSchema } from './ai/intentSchema.js';
import { guessCategory, readAmount, readPeople } from './ai/ruleParser.js';
import { calculateSplit } from './splitEngine.js';
import * as groupService from './groupService.js';
import * as expenseService from './expenseService.js';
import { createSettlement } from './settlementService.js';
import { personalBalances } from './dashboardService.js';
import { expenseSchema, groupSchema, objectId, parse, settlementSchema } from '../validators/schemas.js';
import { badRequest } from '../utils/errors.js';
import { formatINR } from '../utils/money.js';

const lower = (s) => String(s).trim().toLowerCase();
const answer = (message, extra) => ({ type: 'answer', message, ...extra });
const failure = (message) => ({ type: 'error', message });

/** Thrown while resolving names when only the user can settle the question. */
class Ask {
  constructor(message, field, options = []) {
    this.response = { type: 'clarify', message, options };
    this.field = field;
  }
}
class Stop {
  constructor(message) {
    this.response = failure(message);
  }
}

// ---------------------------------------------------------------- name resolution

/** Exact id, then exact name, then first name / prefix / substring. */
function matchByName(list, query, getName) {
  const q = lower(query);
  const tiers = [
    (x) => x.id === query,
    (x) => lower(getName(x)) === q,
    (x) => lower(getName(x)).split(' ')[0] === q,
    (x) => lower(getName(x)).startsWith(q),
    (x) => q.length > 2 && lower(getName(x)).includes(q),
  ];
  for (const test of tiers) {
    const found = list.filter(test);
    if (found.length) return found;
  }
  return [];
}

function pickGroup(ctx, name, { optional = false } = {}) {
  if (name) {
    const found = matchByName(ctx.groups, name, (g) => g.name);
    if (found.length === 1) return found[0];
    if (found.length > 1) throw new Ask(`Which group do you mean by "${name}"?`, 'group', found.map((g) => ({ label: g.name, value: g.id })));
    throw new Stop(`I couldn't find a group called "${name}". ${ctx.groups.length ? `Your groups: ${ctx.groups.map((g) => g.name).join(', ')}.` : 'You have no groups yet.'}`);
  }
  if (ctx.currentGroup) return ctx.currentGroup;
  if (optional) return null;
  if (!ctx.groups.length) throw new Stop('You have no groups yet. Say "Create a group called Goa Trip" to start one.');
  if (ctx.groups.length === 1) return ctx.groups[0];
  throw new Ask('Which group is this for?', 'group', ctx.groups.map((g) => ({ label: g.name, value: g.id })));
}

function pickMember(ctx, group, name) {
  if (name === 'me') return group.members.find((m) => m.id === ctx.userId);
  const found = matchByName(group.members, name, (m) => m.name);
  if (found.length === 1) return found[0];
  if (found.length > 1) {
    throw new Ask(`Which "${name}" do you mean?`, `person:${name}`, found.map((m) => ({ label: `${m.name} (${m.email})`, value: m.id })));
  }
  throw new Stop(`There is no "${name}" in ${group.name}. Members: ${group.members.map((m) => m.name).join(', ')}.`);
}

function pickPeople(ctx, group, names) {
  if (!names.length || names.includes('everyone')) return group.members;
  return [...new Map(names.map((n) => pickMember(ctx, group, n)).map((m) => [m.id, m])).values()];
}

async function pickExpense(ctx, intent) {
  const named = intent.groupName ? pickGroup(ctx, intent.groupName) : ctx.currentGroup;
  const ids = named ? [named.id] : ctx.groups.map((g) => g.id);
  if (/^[a-f\d]{24}$/i.test(intent.title)) {
    const byId = await Expense.findOne({ _id: intent.title, groupId: { $in: ids } });
    if (byId) return byId;
  }
  if (!intent.title && ctx.expense) return ctx.expense;
  if (!intent.title) throw new Ask('Which expense?', 'title');
  const words = lower(intent.title).split(' ').filter(Boolean);
  const all = await Expense.find({ groupId: { $in: ids } }).sort({ date: -1 }).limit(500).populate('paidBy', 'name');
  let found = all.filter((e) => words.every((w) => lower(e.title).includes(w)));
  if (intent.when) {
    const day = new Date();
    if (intent.when === 'yesterday') day.setDate(day.getDate() - 1);
    found = found.filter((e) => e.date.toDateString() === day.toDateString());
  }
  if (!found.length) throw new Stop(`I couldn't find an expense matching "${intent.title}"${intent.when ? ` from ${intent.when}` : ''}.`);
  if (found.length > 1) {
    const exact = found.filter((e) => lower(e.title) === lower(intent.title));
    if (exact.length === 1) return exact[0];
    throw new Ask(
      'I found more than one. Which expense?',
      'title',
      found.slice(0, 6).map((e) => ({
        label: `${e.title}, ${formatINR(e.totalAmount)}, ${e.date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`,
        value: String(e._id),
      }))
    );
  }
  return found[0];
}

const nameOf = (ctx, member) => (member.id === ctx.userId ? 'you' : member.name);

// ---------------------------------------------------------------- item assignment

const itemKey = (s) => lower(s).replace(/[^a-z0-9 ]/g, '').split(' ').filter(Boolean).map((w) => w.replace(/(es|s)$/, '')).join(' ');

function matchItems(items, name) {
  const key = itemKey(name);
  if (!key) return [];
  const keyed = items.map((item, index) => ({ item, index, k: itemKey(item.name) }));
  const exact = keyed.filter((i) => i.k === key);
  if (exact.length) return exact;
  return keyed.filter((i) => i.k.includes(key) || key.includes(i.k));
}

/** Matches "who had what" against the items on screen. Used by the editor, scanner and saved expenses. */
export function assignToItems(ctx, group, items, requests) {
  const assignments = [];
  const unmatched = [];
  for (const request of requests) {
    const found = matchItems(items, request.name);
    if (found.length > 1) {
      throw new Ask(`Which item is "${request.name}"?`, `item:${request.name}`, found.map((f) => ({ label: f.item.name, value: f.item.name })));
    }
    if (!found.length) {
      unmatched.push(request.name);
      continue;
    }
    const members = pickPeople(ctx, group, request.assignees);
    assignments.push({ index: found[0].index, name: found[0].item.name, memberIds: members.map((m) => m.id), names: members.map((m) => m.name) });
  }
  const done = assignments.map((a) => `${a.name} → ${a.names.length === group.members.length && a.names.length > 2 ? 'everyone' : a.names.join(', ')}`);
  const message = [
    done.length ? `Assigned: ${done.join('; ')}.` : '',
    unmatched.length ? `I couldn't find ${unmatched.map((u) => `"${u}"`).join(', ')} on this bill. Items here: ${items.map((i) => i.name).join(', ')}.` : '',
  ].filter(Boolean).join(' ');
  return { assignments, unmatched, message };
}

// ---------------------------------------------------------------- proposals

function expenseProposal(ctx, group, expense, intro) {
  const valid = parse(expenseSchema, expense);
  const split = calculateSplit(valid);
  const rows = split.shares.map((s) => ({ name: group.members.find((m) => m.id === s.userId)?.name, amount: s.amount }));
  return {
    type: 'proposal',
    message: intro,
    preview: rows,
    action: { type: 'CREATE_EXPENSE', groupId: group.id, expense },
  };
}

const handlers = {
  async CREATE_GROUP(ctx, intent) {
    if (!intent.title) throw new Ask('What should the group be called?', 'title');
    if (ctx.groups.some((g) => lower(g.name) === lower(intent.title))) return failure(`You already have a group called "${intent.title}".`);
    return { type: 'proposal', message: `Create a group called "${intent.title}"?`, action: { type: 'CREATE_GROUP', name: intent.title } };
  },

  async ADD_MEMBER(ctx, intent) {
    const group = pickGroup(ctx, intent.groupName);
    if (!intent.memberName) throw new Ask('Who should I add?', 'member');
    const q = intent.memberName;
    let users;
    if (/^[a-f\d]{24}$/i.test(q)) users = await User.find({ _id: q });
    else {
      const safe = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      users = await User.find({ $or: [{ name: new RegExp(`^${safe}(\\s|$)`, 'i') }, { email: lower(q) }] }).limit(8);
    }
    if (!users.length) return failure(`No TabMate user matches "${q}". They need to register first.`);
    const outside = users.filter((u) => !group.members.some((m) => m.id === String(u._id)));
    if (!outside.length) return failure(`${users[0].name} is already in ${group.name}.`);
    if (outside.length > 1) throw new Ask(`Which "${q}"?`, 'member', outside.map((u) => ({ label: `${u.name} (${u.email})`, value: String(u._id) })));
    const user = outside[0];
    return {
      type: 'proposal',
      message: `Add ${user.name} (${user.email}) to ${group.name}?`,
      action: { type: 'ADD_MEMBER', groupId: group.id, userId: String(user._id) },
    };
  },

  async REMOVE_MEMBER(ctx, intent) {
    const group = pickGroup(ctx, intent.groupName);
    if (!intent.memberName) throw new Ask('Who should I remove?', 'member');
    const member = pickMember(ctx, group, intent.memberName);
    return {
      type: 'proposal',
      destructive: true,
      message: `Remove ${member.name} from ${group.name}?`,
      action: { type: 'REMOVE_MEMBER', groupId: group.id, userId: member.id },
    };
  },

  async CREATE_EXPENSE(ctx, intent) {
    const group = pickGroup(ctx, intent.groupName);
    if (!intent.amountPaise) throw new Ask('How much was it?', 'amount');
    const title = intent.title || (intent.items.length ? 'Shared bill' : '');
    if (!title) throw new Ask('What was it for?', 'title');
    const payer = pickMember(ctx, group, intent.paidBy || 'me');
    const category = intent.category || guessCategory(title);
    const base = { title, category, paidBy: payer.id, clientRequestId: crypto.randomUUID() };

    if (intent.items.length) {
      const items = intent.items.map((i) => ({
        name: i.name[0].toUpperCase() + i.name.slice(1),
        quantity: 1,
        totalPrice: i.pricePaise || undefined,
        assignedMembers: pickPeople(ctx, group, i.assignees).map((m) => m.id),
      }));
      const priced = items.every((i) => i.totalPrice) && items.reduce((a, i) => a + i.totalPrice, 0) === intent.amountPaise;
      if (!priced) {
        // Item prices were not said. Open the editor with everything else filled in rather than invent them.
        return {
          type: 'open_editor',
          message: `I've set up ${title} (${formatINR(intent.amountPaise)}) in ${group.name} with ${items.length} items assigned. Add each item's price to finish.`,
          groupId: group.id,
          draft: { ...base, splitType: 'ITEMIZED', items, expectedTotal: intent.amountPaise },
        };
      }
      return expenseProposal(ctx, group, { ...base, splitType: 'ITEMIZED', items }, `Add ${title}: ${formatINR(intent.amountPaise)}, paid by ${nameOf(ctx, payer)}, in ${group.name}, split by item?`);
    }

    const people = pickPeople(ctx, group, intent.participants);
    const expense = { ...base, splitType: 'EQUAL', totalAmount: intent.amountPaise, participants: people.map((m) => ({ userId: m.id })) };
    const who = people.length === group.members.length ? `${people.length} ${people.length === 1 ? 'member' : 'members'}` : people.map((m) => nameOf(ctx, m)).join(', ');
    return expenseProposal(ctx, group, expense, `Add ${title}: ${formatINR(intent.amountPaise)}, paid by ${nameOf(ctx, payer)}, in ${group.name}, split equally among ${who}?`);
  },

  async UPDATE_EXPENSE(ctx, intent) {
    const expense = await pickExpense(ctx, intent);
    if (!intent.amountPaise) throw new Ask(`What should the new amount for ${expense.title} be?`, 'amount');
    if (expense.splitType === 'CUSTOM' || expense.splitType === 'ITEMIZED') {
      return {
        type: 'open_editor',
        message: `${expense.title} is split ${expense.splitType === 'CUSTOM' ? 'by custom amounts' : 'by item'}, so you need to choose where the difference goes. Opening the editor.`,
        expenseId: String(expense._id),
        groupId: String(expense.groupId),
      };
    }
    return {
      type: 'proposal',
      message: `Change ${expense.title} from ${formatINR(expense.totalAmount)} to ${formatINR(intent.amountPaise)}?`,
      action: { type: 'UPDATE_EXPENSE', expenseId: String(expense._id), changes: { totalAmount: intent.amountPaise } },
    };
  },

  async DELETE_EXPENSE(ctx, intent) {
    const expense = await pickExpense(ctx, intent);
    const group = ctx.groups.find((g) => g.id === String(expense.groupId));
    return {
      type: 'proposal',
      destructive: true,
      message: `Delete ${expense.title} (${formatINR(expense.totalAmount)}) from ${group.name}? This cannot be undone.`,
      action: { type: 'DELETE_EXPENSE', expenseId: String(expense._id) },
    };
  },

  async ASSIGN_ITEMS(ctx, intent) {
    // 1. An editor or receipt review is open: change the draft on screen.
    if (ctx.draft) {
      const group = pickGroup(ctx, ctx.draft.groupId);
      const result = assignToItems(ctx, group, ctx.draft.items, intent.items);
      if (!result.assignments.length) return failure(result.message || 'Tell me who had which item.');
      return { type: 'draft_update', message: `${result.message} Check the amounts before saving.`, assignments: result.assignments };
    }
    // 2. A saved item-wise expense is open: propose an update.
    if (ctx.expense?.splitType === 'ITEMIZED') {
      const group = ctx.groups.find((g) => g.id === String(ctx.expense.groupId));
      const items = expenseService.toInput(ctx.expense).items;
      const result = assignToItems(ctx, group, items, intent.items);
      if (!result.assignments.length) return failure(result.message);
      result.assignments.forEach((a) => (items[a.index].assignedMembers = a.memberIds));
      return {
        type: 'proposal',
        message: `${result.message} Save this change to ${ctx.expense.title}?`,
        action: { type: 'UPDATE_EXPENSE', expenseId: String(ctx.expense._id), changes: { items } },
      };
    }
    // 3. "Split the ₹400 garlic bread between everyone" with nothing open is a new expense.
    const [only] = intent.items;
    if (intent.items.length === 1 && only.pricePaise) {
      return handlers.CREATE_EXPENSE(ctx, { ...intent, items: [], amountPaise: only.pricePaise, title: only.name[0].toUpperCase() + only.name.slice(1), participants: only.assignees });
    }
    return failure('Open an item-wise expense or a scanned receipt first, then tell me who had what.');
  },

  async QUERY_BALANCE(ctx, intent) {
    const group = pickGroup(ctx, intent.groupName, { optional: true });
    const summary = await personalBalances(ctx.userId);
    const scoped = summary.groups.filter((g) => !group || g.group.id === group.id);
    const where = group ? ` in ${group.name}` : '';

    if (intent.query === 'group_balances') {
      if (!group) {
        return answer(scoped.length ? 'Your balance in each group:' : 'You have no groups yet.', {
          lines: scoped.map((g) => ({ label: g.group.name, amount: g.net, link: `/groups/${g.group.id}` })),
        });
      }
      const data = await groupService.groupBalances(await Group.findById(group.id));
      return answer(`Balances in ${group.name}:`, { lines: data.balances.map((b) => ({ label: b.user.name, amount: b.net })), link: `/groups/${group.id}?tab=balances` });
    }

    if (intent.query === 'unsettled') {
      const open = scoped.filter((g) => g.payments.length);
      if (!open.length) return answer(`You're all settled up${where}.`);
      return answer(`Still unsettled${where}:`, {
        lines: open.map((g) => ({ label: g.group.name, amount: g.net, link: `/groups/${g.group.id}` })),
      });
    }

    // Who owes whom, netted per person across the groups in scope.
    const people = new Map();
    for (const g of scoped) {
      for (const p of g.payments) {
        const iPay = p.from === ctx.userId;
        const other = iPay ? p.toUser : p.fromUser;
        const row = people.get(other.id) || { name: other.name, id: other.id, net: 0 };
        row.net += iPay ? -p.amount : p.amount;
        people.set(other.id, row);
      }
    }
    let rows = [...people.values()].filter((p) => p.net);
    if (intent.counterparty) {
      const everyone = [...new Map(ctx.groups.flatMap((g) => g.members).filter((m) => m.id !== ctx.userId).map((m) => [m.id, m])).values()];
      const found = matchByName(everyone, intent.counterparty, (m) => m.name);
      if (!found.length) return failure(`You don't share a group with anyone called "${intent.counterparty}".`);
      if (found.length > 1) throw new Ask(`Which "${intent.counterparty}"?`, 'counterparty', found.map((m) => ({ label: `${m.name} (${m.email})`, value: m.id })));
      const net = people.get(found[0].id)?.net || 0;
      if (!net) return answer(`You and ${found[0].name} don't owe each other anything${where}.`);
      return answer(net < 0 ? `You owe ${found[0].name} ${formatINR(-net)}${where}.` : `${found[0].name} owes you ${formatINR(net)}${where}.`);
    }
    const iOwe = intent.query === 'what_i_owe';
    rows = rows.filter((p) => (iOwe ? p.net < 0 : p.net > 0));
    if (!rows.length) return answer(iOwe ? `You don't owe anyone${where}.` : `Nobody owes you money${where} right now.`);
    const total = rows.reduce((a, p) => a + Math.abs(p.net), 0);
    return answer(iOwe ? `You owe ${formatINR(total)}${where}:` : `You're owed ${formatINR(total)}${where}:`, {
      lines: rows.map((p) => ({ label: p.name, amount: p.net })),
    });
  },

  async QUERY_GROUP(ctx, intent) {
    if (intent.query === 'my_groups') {
      if (!ctx.groups.length) return answer('You have no groups yet.');
      return answer(`You're in ${ctx.groups.length} ${ctx.groups.length === 1 ? 'group' : 'groups'}:`, {
        lines: ctx.groups.map((g) => ({ label: g.name, text: `${g.members.length} members`, link: `/groups/${g.id}` })),
      });
    }
    const group = pickGroup(ctx, intent.groupName);
    if (intent.query === 'group_spending') {
      const data = await groupService.groupBalances(await Group.findById(group.id));
      return answer(`${group.name} has spent ${formatINR(data.totalSpending)} across ${data.expenseCount} ${data.expenseCount === 1 ? 'expense' : 'expenses'}.`, { link: `/groups/${group.id}` });
    }
    return answer(`${group.name} has ${group.members.length} ${group.members.length === 1 ? 'member' : 'members'}: ${group.members.map((m) => m.name).join(', ')}.`, { link: `/groups/${group.id}` });
  },

  async QUERY_EXPENSE(ctx, intent) {
    const expense = await pickExpense(ctx, intent);
    await expense.populate('paidBy', 'name');
    const payer = String(expense.paidBy._id) === ctx.userId ? 'You' : expense.paidBy.name;
    return answer(`${payer} paid ${formatINR(expense.totalAmount)} for ${expense.title}.`, { link: `/expenses/${expense._id}` });
  },

  async SUGGEST_SETTLEMENT(ctx, intent) {
    const group = pickGroup(ctx, intent.groupName, { optional: true });
    const targets = group ? [group] : ctx.groups;
    const lines = [];
    for (const g of targets) {
      const data = await groupService.groupBalances(await Group.findById(g.id));
      data.suggestions.forEach((s) =>
        lines.push({ label: `${s.fromUser.name} pays ${s.toUser.name}${group ? '' : ` (${g.name})`}`, text: formatINR(s.amount), link: `/groups/${g.id}?tab=balances` })
      );
    }
    if (!lines.length) return answer(group ? `${group.name} is all settled up.` : 'Everything is settled up.');
    return answer(`${lines.length} ${lines.length === 1 ? 'payment settles' : 'payments settle'} ${group ? group.name : 'all your groups'}:`, { lines });
  },

  async RECORD_SETTLEMENT(ctx, intent) {
    if (!intent.counterparty) throw new Ask('Who was the payment with?', 'counterparty');
    if (!intent.direction) throw new Ask(`Did you pay ${intent.counterparty}, or did they pay you?`, 'direction', [{ label: 'I paid them', value: 'i_paid' }, { label: 'They paid me', value: 'they_paid' }]);
    const named = intent.groupName ? pickGroup(ctx, intent.groupName) : ctx.currentGroup;
    const candidates = (named ? [named] : ctx.groups).filter((g) => matchByName(g.members.filter((m) => m.id !== ctx.userId), intent.counterparty, (m) => m.name).length);
    if (!candidates.length) return failure(`I couldn't find "${intent.counterparty}" in ${named ? named.name : 'any of your groups'}.`);
    let group = candidates[0];
    if (candidates.length > 1) {
      const summary = await personalBalances(ctx.userId);
      const owing = candidates.filter((c) =>
        summary.groups.find((g) => g.group.id === c.id)?.payments.some((p) => matchByName([{ ...(p.from === ctx.userId ? p.toUser : p.fromUser) }], intent.counterparty, (u) => u.name).length)
      );
      if (owing.length === 1) group = owing[0];
      else throw new Ask('Which group is this payment for?', 'group', candidates.map((g) => ({ label: g.name, value: g.id })));
    }
    const other = pickMember(ctx, group, intent.counterparty);
    if (!intent.amountPaise) throw new Ask(`How much was the payment ${intent.direction === 'i_paid' ? 'to' : 'from'} ${other.name}?`, 'amount');
    const paidBy = intent.direction === 'i_paid' ? ctx.userId : other.id;
    const paidTo = intent.direction === 'i_paid' ? other.id : ctx.userId;
    const sentence = intent.direction === 'i_paid' ? `you paid ${other.name}` : `${other.name} paid you`;
    return {
      type: 'proposal',
      message: `Record that ${sentence} ${formatINR(intent.amountPaise)} in ${group.name}?`,
      action: { type: 'RECORD_SETTLEMENT', groupId: group.id, settlement: { paidBy, paidTo, amount: intent.amountPaise, clientRequestId: crypto.randomUUID() } },
    };
  },

  async UNKNOWN() {
    return failure('I didn\'t understand that. Try "Add ₹500 for dinner in Goa Trip", "Who owes me money?" or "How can we settle up?"');
  },
};

// ---------------------------------------------------------------- entry points

async function loadContext(userId, context = {}) {
  const docs = await Group.find({ members: userId }).sort({ updatedAt: -1 }).populate('members', 'name email');
  const groups = docs.map((g) => ({
    id: String(g._id),
    name: g.name,
    members: g.members.map((m) => ({ id: String(m._id), name: m.name, email: m.email })),
  }));
  let expense = null;
  if (context.expenseId && /^[a-f\d]{24}$/i.test(context.expenseId)) {
    expense = await Expense.findOne({ _id: context.expenseId, groupId: { $in: groups.map((g) => g.id) } });
  }
  const currentId = context.draft?.groupId || context.groupId || (expense && String(expense.groupId));
  return { userId, groups, expense, draft: context.draft, currentGroup: groups.find((g) => g.id === currentId) || null };
}

/** Folds the user's reply to a clarifying question back into the original command. */
function applyReply(pending, text) {
  const intent = { ...pending.intent };
  const { field } = pending;
  const value = text.trim().replace(/[.?!]+$/, '');
  if (field === 'amount') {
    const { paise } = readAmount(value);
    if (!paise) return null;
    intent.amountPaise = paise;
  } else if (field === 'title') intent.title = intent.intent === 'CREATE_EXPENSE' ? value[0].toUpperCase() + value.slice(1) : value;
  else if (field === 'group') intent.groupName = value;
  else if (field === 'member') intent.memberName = value;
  else if (field === 'counterparty') intent.counterparty = value;
  else if (field === 'direction') intent.direction = /they|received|me$/i.test(value) ? 'they_paid' : 'i_paid';
  else if (field.startsWith('person:')) {
    const from = field.slice(7);
    const swap = (n) => (n === from ? value : n);
    intent.paidBy = swap(intent.paidBy || '');
    intent.counterparty = swap(intent.counterparty || '');
    intent.memberName = swap(intent.memberName || '');
    intent.participants = (intent.participants || []).map(swap);
    intent.items = (intent.items || []).map((i) => ({ ...i, assignees: i.assignees.map(swap) }));
  } else if (field.startsWith('item:')) {
    const from = field.slice(5);
    intent.items = (intent.items || []).map((i) => (i.name === from ? { ...i, name: value } : i));
  }
  return intent;
}

const NEW_COMMAND = /^(add|create|make|delete|remove|show|list|how|who|what|mark|record|change|update|split|assign|settle)\b/i;

export async function interpret(userId, { text, context, pending }) {
  const ctx = await loadContext(userId, context);
  let intent;
  let engine = 'basic';
  let notice;

  if (pending && /^(cancel|never ?mind|stop|forget it)[.!]?$/i.test(text.trim())) return answer('Okay, cancelled.', { engine });
  if (pending && !NEW_COMMAND.test(text.trim())) {
    const merged = intentSchema.safeParse(applyReply(pending, text) ?? {});
    if (merged.success) intent = merged.data;
  }
  if (!intent) {
    const result = await interpretText(text, {
      groups: ctx.groups.map((g) => g.name),
      members: [...new Set(ctx.groups.flatMap((g) => g.members.map((m) => m.name)))],
      itemNames: ctx.draft?.items.map((i) => i.name),
    });
    ({ intent, engine, notice } = result);
  }
  // On a bill that is open on screen, "Rahul had the pasta" is always an assignment.
  if (ctx.draft && intent.intent === 'CREATE_EXPENSE' && intent.items.length && !intent.amountPaise) intent = { ...intent, intent: 'ASSIGN_ITEMS' };
  // "Assign to Rahul" style replies may name people without the word "me".
  intent.participants = intent.participants.flatMap((p) => (/ and |,/.test(p) ? readPeople(p) : [p]));

  try {
    const response = await handlers[intent.intent](ctx, intent);
    return { ...response, engine, notice };
  } catch (err) {
    if (err instanceof Ask) return { ...err.response, pending: { intent, field: err.field }, engine, notice };
    if (err instanceof Stop) return { ...err.response, engine, notice };
    if (err.status === 400) return { ...failure(err.message), engine, notice };
    throw err;
  }
}

const actionSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('CREATE_GROUP'), name: z.string() }),
  z.strictObject({ type: z.literal('ADD_MEMBER'), groupId: objectId, userId: objectId }),
  z.strictObject({ type: z.literal('REMOVE_MEMBER'), groupId: objectId, userId: objectId }),
  z.strictObject({ type: z.literal('CREATE_EXPENSE'), groupId: objectId, expense: z.record(z.string(), z.unknown()) }),
  z.strictObject({
    type: z.literal('UPDATE_EXPENSE'),
    expenseId: objectId,
    changes: z.strictObject({ totalAmount: z.number().int().positive().optional(), items: z.array(z.unknown()).optional() }),
  }),
  z.strictObject({ type: z.literal('DELETE_EXPENSE'), expenseId: objectId }),
  z.strictObject({ type: z.literal('RECORD_SETTLEMENT'), groupId: objectId, settlement: z.record(z.string(), z.unknown()) }),
]);

export async function execute(userId, body) {
  if (body?.confirmed !== true) throw badRequest('Confirm the action before it runs.');
  const action = parse(actionSchema, body.action);
  switch (action.type) {
    case 'CREATE_GROUP': {
      const group = await groupService.createGroup(userId, parse(groupSchema, { name: action.name }));
      return { message: `Created ${group.name}.`, link: `/groups/${group._id}` };
    }
    case 'ADD_MEMBER': {
      const group = await groupService.addMember(userId, action.groupId, action.userId);
      return { message: `Added to ${group.name}.`, link: `/groups/${group._id}?tab=members` };
    }
    case 'REMOVE_MEMBER': {
      const group = await groupService.removeMember(userId, action.groupId, action.userId);
      return { message: `Removed from ${group.name}.`, link: `/groups/${group._id}?tab=members` };
    }
    case 'CREATE_EXPENSE': {
      const { expense, duplicate } = await expenseService.createExpense(userId, action.groupId, parse(expenseSchema, action.expense));
      return { message: duplicate ? `${expense.title} was already saved.` : `Added ${expense.title}, ${formatINR(expense.totalAmount)}.`, link: `/expenses/${expense._id}` };
    }
    case 'UPDATE_EXPENSE': {
      const { expense } = await expenseService.getExpenseFor(userId, action.expenseId);
      const updated = await expenseService.updateExpense(userId, action.expenseId, parse(expenseSchema, { ...expenseService.toInput(expense), ...action.changes }));
      return { message: `Updated ${updated.title}.`, link: `/expenses/${updated._id}` };
    }
    case 'DELETE_EXPENSE': {
      const expense = await expenseService.deleteExpense(userId, action.expenseId);
      return { message: `Deleted ${expense.title}.`, link: `/groups/${expense.groupId}` };
    }
    case 'RECORD_SETTLEMENT': {
      const s = await createSettlement(userId, action.groupId, parse(settlementSchema, action.settlement));
      return { message: `Recorded the ${formatINR(s.amount)} payment.`, link: `/groups/${action.groupId}?tab=balances` };
    }
  }
}
