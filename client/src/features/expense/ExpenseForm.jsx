import { useEffect, useMemo, useState } from 'react';
import { Mic, Paperclip, Plus, Send, Square, Trash2 } from 'lucide-react';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAssistant, useAssistantDraft } from '../assistant/AssistantContext.jsx';
import { useSpeech } from '../assistant/useSpeech.js';
import { Spinner } from '../../components/ui.jsx';
import { CATEGORIES, dateInput, formatINR, newId, toPaise, toRupees } from '../../utils/format.js';

const SPLITS = [['EQUAL', 'Equally'], ['CUSTOM', 'Amounts'], ['PERCENTAGE', 'Percent'], ['ITEMIZED', 'By item']];
const EXTRAS = [['taxAmount', 'Tax'], ['serviceCharge', 'Service charge'], ['tipAmount', 'Tip'], ['discountAmount', 'Discount']];

const blankItem = () => ({ key: newId(), name: '', quantity: '1', price: '', assigned: [] });

function toItemState(i) {
  const quantity = i.quantity || 1;
  const unit = i.unitPrice ?? (i.totalPrice ? Math.round(i.totalPrice / quantity) : 0);
  return {
    key: newId(),
    id: i.id || i._id,
    name: i.name || '',
    quantity: String(quantity),
    price: toRupees(unit),
    // A printed line total can differ from quantity × unit price by rounding. Keep it until edited.
    fixedTotal: i.totalPrice,
    assigned: i.assignedMembers || [],
    uncertain: i.uncertain,
  };
}

function lineTotal(item) {
  if (item.fixedTotal) return item.fixedTotal;
  const unit = toPaise(item.price);
  const quantity = Number(item.quantity);
  return unit && quantity > 0 ? Math.round(unit * quantity) : 0;
}

/** "Tell TabMate who had what": the same assistant as everywhere else, pointed at this bill. */
function AssignBar() {
  const { send, busy } = useAssistant();
  const [text, setText] = useState('');
  const speech = useSpeech(send);
  const submit = () => {
    send(text);
    setText('');
  };
  return (
    <div className="rounded-2xl border border-accent/50 bg-accent-soft/40 p-3">
      <label htmlFor="assign" className="mb-2 block text-sm font-semibold">Say or type who had what</label>
      <div className="flex gap-2">
        <input
          id="assign"
          className="input"
          value={speech.listening ? speech.interim : text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
          placeholder={speech.listening ? 'Listening…' : 'I had the pizza. Rahul had pasta.'}
        />
        <button type="button" onClick={speech.toggle} aria-label={speech.listening ? 'Stop listening' : 'Speak item assignments'} className={`btn w-11 shrink-0 px-0 ${speech.listening ? 'animate-pulse bg-owe text-white' : 'bg-raised'}`}>
          {speech.listening ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
        </button>
        <button type="button" onClick={submit} disabled={busy || !text.trim()} aria-label="Assign" className="btn-primary w-11 shrink-0 px-0"><Send className="h-5 w-5" /></button>
      </div>
      {speech.error && <p role="alert" className="mt-2 text-sm text-warn">{speech.error}</p>}
    </div>
  );
}

function MemberChips({ members, selected, onChange, label }) {
  const all = selected.length === members.length;
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      <button type="button" className={`chip ${all ? 'chip-on' : ''}`} aria-pressed={all} onClick={() => onChange(all ? [] : members.map((m) => m.id))}>Everyone</button>
      {members.map((m) => {
        const on = selected.includes(m.id);
        return (
          <button type="button" key={m.id} className={`chip ${on ? 'chip-on' : ''}`} aria-pressed={on} onClick={() => onChange(on ? selected.filter((id) => id !== m.id) : [...selected, m.id])}>
            {m.name}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The one editor for creating, editing and reviewing scanned expenses.
 * `initial` uses the API's shape (paise). `onSubmit(payload)` does the saving.
 */
export default function ExpenseForm({ group, initial = {}, submitLabel, onSubmit, printedTotal, allowAttachment }) {
  const { user } = useAuth();
  const toast = useToast();
  const members = group.members;
  const ids = members.map((m) => m.id);
  const shares = Object.fromEntries((initial.participants || []).map((p) => [p.userId, p]));

  const [title, setTitle] = useState(initial.title || '');
  const [amount, setAmount] = useState(toRupees(initial.totalAmount));
  const [paidBy, setPaidBy] = useState(initial.paidBy || user.id);
  const [date, setDate] = useState(dateInput(initial.date || new Date()));
  const [category, setCategory] = useState(initial.category || 'Other');
  const [description, setDescription] = useState(initial.description || '');
  const [splitType, setSplitType] = useState(initial.splitType || 'EQUAL');
  const [selected, setSelected] = useState(initial.participants?.length ? initial.participants.map((p) => p.userId) : ids);
  const [custom, setCustom] = useState(() => Object.fromEntries(ids.map((id) => [id, initial.splitType === 'CUSTOM' ? toRupees(shares[id]?.amount) : ''])));
  const [percent, setPercent] = useState(() => Object.fromEntries(ids.map((id) => [id, shares[id]?.percentage ? String(shares[id].percentage) : ''])));
  const [items, setItems] = useState(() => (initial.items?.length ? initial.items.map(toItemState) : [blankItem()]));
  const [extras, setExtras] = useState(() => Object.fromEntries(EXTRAS.map(([k]) => [k, toRupees(initial[k])])));
  const [file, setFile] = useState(null);
  const [requestId] = useState(() => initial.clientRequestId || newId());
  const [preview, setPreview] = useState({ key: '', data: null, error: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const itemized = splitType === 'ITEMIZED';
  const namedItems = items.filter((i) => i.name.trim() || i.price);

  useAssistantDraft(
    itemized
      ? {
          groupId: group.id,
          items: namedItems,
          apply: (assignments) =>
            setItems((list) => {
              const keys = list.filter((i) => i.name.trim() || i.price).map((i) => i.key);
              return list.map((item) => {
                const match = assignments.find((a) => keys[a.index] === item.key);
                return match ? { ...item, assigned: match.memberIds } : item;
              });
            }),
        }
      : null
  );

  const split = useMemo(() => {
    if (itemized) {
      return {
        splitType,
        items: namedItems.map((i) => ({
          ...(i.id && { id: i.id }),
          name: i.name.trim(),
          quantity: Number(i.quantity) || 0,
          unitPrice: toPaise(i.price) ?? 0,
          totalPrice: lineTotal(i) || undefined,
          assignedMembers: i.assigned,
        })),
        ...Object.fromEntries(EXTRAS.map(([k]) => [k, toPaise(extras[k]) ?? 0])),
      };
    }
    const participants = ids
      .filter((id) => selected.includes(id))
      .map((userId) => ({
        userId,
        ...(splitType === 'CUSTOM' && { amount: toPaise(custom[userId]) ?? 0 }),
        ...(splitType === 'PERCENTAGE' && { percentage: Number(percent[userId]) || 0 }),
      }));
    return { splitType, totalAmount: toPaise(amount) ?? 0, participants };
  }, [splitType, items, extras, amount, selected, custom, percent]); // eslint-disable-line react-hooks/exhaustive-deps

  // The server does the arithmetic; this asks it what everyone will owe before anything is saved.
  const splitKey = JSON.stringify(split);
  const ready = itemized ? split.items.length > 0 : split.totalAmount > 0;
  useEffect(() => {
    if (!ready) return;
    let live = true;
    const timer = setTimeout(() => {
      api.post(`/groups/${group.id}/expenses/preview`, JSON.parse(splitKey))
        .then((data) => live && setPreview({ key: splitKey, data, error: '' }))
        .catch((e) => live && setPreview({ key: splitKey, data: null, error: e.message }));
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [splitKey, ready, group.id]);

  const current = ready && preview.key === splitKey;
  const setItem = (key, changes) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...changes, uncertain: false } : i)));
  const name = (id) => members.find((m) => m.id === id)?.name || 'Former member';
  const itemsTotal = namedItems.reduce((a, i) => a + lineTotal(i), 0);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) return setError('Give the expense a title.');
    if (!current || !preview.data) return setError(preview.error || 'Finish the split first.');
    setBusy(true);
    try {
      let { receiptId } = initial;
      if (file) {
        const body = new FormData();
        body.append('groupId', group.id);
        body.append('receipt', file);
        receiptId = (await api.post('/receipts/attach', body)).receiptId;
      }
      await onSubmit({
        ...split,
        title: title.trim(),
        description,
        category,
        date: new Date(`${date}T12:00:00`).toISOString(),
        paidBy,
        ...(receiptId && { receiptId }),
        clientRequestId: requestId,
      });
    } catch (err) {
      setError(err.message);
      toast.error(err.message);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div className="card space-y-4 p-4">
        <div>
          <label className="label" htmlFor="title">Title</label>
          <input id="title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dinner" maxLength={100} />
        </div>
        {!itemized && (
          <div>
            <label className="label" htmlFor="amount">Amount (₹)</label>
            <input id="amount" className="input text-2xl font-bold" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="paidBy">Paid by</label>
            <select id="paidBy" className="input" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === user.id ? ' (Me)' : ''}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="date">Date</label>
            <input id="date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="category">Category</label>
          <select id="category" className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="description">Description (optional)</label>
          <input id="description" className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
        </div>
        {allowAttachment && (
          <label className="btn-soft w-full cursor-pointer">
            <Paperclip className="h-4 w-4" />
            <span className="truncate">{file ? file.name : 'Attach a receipt photo'}</span>
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => setFile(e.target.files[0] || null)} />
          </label>
        )}
      </div>

      <div>
        <h2 className="mb-2 text-lg font-medium">Split</h2>
        <div role="radiogroup" aria-label="Split method" className="grid grid-cols-4 overflow-hidden rounded-2xl border border-ink/80">
          {SPLITS.map(([key, label]) => (
            <button type="button" key={key} role="radio" aria-checked={splitType === key} onClick={() => setSplitType(key)}
              className={`min-h-12 border-r border-ink/80 text-sm font-medium last:border-r-0 ${splitType === key ? 'bg-ink/85 text-bg' : 'hover:bg-raised'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {!itemized && (
        <ul className="space-y-2">
          {members.map((m) => {
            const on = selected.includes(m.id);
            return (
              <li key={m.id} className="card flex min-h-16 items-center gap-3 px-4 py-2">
                <label className="flex flex-1 items-center gap-3">
                  <input type="checkbox" className="h-5 w-5 accent-[rgb(var(--accent))]" checked={on} onChange={() => setSelected(on ? selected.filter((id) => id !== m.id) : [...selected, m.id])} />
                  <span className="font-medium">{m.name}</span>
                </label>
                {on && splitType === 'CUSTOM' && (
                  <input className="input w-28 text-right" inputMode="decimal" placeholder="₹0" aria-label={`Amount for ${m.name}`} value={custom[m.id]} onChange={(e) => setCustom({ ...custom, [m.id]: e.target.value })} />
                )}
                {on && splitType === 'PERCENTAGE' && (
                  <span className="flex items-center gap-1">
                    <input className="input w-20 text-right" inputMode="decimal" placeholder="0" aria-label={`Percentage for ${m.name}`} value={percent[m.id]} onChange={(e) => setPercent({ ...percent, [m.id]: e.target.value })} /> %
                  </span>
                )}
                {on && splitType === 'EQUAL' && current && preview.data && <span className="tabular-nums text-muted">{formatINR(preview.data.shares.find((s) => s.userId === m.id)?.amount)}</span>}
              </li>
            );
          })}
        </ul>
      )}

      {itemized && (
        <div className="space-y-3">
          {namedItems.length > 0 && <AssignBar />}
          {items.map((item, index) => (
            <fieldset key={item.key} className={`card space-y-3 p-4 ${item.uncertain ? 'ring-2 ring-warn' : ''}`}>
              <legend className="sr-only">Item {index + 1}</legend>
              {item.uncertain && <p className="text-sm font-medium text-warn">Hard to read: check this item.</p>}
              <div className="flex gap-2">
                <input className="input" placeholder="Item name" aria-label={`Name of item ${index + 1}`} value={item.name} onChange={(e) => setItem(item.key, { name: e.target.value })} maxLength={100} />
                <button type="button" className="icon-btn text-muted" aria-label={`Remove ${item.name || `item ${index + 1}`}`} onClick={() => setItems(items.length > 1 ? items.filter((i) => i.key !== item.key) : [blankItem()])}>
                  <Trash2 className="h-5 w-5" />
                </button>
              </div>
              <div className="grid grid-cols-[1fr_1.4fr_1.4fr] items-end gap-2">
                <label className="text-xs text-muted">Qty
                  <input className="input mt-1" inputMode="decimal" value={item.quantity} onChange={(e) => setItem(item.key, { quantity: e.target.value, fixedTotal: undefined })} />
                </label>
                <label className="text-xs text-muted">Unit price (₹)
                  <input className="input mt-1" inputMode="decimal" placeholder="0" value={item.price} onChange={(e) => setItem(item.key, { price: e.target.value, fixedTotal: undefined })} />
                </label>
                <p className="pb-2.5 text-right text-lg font-semibold tabular-nums">{formatINR(lineTotal(item))}</p>
              </div>
              <MemberChips members={members} selected={item.assigned} onChange={(assigned) => setItem(item.key, { assigned })} label={`Who had ${item.name || `item ${index + 1}`}`} />
              {item.assigned.length > 1 && lineTotal(item) > 0 && <p className="text-sm text-muted">Shared {item.assigned.length} ways, about {formatINR(Math.round(lineTotal(item) / item.assigned.length))} each</p>}
              {!item.assigned.length && item.name && <p className="text-sm text-warn">Nobody is assigned yet.</p>}
            </fieldset>
          ))}
          <button type="button" className="btn-soft w-full" onClick={() => setItems([...items, blankItem()])}><Plus className="h-4 w-4" /> Add item</button>
          <div className="card grid grid-cols-2 gap-3 p-4">
            {EXTRAS.map(([key, label]) => (
              <label key={key} className="text-sm text-muted">{label} (₹)
                <input className="input mt-1" inputMode="decimal" placeholder="0" value={extras[key]} onChange={(e) => setExtras({ ...extras, [key]: e.target.value })} />
              </label>
            ))}
            <p className="col-span-2 text-sm text-muted">These are shared in proportion to what each person’s items cost.</p>
          </div>
        </div>
      )}

      <section aria-live="polite" className="card p-4">
        <h2 className="mb-2 font-semibold">Review</h2>
        {itemized && <p className="mb-2 text-sm text-muted">Items {formatINR(itemsTotal)}</p>}
        {!ready && <p className="text-muted">{itemized ? 'Add an item with a price to see who owes what.' : 'Enter an amount to see who owes what.'}</p>}
        {ready && !current && <Spinner label="Calculating" />}
        {current && preview.error && <p className="text-warn">{preview.error}</p>}
        {current && preview.data && (
          <>
            <ul className="divide-y divide-line">
              {(preview.data.breakdown || preview.data.shares).map((s) => (
                <li key={s.userId} className="py-2">
                  <div className="flex justify-between font-medium"><span>{name(s.userId)}</span><span className="tabular-nums">{formatINR(s.amount)}</span></div>
                  {s.itemsSubtotal !== undefined && s.itemsSubtotal !== s.amount && (
                    <p className="text-xs text-muted">
                      Items {formatINR(s.itemsSubtotal)}
                      {s.tax > 0 && ` + tax ${formatINR(s.tax)}`}
                      {s.serviceCharge > 0 && ` + service ${formatINR(s.serviceCharge)}`}
                      {s.tip > 0 && ` + tip ${formatINR(s.tip)}`}
                      {s.discount > 0 && ` − discount ${formatINR(s.discount)}`}
                      {s.rounding !== 0 && ` (rounding ${formatINR(s.rounding)})`}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-1 flex justify-between border-t border-ink/40 pt-2 text-lg font-bold"><span>Total</span><span className="tabular-nums">{formatINR(preview.data.total)}</span></div>
            {printedTotal > 0 && printedTotal !== preview.data.total && (
              <p role="alert" className="mt-2 text-sm font-medium text-warn">
                The bill says {formatINR(printedTotal)}, which is {formatINR(Math.abs(printedTotal - preview.data.total))} {printedTotal > preview.data.total ? 'more' : 'less'} than this. Check for a missing or wrong item.
              </p>
            )}
          </>
        )}
      </section>

      {error && <p role="alert" className="text-owe">{error}</p>}
      <button className="btn-primary w-full text-base" disabled={busy}>{busy && <Spinner />} {submitLabel}</button>
    </form>
  );
}
