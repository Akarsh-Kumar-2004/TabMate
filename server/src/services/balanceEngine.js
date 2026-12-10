// Balances are always derived from expenses and completed settlements, never stored.
// Sign convention: net > 0 means the member should receive money, net < 0 means they owe.

export function computeBalances(memberIds, expenses, settlements) {
  const rows = new Map();
  const row = (id) => {
    const key = String(id);
    if (!rows.has(key)) rows.set(key, { userId: key, paid: 0, share: 0, settlementsSent: 0, settlementsReceived: 0 });
    return rows.get(key);
  };
  memberIds.forEach(row);
  for (const expense of expenses) {
    row(expense.paidBy).paid += expense.totalAmount;
    for (const p of expense.participants) row(p.userId).share += p.amount;
  }
  for (const s of settlements) {
    if (s.status !== 'COMPLETED') continue;
    row(s.paidBy).settlementsSent += s.amount;
    row(s.paidTo).settlementsReceived += s.amount;
  }
  return [...rows.values()].map((r) => {
    const net = r.paid - r.share + r.settlementsSent - r.settlementsReceived;
    return { ...r, net, owes: Math.max(0, -net), isOwed: Math.max(0, net) };
  });
}
