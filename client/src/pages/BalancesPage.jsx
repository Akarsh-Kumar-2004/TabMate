import { useApi } from '../hooks/useApi.js';
import { SuggestedPayments } from '../components/Settle.jsx';
import { Balance, balanceLabel, Empty, ErrorState, GroupIcon, LinkRow, ListSkeleton, PageHeader } from '../components/ui.jsx';
import { formatINR } from '../utils/format.js';

export default function BalancesPage() {
  const { data, error, loading, reload } = useApi('/balances/me');
  if (loading) return <ListSkeleton />;
  if (error) return <ErrorState error={error} onRetry={reload} />;
  const payments = data.groups.flatMap((g) => g.payments.map((p) => ({ ...p, groupId: g.group.id, groupName: g.group.name })));

  return (
    <>
      <PageHeader title="Balances" />
      <div className="card p-5 text-center">
        <p className="text-sm text-muted">{balanceLabel(data.net)} overall</p>
        <Balance value={data.net} className="mt-1 block text-4xl" />
        <p className="mt-3 text-sm text-muted">You owe <span className="text-owe">{formatINR(data.youOwe)}</span> · Owed to you <span className="text-owed">{formatINR(data.owedToYou)}</span></p>
      </div>

      <h2 className="mb-3 mt-8 text-lg font-medium">Who owes whom</h2>
      {payments.length ? <SuggestedPayments payments={payments} /> : <Empty emoji="🎉" title="You're all settled" text="You don't owe anyone, and nobody owes you." />}

      {data.groups.length > 0 && (
        <>
          <h2 className="mb-3 mt-8 text-lg font-medium">By group</h2>
          <ul className="space-y-3">
            {data.groups.map(({ group, net }) => (
              <li key={group.id}>
                <LinkRow to={`/groups/${group.id}?tab=balances`} icon={<GroupIcon group={group} className="h-11 w-11 text-3xl" />} title={group.name} subtitle={balanceLabel(net)} right={<Balance value={net} />} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
