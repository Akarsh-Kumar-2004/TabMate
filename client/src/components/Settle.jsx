import { useState } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useData } from '../context/DataContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { formatINR, newId, shortDate, toPaise, toRupees } from '../utils/format.js';
import { Avatar, Modal, Spinner } from './ui.jsx';

function PayModal({ groupId, payment, onClose }) {
  const [amount, setAmount] = useState(toRupees(payment.amount));
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [requestId] = useState(newId);
  const { refresh } = useData();
  const toast = useToast();

  const submit = async (e) => {
    e.preventDefault();
    const paise = toPaise(amount);
    if (!paise) return setError('Enter an amount greater than zero.');
    setBusy(true);
    try {
      await api.post(`/groups/${groupId}/settlements`, { paidBy: payment.from, paidTo: payment.to, amount: paise, note, clientRequestId: requestId });
      toast.success('Payment recorded');
      refresh();
      onClose();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title="Mark as paid" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="text-muted">
          Record that <b className="text-ink">{payment.fromUser.name}</b> paid <b className="text-ink">{payment.toUser.name}</b>. TabMate does not move any money.
        </p>
        <div>
          <label className="label" htmlFor="pay-amount">Amount (₹)</label>
          <input id="pay-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
        </div>
        <div>
          <label className="label" htmlFor="pay-note">Note (optional)</label>
          <input id="pay-note" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="UPI, cash…" maxLength={200} />
        </div>
        {error && <p role="alert" className="text-sm text-owe">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner />} Mark as paid</button>
      </form>
    </Modal>
  );
}

/** Suggested payments. Only the two people involved get the button. */
export function SuggestedPayments({ payments }) {
  const { user } = useAuth();
  const [paying, setPaying] = useState(null);
  return (
    <>
      <ul className="space-y-3">
        {payments.map((p) => {
          const mine = p.from === user.id || p.to === user.id;
          return (
            <li key={`${p.groupId}-${p.from}-${p.to}`} className="card flex flex-wrap items-center gap-3 px-4 py-3.5">
              <Avatar user={p.fromUser} size="h-10 w-10" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {p.from === user.id ? 'You' : p.fromUser.name} {p.from === user.id ? 'pay' : 'pays'} {p.to === user.id ? 'you' : p.toUser.name}
                </p>
                <p className="text-sm text-muted">
                  <span className={`font-semibold tabular-nums ${p.to === user.id ? 'text-owed' : p.from === user.id ? 'text-owe' : ''}`}>{formatINR(p.amount)}</span>
                  {p.groupName && ` · ${p.groupName}`}
                </p>
              </div>
              {mine && <button className="btn-soft" onClick={() => setPaying(p)}>Mark as paid</button>}
            </li>
          );
        })}
      </ul>
      {paying && <PayModal groupId={paying.groupId} payment={paying} onClose={() => setPaying(null)} />}
    </>
  );
}

export function PaymentHistory({ settlements, showGroup }) {
  const { user } = useAuth();
  const { refresh } = useData();
  const toast = useToast();
  const [busy, setBusy] = useState(null);

  const setStatus = async (s, status) => {
    setBusy(s._id);
    try {
      await api.patch(`/settlements/${s._id}`, { status });
      toast.success(status === 'COMPLETED' ? 'Payment recorded' : 'Payment cancelled');
      refresh();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <ul className="space-y-3">
      {settlements.map((s) => {
        const mine = [s.paidBy._id, s.paidTo._id].includes(user.id);
        return (
          <li key={s._id} className="card px-4 py-3.5">
            <div className="flex items-center justify-between gap-3">
              <p className={s.status === 'CANCELLED' ? 'text-muted line-through' : 'font-medium'}>{s.paidBy.name} → {s.paidTo.name}</p>
              <p className="font-semibold tabular-nums">{formatINR(s.amount)}</p>
            </div>
            <p className="text-sm text-muted">
              {{ COMPLETED: 'Paid', PENDING: 'Pending', CANCELLED: 'Cancelled' }[s.status]} · {shortDate(s.settledAt || s.createdAt)}
              {showGroup && s.groupId && ` · ${s.groupId.name}`}
              {s.note && ` · ${s.note}`}
            </p>
            {mine && s.status === 'PENDING' && (
              <div className="mt-2 flex gap-2">
                <button className="btn-primary" disabled={busy === s._id} onClick={() => setStatus(s, 'COMPLETED')}>Mark as paid</button>
                <button className="btn-soft" disabled={busy === s._id} onClick={() => setStatus(s, 'CANCELLED')}>Cancel</button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
