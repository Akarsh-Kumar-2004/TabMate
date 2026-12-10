// Turns net balances into the fewest possible payments.
//
// With n people who have a non-zero balance, settling takes n - k payments, where k is
// the number of disjoint groups whose balances each sum to zero. So the minimum is found
// by maximising k (bitmask DP, exact up to EXACT_LIMIT people), then matching the largest
// debtor with the largest creditor inside each group. Bigger groups use the greedy match
// directly, which needs at most n - 1 payments.

const EXACT_LIMIT = 16;

function greedy(entries) {
  const byAmount = (a, b) => b.amount - a.amount || a.userId.localeCompare(b.userId);
  const creditors = entries.filter((e) => e.net > 0).map((e) => ({ userId: e.userId, amount: e.net }));
  const debtors = entries.filter((e) => e.net < 0).map((e) => ({ userId: e.userId, amount: -e.net }));
  const payments = [];
  while (creditors.length && debtors.length) {
    creditors.sort(byAmount);
    debtors.sort(byAmount);
    const creditor = creditors[0];
    const debtor = debtors[0];
    const amount = Math.min(creditor.amount, debtor.amount);
    payments.push({ from: debtor.userId, to: creditor.userId, amount });
    creditor.amount -= amount;
    debtor.amount -= amount;
    if (!creditor.amount) creditors.shift();
    if (!debtor.amount) debtors.shift();
  }
  return payments;
}

function zeroSumGroups(entries) {
  const n = entries.length;
  const size = 1 << n;
  const sums = new Array(size).fill(0);
  const best = new Int8Array(size); // most zero-sum groups completed within this subset
  const pick = new Int8Array(size); // element removed to reach the best predecessor
  for (let mask = 1; mask < size; mask++) {
    const low = 31 - Math.clz32(mask & -mask);
    sums[mask] = sums[mask & (mask - 1)] + entries[low].net;
    let top = -1;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i) && best[mask ^ (1 << i)] > top) {
        top = best[mask ^ (1 << i)];
        pick[mask] = i;
      }
    }
    best[mask] = top + (sums[mask] === 0 ? 1 : 0);
  }
  // Walk back along the best path, cutting a group every time the running sum returns to zero.
  const groups = [];
  let current = [];
  for (let mask = size - 1; mask; ) {
    const i = pick[mask];
    current.push(entries[i]);
    mask ^= 1 << i;
    if (sums[mask] === 0) {
      groups.push(current);
      current = [];
    }
  }
  return groups;
}

/** @param {{userId: string, net: number}[]} balances positive = should receive */
export function simplifyDebts(balances) {
  const total = balances.reduce((a, b) => a + b.net, 0);
  if (total !== 0) throw new Error(`Balances must sum to zero, got ${total}`);
  const open = balances.filter((b) => b.net !== 0).sort((a, b) => a.userId.localeCompare(b.userId));
  if (!open.length) return [];
  if (open.length > EXACT_LIMIT) return greedy(open);
  return zeroSumGroups(open).flatMap(greedy);
}
