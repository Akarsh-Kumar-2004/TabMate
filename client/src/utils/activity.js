import { formatINR } from './format.js';

export function activityText({ action, metadata: m = {} }) {
  const money = m.amount != null ? formatINR(m.amount) : '';
  const text = {
    GROUP_CREATED: `created the group ${m.name}`,
    MEMBER_ADDED: `added ${m.name}`,
    MEMBER_REMOVED: `removed ${m.name}`,
    MEMBER_LEFT: 'left the group',
    EXPENSE_CREATED: `added “${m.title}” (${money})`,
    EXPENSE_UPDATED: m.previousAmount !== m.amount ? `changed “${m.title}” from ${formatINR(m.previousAmount)} to ${money}` : `edited “${m.title}”`,
    EXPENSE_DELETED: `deleted “${m.title}” (${money})`,
    ITEMS_REASSIGNED: `changed who had what on “${m.title}”`,
    RECEIPT_SCANNED: `scanned a receipt for “${m.title}”${m.demo ? ' (demo data)' : ''}`,
    SETTLEMENT_RECORDED: `recorded that ${m.from} paid ${m.to} ${money}`,
    SETTLEMENT_CANCELLED: `cancelled a payment of ${money}`,
  };
  return text[action] || action.toLowerCase().replace(/_/g, ' ');
}
