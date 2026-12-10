// End-to-end workflows against the real Express app and a throwaway MongoDB.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.UPLOAD_DIR = path.join(os.tmpdir(), `tabmate-test-${process.pid}`);

const { MongoMemoryServer } = await import('mongodb-memory-server');
const { default: mongoose } = await import('mongoose');
const { default: request } = await import('supertest');
const { app } = await import('../src/app.js');

let mongo;
const users = {};
let goa;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await mongoose.syncIndexes();
});
after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
  await fs.rm(process.env.UPLOAD_DIR, { recursive: true, force: true });
});

const api = (user) => {
  const wrap = (method) => (url) => {
    const r = request(app)[method](`/api${url}`);
    return user ? r.set('Authorization', `Bearer ${user.token}`) : r;
  };
  return { get: wrap('get'), post: wrap('post'), patch: wrap('patch'), delete: wrap('delete') };
};
const say = async (user, text, extra = {}) => (await api(user).post('/assistant/interpret').send({ text, ...extra }).expect(200)).body.data;
const run = async (user, action, status = 200) => (await api(user).post('/assistant/execute').send({ action, confirmed: true }).expect(status)).body;
const balances = async () => (await api(users.akarsh).get(`/groups/${goa}/balances`).expect(200)).body.data;
const netOf = (data, user) => data.balances.find((b) => b.userId === user.id).net;
const everyone = () => ['akarsh', 'rahul', 'priya', 'aman'].map((k) => ({ userId: users[k].id }));

test('register, log in, and reject bad credentials', async () => {
  for (const name of ['Akarsh', 'Rahul', 'Priya', 'Aman', 'Mallory']) {
    const email = `${name.toLowerCase()}@test.example`;
    const res = await api().post('/auth/register').send({ name, email, password: 'password123' }).expect(201);
    assert.equal(res.body.data.user.passwordHash, undefined);
    users[name.toLowerCase()] = { token: res.body.data.token, id: res.body.data.user.id, email };
  }
  await api().post('/auth/register').send({ name: 'X', email: 'akarsh@test.example', password: 'password123' }).expect(409);
  await api().post('/auth/register').send({ name: 'X', email: 'nope', password: 'short' }).expect(400);
  await api().post('/auth/login').send({ email: 'akarsh@test.example', password: 'wrong-password' }).expect(401);
  await api().post('/auth/login').send({ email: 'akarsh@test.example', password: 'password123' }).expect(200);
  await api().get('/groups').expect(401);
});

test('create a group, search users and add members', async () => {
  const created = await api(users.akarsh).post('/groups').send({ name: 'Goa Trip', emoji: '🏖️', memberIds: [users.rahul.id, users.priya.id] }).expect(201);
  goa = created.body.data.group.id;
  const found = await api(users.akarsh).get('/users/search?q=aman').expect(200);
  await api(users.akarsh).post(`/groups/${goa}/members`).send({ userId: found.body.data.users[0].id }).expect(201);
  await api(users.akarsh).post(`/groups/${goa}/members`).send({ userId: users.aman.id }).expect(409);
});

test('non-members cannot see or change anything in the group', async () => {
  await api(users.mallory).get(`/groups/${goa}`).expect(404);
  await api(users.mallory).get(`/groups/${goa}/expenses`).expect(404);
  await api(users.mallory).get(`/groups/${goa}/balances`).expect(404);
  await api(users.mallory).post(`/groups/${goa}/members`).send({ userId: users.mallory.id }).expect(404);
});

test('an empty group has zero balances and no suggestions', async () => {
  const data = await balances();
  assert.equal(data.totalSpending, 0);
  assert.deepEqual(data.suggestions, []);
});

let equalId;
test('equal split, with duplicate submission saved once', async () => {
  const body = { title: 'Dinner', splitType: 'EQUAL', totalAmount: 100001, paidBy: users.akarsh.id, participants: everyone(), clientRequestId: 'abc-1' };
  const first = await api(users.akarsh).post(`/groups/${goa}/expenses`).send(body).expect(201);
  equalId = first.body.data.expense._id;
  const again = await api(users.akarsh).post(`/groups/${goa}/expenses`).send(body).expect(200);
  assert.equal(again.body.data.duplicate, true);
  assert.equal(again.body.data.expense._id, equalId);
  assert.equal(first.body.data.expense.participants.reduce((a, p) => a + p.amount, 0), 100001);
});

test('custom and percentage splits validate their totals', async () => {
  const base = { title: 'Cab', paidBy: users.rahul.id, totalAmount: 30000 };
  const post = (extra) => api(users.akarsh).post(`/groups/${goa}/expenses`).send({ ...base, ...extra });
  await post({ splitType: 'CUSTOM', participants: [{ userId: users.akarsh.id, amount: 100 }] }).expect(400);
  await post({ splitType: 'CUSTOM', participants: [{ userId: users.akarsh.id, amount: 10000 }, { userId: users.rahul.id, amount: 20000 }] }).expect(201);
  await post({ splitType: 'PERCENTAGE', participants: [{ userId: users.akarsh.id, percentage: 60 }, { userId: users.rahul.id, percentage: 30 }] }).expect(400);
  await post({ splitType: 'PERCENTAGE', participants: [{ userId: users.akarsh.id, percentage: 60 }, { userId: users.rahul.id, percentage: 40 }] }).expect(201);
});

test('invalid amounts and outsiders are rejected', async () => {
  const post = (extra) => api(users.akarsh).post(`/groups/${goa}/expenses`).send({ title: 'Bad', splitType: 'EQUAL', paidBy: users.akarsh.id, participants: everyone(), ...extra });
  await post({ totalAmount: 0 }).expect(400);
  await post({ totalAmount: -100 }).expect(400);
  await post({ totalAmount: 10.5 }).expect(400);
  await post({ totalAmount: 100, paidBy: users.mallory.id }).expect(400);
  await post({ totalAmount: 100, participants: [{ userId: users.mallory.id }] }).expect(400);
});

let itemId;
test('item-wise expense without a receipt, with shared items and item editing', async () => {
  const items = [
    { name: 'Pizza', totalPrice: 50000, assignedMembers: [users.akarsh.id] },
    { name: 'Nachos', totalPrice: 30000, assignedMembers: [users.priya.id, users.aman.id] },
  ];
  await api(users.akarsh).post(`/groups/${goa}/expenses`).send({ title: 'Lunch', splitType: 'ITEMIZED', paidBy: users.akarsh.id, items: [{ name: 'Soup', totalPrice: 100 }] }).expect(400);
  const preview = await api(users.akarsh).post(`/groups/${goa}/expenses/preview`).send({ splitType: 'ITEMIZED', items, taxAmount: 4000 }).expect(200);
  assert.equal(preview.body.data.total, 84000);
  const res = await api(users.akarsh).post(`/groups/${goa}/expenses`).send({ title: 'Lunch', splitType: 'ITEMIZED', paidBy: users.akarsh.id, items, taxAmount: 4000 }).expect(201);
  itemId = res.body.data.expense._id;
  assert.equal(res.body.data.expense.totalAmount, 84000);

  const added = await api(users.akarsh).post(`/expenses/${itemId}/items`).send({ name: 'Coke', totalPrice: 10000, assignedMembers: [users.rahul.id] }).expect(201);
  const coke = added.body.data.expense.items.find((i) => i.name === 'Coke');
  const edited = await api(users.akarsh).patch(`/expenses/${itemId}/items/${coke._id}`).send({ unitPrice: 6000, quantity: 2 }).expect(200);
  assert.equal(edited.body.data.expense.totalAmount, 96000);
  const removed = await api(users.akarsh).delete(`/expenses/${itemId}/items/${coke._id}`).expect(200);
  assert.equal(removed.body.data.expense.totalAmount, 84000);
});

test('assistant creates an expense only after confirmation', async () => {
  const before = (await balances()).expenseCount;
  const reply = await say(users.akarsh, 'Add ₹600 for dinner in Goa Trip');
  assert.equal(reply.type, 'proposal');
  assert.match(reply.message, /₹600.*paid by you.*Goa Trip.*4 members/);
  assert.equal((await balances()).expenseCount, before, 'interpreting must not write');
  await api(users.akarsh).post('/assistant/execute').send({ action: reply.action }).expect(400);
  await run(users.akarsh, reply.action);
  await run(users.akarsh, reply.action); // replaying the same proposal is a no-op
  assert.equal((await balances()).expenseCount, before + 1);
});

test('assistant asks for what is missing and carries the answer forward', async () => {
  await api(users.akarsh).post('/groups').send({ name: 'Flat 302', memberIds: [users.rahul.id] }).expect(201);
  const ask = await say(users.akarsh, 'I paid ₹1200 for groceries');
  assert.equal(ask.type, 'clarify');
  assert.ok(ask.options.some((o) => o.label === 'Goa Trip'));
  const reply = await say(users.akarsh, ask.options.find((o) => o.label === 'Flat 302').value, { pending: ask.pending });
  assert.equal(reply.type, 'proposal');
  assert.match(reply.message, /Flat 302/);
  const noAmount = await say(users.akarsh, 'Add dinner expense in Goa Trip');
  assert.equal(noAmount.type, 'clarify');
  const filled = await say(users.akarsh, '450', { pending: noAmount.pending });
  assert.equal(filled.type, 'proposal');
  assert.equal(filled.action.expense.totalAmount, 45000);
});

test('assistant never invents groups or members, and handles nonsense', async () => {
  assert.equal((await say(users.akarsh, 'Add ₹500 for dinner in Mars Colony')).type, 'error');
  assert.equal((await say(users.akarsh, 'Add ₹300 cab expense paid by Bob in Goa Trip')).type, 'error');
  assert.equal((await say(users.akarsh, 'purple monkey dishwasher')).type, 'error');
});

test('assistant answers questions from a group page', async () => {
  const reply = await say(users.rahul, 'How much do I owe Akarsh?', { context: { groupId: goa } });
  assert.equal(reply.type, 'answer');
  assert.match((await say(users.akarsh, 'Who is in Goa Trip?')).message, /Rahul/);
  assert.match((await say(users.akarsh, 'What is the total spending in Goa Trip?')).message, /₹/);
});

test('assistant assigns items on an on-screen draft', async () => {
  const draft = { groupId: goa, items: ['Pizza', 'Coke', 'Pasta', 'Nachos', 'Garlic Bread'].map((name) => ({ name })) };
  const reply = await say(users.akarsh, 'I had the pizza and Coke. Rahul had pasta. Priya and Aman shared the nachos. Garlic bread was shared by everyone.', { context: { draft } });
  assert.equal(reply.type, 'draft_update');
  assert.deepEqual(reply.assignments.map((a) => a.memberIds.length), [1, 1, 1, 2, 4]);
  const viaReceipts = await api(users.akarsh).post('/receipts/assign-items').send({ text: 'Split the dessert between Rahul and Aman', groupId: goa, items: draft.items }).expect(200);
  assert.match(viaReceipts.body.data.message, /couldn't find "dessert"/);
});

test('deleting through the assistant is flagged destructive', async () => {
  const reply = await say(users.akarsh, 'Delete the lunch expense from Goa Trip');
  assert.equal(reply.destructive, true);
  assert.equal(reply.action.expenseId, itemId);
  await run(users.mallory, reply.action, 404);
});

test('update and delete expenses', async () => {
  const res = await api(users.akarsh).patch(`/expenses/${equalId}`).send({ totalAmount: 80000 }).expect(200);
  assert.equal(res.body.data.expense.participants.reduce((a, p) => a + p.amount, 0), 80000);
  await api(users.mallory).delete(`/expenses/${equalId}`).expect(404);
});

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('receipt scan is labelled demo, saves nothing until reviewed, then saves once', async () => {
  await api(users.akarsh).post('/receipts/scan').field('groupId', goa).attach('receipt', Buffer.from('not an image'), 'x.png').expect(400);
  await api(users.mallory).post('/receipts/scan').field('groupId', goa).attach('receipt', PNG, 'bill.png').expect(404);
  const count = (await balances()).expenseCount;
  const scan = await api(users.akarsh).post('/receipts/scan').field('groupId', goa).attach('receipt', PNG, 'bill.png').expect(201);
  const { receiptId, mode, receipt } = scan.body.data;
  assert.equal(mode, 'demo');
  assert.match(receipt.warnings[0], /DEMO MODE/);
  assert.equal((await balances()).expenseCount, count);

  const items = receipt.items.map(({ name, quantity, unitPrice, totalPrice }) => ({ name, quantity, unitPrice, totalPrice, assignedMembers: everyone().map((p) => p.userId) }));
  items[0].totalPrice = 55000; // the user corrects a line
  const expense = { title: 'Demo Diner', splitType: 'ITEMIZED', paidBy: users.priya.id, items, taxAmount: receipt.taxAmount, receiptId };
  await api(users.akarsh).post('/receipts/confirm').send({ groupId: goa, expense }).expect(400);
  const saved = await api(users.akarsh).post('/receipts/confirm').send({ groupId: goa, expense, reviewed: true }).expect(201);
  assert.equal(saved.body.data.expense.totalAmount, 175000 + receipt.taxAmount);
  await api(users.akarsh).get(`/receipts/${receiptId}/image`).expect(200);
  await api(users.mallory).get(`/receipts/${receiptId}/image`).expect(404);
  const photos = await api(users.akarsh).get(`/groups/${goa}/receipts`).expect(200);
  assert.equal(photos.body.data.receipts.length, 1);
});

test('settlement suggestions, marking paid, and balances reaching zero', async () => {
  let data = await balances();
  assert.equal(data.balances.reduce((a, b) => a + b.net, 0), 0);
  assert.ok(data.suggestions.length > 0 && data.suggestions.length <= 3);
  const byId = Object.fromEntries(Object.values(users).map((u) => [u.id, u]));

  const first = data.suggestions[0];
  const debtorBefore = netOf(data, { id: first.from });
  const outsider = Object.values(users).find((u) => ![first.from, first.to].includes(u.id) && u !== users.mallory);
  const body = { paidBy: first.from, paidTo: first.to, amount: first.amount };
  await api(outsider).post(`/groups/${goa}/settlements`).send(body).expect(403);
  await api(byId[first.from]).post(`/groups/${goa}/settlements`).send(body).expect(201);
  assert.equal(netOf(await balances(), { id: first.from }), debtorBefore + first.amount);

  data = await balances();
  for (const s of data.suggestions) {
    const pending = await api(byId[s.to]).post(`/groups/${goa}/settlements`).send({ paidBy: s.from, paidTo: s.to, amount: s.amount, status: 'PENDING' }).expect(201);
    await api(byId[s.to]).patch(`/settlements/${pending.body.data.settlement._id}`).send({ status: 'COMPLETED' }).expect(200);
  }
  data = await balances();
  assert.deepEqual(data.suggestions, []);
  assert.ok(data.balances.every((b) => b.net === 0));
});

test('a member with a balance cannot be removed; settled members can leave', async () => {
  await api(users.akarsh).post(`/groups/${goa}/expenses`).send({ title: 'Snacks', splitType: 'EQUAL', totalAmount: 200, paidBy: users.akarsh.id, participants: [{ userId: users.akarsh.id }, { userId: users.aman.id }] }).expect(201);
  await api(users.akarsh).delete(`/groups/${goa}/members/${users.aman.id}`).expect(409);
  await api(users.rahul).delete(`/groups/${goa}/members/${users.priya.id}`).expect(403);
  await api(users.priya).delete(`/groups/${goa}/members/${users.priya.id}`).expect(200);
  await api(users.priya).get(`/groups/${goa}`).expect(404);
});

test('dashboard, balances and activity come from saved data', async () => {
  const dash = (await api(users.akarsh).get('/dashboard').expect(200)).body.data;
  assert.equal(dash.net, dash.owedToYou - dash.youOwe);
  assert.ok(dash.recentExpenses.length && dash.monthly.length === 6 && dash.categories.length);
  const actions = (await api(users.akarsh).get(`/groups/${goa}/activity`).expect(200)).body.data.activity.map((a) => a.action);
  for (const expected of ['GROUP_CREATED', 'MEMBER_ADDED', 'EXPENSE_CREATED', 'EXPENSE_UPDATED', 'RECEIPT_SCANNED', 'ITEMS_REASSIGNED', 'SETTLEMENT_RECORDED']) {
    assert.ok(actions.includes(expected), `missing ${expected}`);
  }
});
