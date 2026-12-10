// Development only: creates demo accounts and a few groups through the normal services.
// Re-running it replaces the demo accounts' data and touches nothing else.
import bcrypt from 'bcryptjs';
import { env } from '../src/config/env.js';
import { connectDb, disconnectDb } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Group } from '../src/models/Group.js';
import { Expense } from '../src/models/Expense.js';
import { Settlement } from '../src/models/Settlement.js';
import { Activity } from '../src/models/Activity.js';
import { Receipt } from '../src/models/Receipt.js';
import { createGroup } from '../src/services/groupService.js';
import { createExpense } from '../src/services/expenseService.js';
import { createSettlement } from '../src/services/settlementService.js';
import { expenseSchema, settlementSchema } from '../src/validators/schemas.js';

if (env.isProd) throw new Error('The seed script is for development only.');

const PASSWORD = 'demo12345';
const NAMES = ['Akarsh', 'Rahul', 'Priya', 'Aman', 'Dev'];

await connectDb();

const emails = NAMES.map((n) => `${n.toLowerCase()}@tabmate.demo`);
const old = await User.find({ email: { $in: emails } });
const oldGroups = (await Group.find({ createdBy: { $in: old.map((u) => u._id) } })).map((g) => g._id);
await Promise.all([
  ...[Expense, Settlement, Activity, Receipt].map((M) => M.deleteMany({ groupId: { $in: oldGroups } })),
  Group.deleteMany({ _id: { $in: oldGroups } }),
  User.deleteMany({ email: { $in: emails } }),
]);

const passwordHash = await bcrypt.hash(PASSWORD, 12);
const ids = {};
for (const [i, name] of NAMES.entries()) {
  ids[name] = String((await User.create({ name, email: emails[i], passwordHash }))._id);
}

const daysAgo = (n) => new Date(Date.now() - n * 86_400_000);

async function group(name, emoji, members) {
  const g = await createGroup(ids.Akarsh, { name, emoji, memberIds: members.map((m) => ids[m]) });
  return { id: String(g._id), members: ['Akarsh', ...members] };
}

async function spend(g, title, rupees, payer, category, ago, among = g.members) {
  await createExpense(ids[payer], g.id, expenseSchema.parse({
    title,
    category,
    date: daysAgo(ago),
    paidBy: ids[payer],
    splitType: 'EQUAL',
    totalAmount: Math.round(rupees * 100),
    participants: among.map((m) => ({ userId: ids[m] })),
  }));
}

const flat = await group('Flat 302', '🏠', ['Rahul', 'Priya', 'Dev']);
await spend(flat, 'Electricity bill', 2340, 'Dev', 'Utilities', 1);
await spend(flat, 'Groceries', 1285.5, 'Akarsh', 'Groceries', 1);
await spend(flat, 'WiFi recharge', 999, 'Rahul', 'Utilities', 3);
await spend(flat, 'Petrol', 250, 'Dev', 'Transport', 3, ['Akarsh', 'Dev']);
await spend(flat, 'Spotify', 179, 'Priya', 'Entertainment', 6);
await spend(flat, 'Chai and snacks', 80, 'Akarsh', 'Food', 8);
await spend(flat, 'Cook salary', 6000, 'Rahul', 'Utilities', 36);
await spend(flat, 'Water cans', 360, 'Akarsh', 'Utilities', 65);
await spend(flat, 'Deep cleaning', 1800, 'Priya', 'Other', 97);

const goa = await group('Goa Trip', '🏖️', ['Rahul', 'Priya', 'Aman']);
await spend(goa, 'Hotel', 12000, 'Akarsh', 'Accommodation', 12);
await spend(goa, 'Flights', 18400, 'Rahul', 'Travel', 13);
await spend(goa, 'Scooter rental', 1600, 'Aman', 'Transport', 11);
await spend(goa, 'Cab', 300, 'Rahul', 'Transport', 1);
await createExpense(ids.Priya, goa.id, expenseSchema.parse({
  title: 'Beach shack dinner',
  category: 'Food',
  date: daysAgo(10),
  paidBy: ids.Priya,
  splitType: 'ITEMIZED',
  items: [
    { name: 'Pizza', totalPrice: 50000, assignedMembers: [ids.Akarsh] },
    { name: 'Coke', totalPrice: 10000, assignedMembers: [ids.Akarsh] },
    { name: 'Pasta', totalPrice: 40000, assignedMembers: [ids.Rahul] },
    { name: 'Nachos', totalPrice: 30000, assignedMembers: [ids.Priya, ids.Aman] },
    { name: 'Garlic Bread', totalPrice: 40000, assignedMembers: goa.members.map((m) => ids[m]) },
  ],
  taxAmount: 8500,
}));
await createSettlement(ids.Priya, goa.id, settlementSchema.parse({ paidBy: ids.Priya, paidTo: ids.Rahul, amount: 200000, note: 'UPI' }));

const friends = await group('College Friends', '🎓', ['Aman', 'Dev']);
await spend(friends, 'Movie night', 900, 'Aman', 'Entertainment', 20);
await spend(friends, 'Birthday gift', 1500, 'Akarsh', 'Shopping', 42);

console.log(`\nDemo data ready. Log in with ${emails[0]} / ${PASSWORD}`);
console.log(`Other accounts: ${emails.slice(1).join(', ')} (same password)\n`);
await disconnectDb();
process.exit(0);
