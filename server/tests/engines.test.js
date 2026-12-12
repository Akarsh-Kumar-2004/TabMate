import test from 'node:test';
import assert from 'node:assert/strict';
import { allocate, calculateSplit, splitCustom, splitEqual, splitItemized, splitPercentage } from '../src/services/splitEngine.js';
import { simplifyDebts } from '../src/services/settlementEngine.js';
import { computeBalances } from '../src/services/balanceEngine.js';
import { normaliseReceipt } from '../src/services/ai/index.js';
import { formatINR, parseRupees } from '../src/utils/money.js';

const sum = (list) => list.reduce((a, s) => a + s.amount, 0);
const byUser = (list) => Object.fromEntries(list.map((s) => [s.userId, s.amount]));

test('equal split hands out remainder paise deterministically', () => {
  const shares = splitEqual(10000, ['c', 'a', 'b']);
  assert.deepEqual(byUser(shares), { a: 3334, b: 3333, c: 3333 });
  assert.deepEqual(byUser(splitEqual(10000, ['b', 'c', 'a'])), byUser(shares));
});

test('allocate always sums to the total', () => {
  for (let total = 1; total < 400; total += 7) {
    assert.equal(allocate(total, [3, 1, 1, 2]).reduce((a, b) => a + b, 0), total);
  }
});

test('invalid amounts and empty participant lists are rejected', () => {
  assert.throws(() => splitEqual(0, ['a']), /greater than zero/);
  assert.throws(() => splitEqual(-5, ['a']), /greater than zero/);
  assert.throws(() => splitEqual(10.5, ['a']), /greater than zero/);
  assert.throws(() => splitEqual(100, []), /at least one/);
  assert.throws(() => splitEqual(100, ['a', 'a']), /only appear once/);
});

test('custom split must equal the total', () => {
  assert.equal(sum(splitCustom(1000, [{ userId: 'a', amount: 600 }, { userId: 'b', amount: 400 }])), 1000);
  assert.throws(() => splitCustom(1000, [{ userId: 'a', amount: 600 }, { userId: 'b', amount: 300 }]), /still unassigned/);
  assert.throws(() => splitCustom(1000, [{ userId: 'a', amount: 600 }, { userId: 'b', amount: 500 }]), /too much/);
});

test('percentage split must add to 100 and never loses a paisa', () => {
  const shares = splitPercentage(10001, [{ userId: 'a', percentage: 33.33 }, { userId: 'b', percentage: 33.33 }, { userId: 'c', percentage: 33.34 }]);
  assert.equal(sum(shares), 10001);
  assert.throws(() => splitPercentage(100, [{ userId: 'a', percentage: 50 }, { userId: 'b', percentage: 49 }]), /add up to 99%/);
});

test('item-wise split matches the restaurant example', () => {
  const everyone = ['akarsh', 'aman', 'priya', 'rahul'];
  const { total, shares } = splitItemized({
    items: [
      { name: 'Pizza', totalPrice: 50000, assignedMembers: ['akarsh'] },
      { name: 'Coke', totalPrice: 10000, assignedMembers: ['akarsh'] },
      { name: 'Pasta', totalPrice: 40000, assignedMembers: ['rahul'] },
      { name: 'Nachos', totalPrice: 30000, assignedMembers: ['priya', 'aman'] },
      { name: 'Garlic Bread', totalPrice: 40000, assignedMembers: everyone },
    ],
  });
  assert.equal(total, 170000);
  assert.deepEqual(byUser(shares), { akarsh: 70000, aman: 25000, priya: 25000, rahul: 50000 });
});

test('tax, service, tip and discount are allocated in proportion and rows add up', () => {
  const result = splitItemized({
    items: [
      { name: 'A', quantity: 3, unitPrice: 3333, assignedMembers: ['x'] },
      { name: 'B', totalPrice: 1, assignedMembers: ['y', 'z'] },
    ],
    taxAmount: 501,
    serviceCharge: 99,
    tipAmount: 7,
    discountAmount: 250,
  });
  assert.equal(result.total, 9999 + 1 + 501 + 99 + 7 - 250);
  assert.equal(sum(result.shares), result.total);
  for (const row of result.breakdown) {
    assert.equal(row.itemsSubtotal + row.tax + row.serviceCharge + row.tip - row.discount + row.rounding, row.amount);
  }
});

test('unassigned items are reported by name', () => {
  assert.throws(() => splitItemized({ items: [{ name: 'Soup', totalPrice: 100, assignedMembers: [] }] }), /Assign someone to: Soup/);
});

test('discount larger than the bill is rejected', () => {
  assert.throws(() => splitItemized({ items: [{ name: 'A', totalPrice: 100, assignedMembers: ['x'] }], discountAmount: 100 }), /after discount/);
});

test('unknown split type is rejected', () => {
  assert.throws(() => calculateSplit({ splitType: 'RANDOM', totalAmount: 1 }), /Unknown split/);
});

function assertSettles(balances, payments) {
  const net = Object.fromEntries(balances.map((b) => [b.userId, b.net]));
  payments.forEach((p) => {
    assert.ok(p.amount > 0);
    net[p.from] += p.amount;
    net[p.to] -= p.amount;
  });
  assert.ok(Object.values(net).every((v) => v === 0));
}

test('settlement example needs two payments', () => {
  const balances = [{ userId: 'akarsh', net: 100000 }, { userId: 'rahul', net: -60000 }, { userId: 'priya', net: -40000 }];
  const payments = simplifyDebts(balances);
  assert.equal(payments.length, 2);
  assertSettles(balances, payments);
});

test('settlement finds independent zero-sum groups that greedy matching would miss', () => {
  // Greedy needs 4 payments here; the minimum is 3.
  const balances = [{ userId: 'a', net: 700 }, { userId: 'b', net: 500 }, { userId: 'c', net: -500 }, { userId: 'd', net: -400 }, { userId: 'e', net: -300 }];
  const payments = simplifyDebts(balances);
  assert.equal(payments.length, 3);
  assertSettles(balances, payments);
});

test('settlement handles large groups and already-settled groups', () => {
  assert.deepEqual(simplifyDebts([{ userId: 'a', net: 0 }]), []);
  const balances = Array.from({ length: 25 }, (_, i) => ({ userId: `u${i}`, net: i === 0 ? -300 : i <= 12 ? 100 + i : -(100 + i - 12) }));
  balances[0].net = -balances.slice(1).reduce((a, b) => a + b.net, 0);
  const payments = simplifyDebts(balances);
  assert.ok(payments.length <= 24);
  assertSettles(balances, payments);
});

test('balances: positive means should receive, completed payments reduce debt', () => {
  const expenses = [{ paidBy: 'a', totalAmount: 900, participants: [{ userId: 'a', amount: 300 }, { userId: 'b', amount: 300 }, { userId: 'c', amount: 300 }] }];
  const before = computeBalances(['a', 'b', 'c'], expenses, []);
  assert.deepEqual(before.map((r) => r.net), [600, -300, -300]);
  const after = computeBalances(['a', 'b', 'c'], expenses, [
    { paidBy: 'b', paidTo: 'a', amount: 300, status: 'COMPLETED' },
    { paidBy: 'c', paidTo: 'a', amount: 300, status: 'PENDING' },
  ]);
  assert.deepEqual(after.map((r) => r.net), [300, 0, -300]);
});

test('computeBalances ignores pending and cancelled settlements', () => {
  const expenses = [{ paidBy: 'a', totalAmount: 900, participants: [{ userId: 'a', amount: 300 }, { userId: 'b', amount: 300 }, { userId: 'c', amount: 300 }] }];
  const settlements = [
    { paidBy: 'b', paidTo: 'a', amount: 300, status: 'COMPLETED' },
    { paidBy: 'c', paidTo: 'a', amount: 300, status: 'PENDING' },
    { paidBy: 'a', paidTo: 'b', amount: 100, status: 'CANCELLED' }
  ];
  const rows = computeBalances(['a', 'b', 'c'], expenses, settlements);
  // Only the COMPLETED settlement (b -> a 300) counts; the PENDING and CANCELLED ones do not.
  assert.deepEqual(rows.map((r) => r.net), [300, 0, -300]);
});

test('computeBalances includes users who left the group but still appear in history', () => {
  const rows = computeBalances(['a', 'b'], [{ paidBy: 'a', totalAmount: 100, participants: [{ userId: 'a', amount: 60 }, { userId: 'c', amount: 40 }] }], []);
  assert.deepEqual(rows.map((r) => r.userId), ['a', 'b', 'c']);
  assert.deepEqual(rows.map((r) => r.net), [40, 0, -40]);
  // The leftover debt between a and c must be settleable.
  const payments = simplifyDebts(rows);
  assert.ok(payments.some((p) => p.from === 'c' && p.to === 'a' && p.amount === 40));
  assertSettles(rows, payments);
});

test('computeBalances with everyone settled gives zero nets', () => {
  const rows = computeBalances(['a', 'b'], [{ paidBy: 'a', totalAmount: 100, participants: [{ userId: 'a', amount: 100 }] }], []);
  assert.ok(rows.every((r) => r.net === 0));
  assert.ok(rows.every((r) => !r.isOwed && r.owes === 0));
  assert.deepEqual(simplifyDebts(rows), []);
});

test('simplifyDebts returns no payments when everyone is settled', () => {
  const balances = [{ userId: 'a', net: 0 }, { userId: 'b', net: 0 }, { userId: 'c', net: 0 }];
  assert.deepEqual(simplifyDebts(balances), []);
});

test('simplifyDebts handles more than 16 people via the greedy fallback', () => {
  const n = 17;
  const balances = [{ userId: 'p0', net: 1600 }];
  for (let i = 1; i < n; i++) balances.push({ userId: `p${i}`, net: -100 });
  assert.equal(balances.reduce((a, b) => a + b.net, 0), 0);
  const payments = simplifyDebts(balances);
  assert.ok(payments.length > 0 && payments.length <= n - 1);
  assertSettles(balances, payments);
});

test('money formatting and parsing avoid floating point', () => {
  assert.equal(formatINR(23133817), '₹2,31,338.17');
  assert.equal(formatINR(-5), '-₹0.05');
  assert.equal(parseRupees('1,200.5'), 120050);
  assert.equal(parseRupees('0.29'), 29);
  assert.equal(parseRupees('abc'), null);
});

test('receipt total mismatch is flagged', () => {
  const receipt = normaliseReceipt({ merchant: 'X', date: '', items: [{ name: 'Tea', quantity: 1, unitPrice: 20, lineTotal: 20 }], subtotal: 40, tax: 0, total: 45 });
  assert.ok(receipt.warnings.some((w) => /subtotal/.test(w)));
  assert.ok(receipt.warnings.some((w) => /total printed/.test(w)));
});
