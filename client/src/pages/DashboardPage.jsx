import { Link } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Balance, balanceLabel, Empty, ErrorState, GroupIcon, LinkRow, ListSkeleton, PageHeader } from '../components/ui.jsx';
import { CATEGORY_EMOJI, formatINR, shortDate } from '../utils/format.js';

const Stat = ({ label, value, tone = '' }) => (
  <div className="card p-3 sm:p-4">
    <dt className="text-xs text-muted sm:text-sm">{label}</dt>
    <dd className={`mt-1 text-base font-bold tabular-nums sm:text-2xl ${tone}`}>{formatINR(value)}</dd>
  </div>
);

const axis = { fill: 'rgb(var(--muted))', fontSize: 12 };

export default function DashboardPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi('/dashboard');
  if (loading) return <ListSkeleton rows={5} />;
  if (error) return <ErrorState error={error} onRetry={reload} />;

  const maxCategory = data.categories[0]?.amount || 1;
  const hasSpending = data.monthly.some((m) => m.amount);

  return (
    <>
      <PageHeader title={`Hi, ${user.name.split(' ')[0]}`} />

      <div className="card p-5">
        <p className="text-sm text-muted">Net balance · {balanceLabel(data.net)}</p>
        <Balance value={data.net} className="mt-1 block text-4xl" />
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-3">
        <Stat label="You paid" value={data.totalPaid} />
        <Stat label="You owe" value={data.youOwe} tone={data.youOwe ? 'text-owe' : ''} />
        <Stat label="Owed to you" value={data.owedToYou} tone={data.owedToYou ? 'text-owed' : ''} />
      </dl>

      {!data.groups.length && <div className="mt-6"><Empty emoji="📊" title="Nothing to chart yet" text="Create a group and add an expense to see your spending here." to="/" action="Create a group" /></div>}

      {hasSpending && (
        <section className="card mt-6 p-4">
          <h2 className="font-semibold">Your share, last 6 months</h2>
          <div className="mt-3 h-48" role="img" aria-label={`Monthly spending: ${data.monthly.map((m) => `${m.label} ${formatINR(m.amount)}`).join(', ')}`}>
            <ResponsiveContainer>
              <BarChart data={data.monthly} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={axis} />
                <YAxis width={44} tickLine={false} axisLine={false} tick={axis} tickFormatter={(v) => (v >= 100000 ? `${+(v / 100000).toFixed(1)}k` : v / 100)} />
                <Tooltip cursor={{ fill: 'rgb(var(--raised))' }} formatter={(v) => [formatINR(v), 'Your share']} contentStyle={{ background: 'rgb(var(--raised))', border: 'none', borderRadius: 12 }} labelStyle={{ color: 'rgb(var(--ink))' }} itemStyle={{ color: 'rgb(var(--ink))' }} />
                <Bar dataKey="amount" fill="rgb(var(--accent))" radius={[6, 6, 0, 0]} maxBarSize={44} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {data.categories.length > 0 && (
        <section className="card mt-4 p-4">
          <h2 className="mb-3 font-semibold">By category</h2>
          <ul className="space-y-3">
            {data.categories.map((c) => (
              <li key={c.category}>
                <div className="flex justify-between text-sm"><span>{CATEGORY_EMOJI[c.category]} {c.category}</span><span className="tabular-nums">{formatINR(c.amount)}</span></div>
                <div className="mt-1 h-2 rounded-full bg-raised"><div className="h-full rounded-full bg-accent" style={{ width: `${(c.amount / maxCategory) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.recentExpenses.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-medium">Recent expenses</h2>
          <ul className="space-y-3">
            {data.recentExpenses.map((e) => (
              <li key={e._id}>
                <LinkRow to={`/expenses/${e._id}`} icon={<span aria-hidden className="text-3xl">{CATEGORY_EMOJI[e.category]}</span>} title={e.title}
                  subtitle={`${e.paidBy.name} paid · ${e.groupId.name} · ${shortDate(e.date)}`} right={<span className="font-semibold tabular-nums">{formatINR(e.totalAmount)}</span>} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.recentSettlements.length > 0 && (
        <section className="mt-8">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-medium">Recent settlements</h2>
            <Link to="/settlements" className="text-sm font-semibold text-accent">See all</Link>
          </div>
          <ul className="card divide-y divide-line px-4">
            {data.recentSettlements.map((s) => (
              <li key={s._id} className="flex justify-between gap-3 py-3">
                <span>{s.paidBy.name} → {s.paidTo.name}<span className="block text-sm text-muted">{s.groupId.name} · {shortDate(s.settledAt)}</span></span>
                <span className="font-semibold tabular-nums">{formatINR(s.amount)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.groups.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-lg font-medium">Active groups</h2>
          <ul className="space-y-3">
            {data.groups.map(({ group, net }) => (
              <li key={group.id}>
                <LinkRow to={`/groups/${group.id}`} icon={<GroupIcon group={group} className="h-11 w-11 text-3xl" />} title={group.name} subtitle={balanceLabel(net)} right={<Balance value={net} />} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
