import { useApi } from '../hooks/useApi.js';
import { PaymentHistory, SuggestedPayments } from '../components/Settle.jsx';
import { Empty, ErrorState, ListSkeleton, PageHeader } from '../components/ui.jsx';

export default function SettlementsPage() {
  const balances = useApi('/balances/me');
  const history = useApi('/settlements');
  const error = balances.error || history.error;
  if (error) return <ErrorState error={error} onRetry={() => { balances.reload(); history.reload(); }} />;
  if (!balances.data || !history.data) return <ListSkeleton />;
  const payments = balances.data.groups.flatMap((g) => g.payments.map((p) => ({ ...p, groupId: g.group.id, groupName: g.group.name })));

  return (
    <>
      <PageHeader title="Settlements" />
      <h2 className="mb-3 text-lg font-medium">To settle</h2>
      {payments.length ? <SuggestedPayments payments={payments} /> : <Empty emoji="🎉" title="Nothing to settle" text="You're square with everyone." />}
      <h2 className="mb-3 mt-8 text-lg font-medium">History</h2>
      {history.data.settlements.length ? <PaymentHistory settlements={history.data.settlements} showGroup /> : <p className="text-muted">No payments recorded yet.</p>}
    </>
  );
}
