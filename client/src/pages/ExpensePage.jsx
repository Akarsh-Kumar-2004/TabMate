import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Pencil, Trash2 } from 'lucide-react';
import api from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useData } from '../context/DataContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import ReceiptImage from '../components/ReceiptImage.jsx';
import { Avatar, ConfirmDialog, ErrorState, ListSkeleton, PageHeader } from '../components/ui.jsx';
import { CATEGORY_EMOJI, formatINR, longDate } from '../utils/format.js';

const SPLIT_LABEL = { EQUAL: 'Split equally', CUSTOM: 'Split by amounts', PERCENTAGE: 'Split by percentage', ITEMIZED: 'Split by item' };

export default function ExpensePage() {
  const { expenseId } = useParams();
  const query = useApi(`/expenses/${expenseId}`);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const { refresh } = useData();
  const toast = useToast();

  if (query.loading) return <ListSkeleton />;
  if (query.error) return <ErrorState error={query.error} onRetry={query.reload} />;
  const { expense: e, breakdown } = query.data;
  const groupPath = `/groups/${e.groupId._id}`;

  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/expenses/${e._id}`);
      toast.success('Expense deleted');
      navigate(groupPath, { replace: true });
      refresh();
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
      setConfirming(false);
    }
  };

  const extras = [['Tax', e.taxAmount], ['Service charge', e.serviceCharge], ['Tip', e.tipAmount], ['Discount', -e.discountAmount]].filter(([, v]) => v);

  return (
    <>
      <PageHeader back={groupPath} title="">
        <Link to={`/expenses/${e._id}/edit`} className="icon-btn" aria-label="Edit expense"><Pencil className="h-5 w-5" /></Link>
        <button className="icon-btn text-owe" aria-label="Delete expense" onClick={() => setConfirming(true)}><Trash2 className="h-5 w-5" /></button>
      </PageHeader>

      <div className="text-center">
        <span aria-hidden className="text-6xl">{CATEGORY_EMOJI[e.category]}</span>
        <h1 className="mt-3 text-2xl font-semibold">{e.title}</h1>
        <p className="mt-2 text-4xl font-bold tabular-nums">{formatINR(e.totalAmount)}</p>
        <p className="mt-2 text-muted">Paid by <b>{e.paidBy.name}</b> on {longDate(e.date)}</p>
        <p className="text-sm text-muted"><Link to={groupPath} className="text-accent">{e.groupId.name}</Link> · {e.category} · {SPLIT_LABEL[e.splitType]}</p>
        {e.description && <p className="mt-2">{e.description}</p>}
      </div>

      <h2 className="mb-3 mt-8 text-lg font-medium">Who owes what</h2>
      <ul className="space-y-3">
        {e.participants.map((p) => {
          const detail = breakdown?.find((b) => b.userId === p.userId._id);
          return (
            <li key={p.userId._id} className="card flex items-center gap-4 px-4 py-3">
              <Avatar user={p.userId} size="h-10 w-10" />
              <span className="flex-1">
                <span className="block font-medium">{p.userId.name}</span>
                {detail && detail.itemsSubtotal !== detail.amount && <span className="block text-xs text-muted">Items {formatINR(detail.itemsSubtotal)}, charges {formatINR(detail.amount - detail.itemsSubtotal)}</span>}
                {p.percentage != null && <span className="block text-xs text-muted">{p.percentage}%</span>}
              </span>
              <span className="font-semibold tabular-nums">{formatINR(p.amount)}</span>
            </li>
          );
        })}
      </ul>

      {e.items.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-medium">Items</h2>
          <ul className="card divide-y divide-line px-4">
            {e.items.map((i) => (
              <li key={i._id} className="flex justify-between gap-4 py-3">
                <span>
                  <span className="block font-medium">{i.name}{i.quantity !== 1 && ` × ${i.quantity}`}</span>
                  <span className="block text-sm text-muted">{i.assignedMembers.map((m) => m.name).join(', ')}</span>
                </span>
                <span className="tabular-nums">{formatINR(i.totalPrice)}</span>
              </li>
            ))}
            {extras.map(([label, value]) => (
              <li key={label} className="flex justify-between py-2 text-sm text-muted"><span>{label}</span><span className="tabular-nums">{formatINR(value)}</span></li>
            ))}
          </ul>
        </>
      )}

      {e.receipt?.receiptId && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-medium">Receipt</h2>
          <ReceiptImage id={e.receipt.receiptId} alt={`Receipt for ${e.title}`} className="max-h-[480px] min-h-40 w-full rounded-2xl object-contain" />
        </>
      )}

      {confirming && <ConfirmDialog danger busy={busy} title="Delete expense" message={`Delete “${e.title}” (${formatINR(e.totalAmount)})? Balances will be recalculated. This cannot be undone.`} confirmLabel="Delete" onConfirm={remove} onClose={() => setConfirming(false)} />}
    </>
  );
}
