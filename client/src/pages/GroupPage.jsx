import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ChevronRight, LogOut, Pencil, ScanLine, Search } from 'lucide-react';
import api from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useData } from '../context/DataContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import GroupFormModal from '../components/GroupFormModal.jsx';
import MemberSearch from '../components/MemberSearch.jsx';
import ReceiptImage from '../components/ReceiptImage.jsx';
import { PaymentHistory, SuggestedPayments } from '../components/Settle.jsx';
import { Avatar, Balance, ConfirmDialog, Empty, ErrorState, Fab, GroupIcon, ListSkeleton, PageHeader, Segmented } from '../components/ui.jsx';
import { activityText } from '../utils/activity.js';
import { CATEGORY_EMOJI, formatINR, longDate } from '../utils/format.js';

const TABS = [['expenses', 'Expenses'], ['balances', 'Balances'], ['settlements', 'Settle up'], ['photos', 'Photos'], ['members', 'Members'], ['activity', 'Activity']];

function Loader({ query, children }) {
  if (query.loading) return <ListSkeleton />;
  if (query.error) return <ErrorState error={query.error} onRetry={query.reload} />;
  return children(query.data);
}

function Expenses({ groupId, searching }) {
  const { user } = useAuth();
  const query = useApi(`/groups/${groupId}/expenses`);
  const [search, setSearch] = useState('');
  return (
    <Loader query={query}>
      {(data) => {
        const q = search.trim().toLowerCase();
        const list = data.expenses.filter((e) => !q || `${e.title} ${e.category} ${e.paidBy.name}`.toLowerCase().includes(q));
        const days = Map.groupBy ? Map.groupBy(list, (e) => longDate(e.date)) : list.reduce((m, e) => m.set(longDate(e.date), [...(m.get(longDate(e.date)) || []), e]), new Map());
        return (
          <>
            <dl className="grid grid-cols-2 py-2 text-center">
              <div><dt className="text-sm text-muted">My expenses</dt><dd className="mt-1 text-2xl font-bold tabular-nums">{formatINR(data.myExpenses)}</dd></div>
              <div><dt className="text-sm text-muted">Total expenses</dt><dd className="mt-1 text-2xl font-bold tabular-nums">{formatINR(data.totalExpenses)}</dd></div>
            </dl>
            {searching && <input className="input mt-3" autoFocus placeholder="Search expenses" aria-label="Search expenses" value={search} onChange={(e) => setSearch(e.target.value)} />}
            {!data.expenses.length && <div className="mt-5"><Empty emoji="🧾" title="No expenses yet" text="Add the first one with the button below, or tell the assistant." /></div>}
            {data.expenses.length > 0 && !list.length && <p className="mt-6 text-center text-muted">Nothing matches “{search}”.</p>}
            {[...days].map(([day, expenses]) => (
              <section key={day} className="mt-6">
                <h2 className="mb-3 text-lg font-medium">{day}</h2>
                <ul className="space-y-3">
                  {expenses.map((e) => (
                    <li key={e._id}>
                      <Link to={`/expenses/${e._id}`} className="row">
                        <span aria-hidden className="text-3xl">{CATEGORY_EMOJI[e.category]}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-lg font-medium">{e.title}</span>
                          <span className="block text-sm text-muted">Paid by <b className="font-semibold">{e.paidBy.name}{e.paidBy._id === user.id && ' (Me)'}</b></span>
                        </span>
                        <span className="text-lg font-semibold tabular-nums">{formatINR(e.totalAmount)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        );
      }}
    </Loader>
  );
}

function Balances({ groupId, onShowAll }) {
  const { user } = useAuth();
  const query = useApi(`/groups/${groupId}/balances`);
  const [expanded, setExpanded] = useState(null);
  return (
    <Loader query={query}>
      {(data) => {
        const mine = data.balances.find((b) => b.userId === user.id);
        const myPayments = data.suggestions.filter((s) => s.from === user.id || s.to === user.id);
        const others = myPayments.map((p) => (p.from === user.id ? p.toUser.name : p.fromUser.name));
        // The signed-in person goes first.
        const rows = [...data.balances].sort((a, b) => (b.userId === user.id) - (a.userId === user.id));
        return (
          <div className="space-y-3">
            <button className="row" onClick={onShowAll}>
              <span aria-hidden className="text-4xl">{mine.net ? '💸' : '🎉'}</span>
              <span className="flex-1">
                <span className="block text-lg font-medium">{mine.net < 0 ? `You owe ${formatINR(-mine.net)}` : mine.net > 0 ? `You are owed ${formatINR(mine.net)}` : "You're settled up"}</span>
                {others.length > 0 && <span className="block text-sm text-muted">{mine.net < 0 ? 'To' : 'By'} {others.join(', ')}</span>}
              </span>
              <ChevronRight className="h-5 w-5 text-muted" />
            </button>
            <button className="card w-full py-4 font-medium text-accent hover:bg-raised" onClick={onShowAll}>View all suggested reimbursements</button>
            <h2 className="pt-3 text-lg font-medium">Balances</h2>
            <ul className="space-y-3">
              {rows.map((b) => (
                <li key={b.userId} className="card">
                  <button className="flex w-full items-center gap-4 px-4 py-3.5 text-left" onClick={() => setExpanded(expanded === b.userId ? null : b.userId)} aria-expanded={expanded === b.userId}>
                    <Avatar user={b.user} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-lg font-medium">{b.user.name}</span>
                      {(b.userId === user.id || !b.isMember) && <span className="block text-sm text-muted">{b.userId === user.id ? 'Me' : 'Left the group'}</span>}
                    </span>
                    <Balance value={b.net} className="text-lg" />
                  </button>
                  {expanded === b.userId && (
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line px-4 py-3 text-sm">
                      {[['Total paid', b.paid], ['Share of expenses', b.share], ['Owes', b.owes], ['To receive', b.isOwed]].map(([label, value]) => (
                        <div key={label} className="flex justify-between"><dt className="text-muted">{label}</dt><dd className="tabular-nums">{formatINR(value)}</dd></div>
                      ))}
                    </dl>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      }}
    </Loader>
  );
}

function Settlements({ groupId }) {
  const balances = useApi(`/groups/${groupId}/balances`);
  const history = useApi(`/groups/${groupId}/settlements`);
  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-1 text-lg font-medium">Suggested payments</h2>
        <p className="mb-3 text-sm text-muted">The fewest payments that bring everyone to zero.</p>
        <Loader query={balances}>
          {(data) =>
            data.suggestions.length ? <SuggestedPayments payments={data.suggestions.map((s) => ({ ...s, groupId }))} /> : <Empty emoji="🎉" title="All settled up" text="Nobody owes anything right now." />
          }
        </Loader>
      </section>
      <section>
        <h2 className="mb-3 text-lg font-medium">Payment history</h2>
        <Loader query={history}>
          {(data) => (data.settlements.length ? <PaymentHistory settlements={data.settlements} /> : <p className="text-muted">No payments recorded yet.</p>)}
        </Loader>
      </section>
    </div>
  );
}

function Photos({ groupId }) {
  const query = useApi(`/groups/${groupId}/receipts`);
  return (
    <Loader query={query}>
      {(data) =>
        data.receipts.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {data.receipts.map((r) => (
              <li key={r.id}>
                <Link to={`/expenses/${r.expenseId}`} className="card block overflow-hidden">
                  <ReceiptImage id={r.id} alt={`Receipt${r.merchant ? ` from ${r.merchant}` : ''}`} className="aspect-square w-full object-cover" />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Empty emoji="📷" title="No receipts yet" text="Receipts you scan or attach to expenses show up here." to={`/scan?group=${groupId}`} action="Scan a bill" />
        )
      }
    </Loader>
  );
}

function Members({ group }) {
  const { user } = useAuth();
  const { refresh } = useData();
  const toast = useToast();
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);
  const owner = group.createdBy === user.id;

  const add = async (u) => {
    try {
      await api.post(`/groups/${group.id}/members`, { userId: u.id });
      toast.success(`${u.name} added`);
      refresh();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.delete(`/groups/${group.id}/members/${removing.id}`);
      toast.success(`${removing.name} removed`);
      refresh();
    } catch (e) {
      toast.error(e.message);
    }
    setBusy(false);
    setRemoving(null);
  };

  return (
    <div className="space-y-4">
      <ul className="space-y-3">
        {group.members.map((m) => (
          <li key={m.id} className="card flex items-center gap-4 px-4 py-3.5">
            <Avatar user={m} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{m.name}{m.id === user.id && ' (Me)'}</span>
              <span className="block truncate text-sm text-muted">{m.id === group.createdBy ? 'Owner' : m.email}</span>
            </span>
            {owner && m.id !== user.id && <button className="btn-danger" onClick={() => setRemoving(m)}>Remove</button>}
          </li>
        ))}
      </ul>
      <div className="card p-4"><MemberSearch exclude={group.members.map((m) => m.id)} onPick={add} /></div>
      {removing && <ConfirmDialog danger busy={busy} title="Remove member" message={`Remove ${removing.name} from ${group.name}? This only works if their balance is zero.`} confirmLabel="Remove" onConfirm={remove} onClose={() => setRemoving(null)} />}
    </div>
  );
}

function ActivityFeed({ groupId }) {
  const query = useApi(`/groups/${groupId}/activity`);
  return (
    <Loader query={query}>
      {(data) => (
        <ol className="space-y-3">
          {data.activity.map((a) => {
            const body = (
              <>
                <Avatar user={a.actorId} size="h-9 w-9" />
                <span className="min-w-0 flex-1">
                  <span className="block"><b>{a.actorId?.name}</b> {activityText(a)}</span>
                  <span className="block text-sm text-muted">{new Date(a.createdAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
                </span>
              </>
            );
            const linkable = a.entityType === 'EXPENSE' && a.action !== 'EXPENSE_DELETED';
            return <li key={a._id}>{linkable ? <Link to={`/expenses/${a.entityId}`} className="row">{body}</Link> : <div className="card flex items-center gap-4 px-4 py-3.5">{body}</div>}</li>;
          })}
        </ol>
      )}
    </Loader>
  );
}

export default function GroupPage() {
  const { groupId } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'expenses';
  const setTab = (t) => setParams({ tab: t }, { replace: true });
  const query = useApi(`/groups/${groupId}`);
  const { user } = useAuth();
  const { refresh } = useData();
  const toast = useToast();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [searching, setSearching] = useState(false);

  if (query.loading) return <ListSkeleton />;
  if (query.error) return <ErrorState error={query.error} onRetry={query.reload} />;
  const { group } = query.data;

  const leave = async () => {
    try {
      await api.delete(`/groups/${group.id}/members/${user.id}`);
      toast.success(`You left ${group.name}`);
      navigate('/');
      refresh();
    } catch (e) {
      toast.error(e.message);
      setLeaving(false);
    }
  };

  return (
    <>
      <PageHeader back="/" title="">
        {tab === 'expenses' && <button className="icon-btn" aria-label="Search expenses" aria-pressed={searching} onClick={() => setSearching(!searching)}><Search className="h-5 w-5" /></button>}
        <Link className="icon-btn" to={`/scan?group=${group.id}`} aria-label="Scan a bill for this group"><ScanLine className="h-5 w-5" /></Link>
        <button className="icon-btn" aria-label="Edit group" onClick={() => setEditing(true)}><Pencil className="h-5 w-5" /></button>
        <button className="icon-btn" aria-label="Leave group" onClick={() => setLeaving(true)}><LogOut className="h-5 w-5" /></button>
      </PageHeader>

      <div className="mb-6 flex flex-col items-center text-center">
        <GroupIcon group={group} className="h-24 w-24 text-7xl" />
        <h1 className="mt-3 text-3xl font-semibold">{group.name}</h1>
        {group.description && <p className="mt-1 text-muted">{group.description}</p>}
        <p className="mt-1 text-sm text-muted">{group.members.length} {group.members.length === 1 ? 'member' : 'members'}</p>
      </div>

      <Segmented tabs={TABS} value={tab} onChange={setTab} />
      <div className="mt-4">
        {tab === 'expenses' && <Expenses groupId={groupId} searching={searching} />}
        {tab === 'balances' && <Balances groupId={groupId} onShowAll={() => setTab('settlements')} />}
        {tab === 'settlements' && <Settlements groupId={groupId} />}
        {tab === 'photos' && <Photos groupId={groupId} />}
        {tab === 'members' && <Members group={group} />}
        {tab === 'activity' && <ActivityFeed groupId={groupId} />}
      </div>

      <Fab label="Add expense" to={`/groups/${groupId}/expenses/new`} />
      {editing && <GroupFormModal group={group} onClose={() => setEditing(false)} onSaved={() => setEditing(false)} />}
      {leaving && <ConfirmDialog danger title="Leave group" message={`Leave ${group.name}? You can only leave when your balance is zero.`} confirmLabel="Leave" onConfirm={leave} onClose={() => setLeaving(false)} />}
    </>
  );
}
