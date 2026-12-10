import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useData } from '../context/DataContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import ExpenseForm from '../features/expense/ExpenseForm.jsx';
import { ErrorState, ListSkeleton, PageHeader } from '../components/ui.jsx';
import { formatINR } from '../utils/format.js';

/** Create (/groups/:groupId/expenses/new) and edit (/expenses/:expenseId/edit). */
export default function ExpenseEditorPage() {
  const { groupId, expenseId } = useParams();
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { refresh } = useData();
  const toast = useToast();
  const existing = useApi(expenseId ? `/expenses/${expenseId}` : null);
  const gid = groupId || existing.data?.expense.groupId._id;
  const group = useApi(gid ? `/groups/${gid}` : null);

  const error = existing.error || group.error;
  if (error) return <ErrorState error={error} onRetry={() => { existing.reload(); group.reload(); }} />;
  if (!group.data || (expenseId && !existing.data)) return <ListSkeleton />;

  // The assistant can open this page with a part-filled draft.
  const draft = location.state?.draft;
  const initial = expenseId ? existing.data.input : draft || { splitType: params.get('split') || 'EQUAL' };

  const save = async (payload) => {
    const data = expenseId ? await api.patch(`/expenses/${expenseId}`, payload) : await api.post(`/groups/${gid}/expenses`, payload);
    toast.success(expenseId ? 'Changes saved' : 'Expense added');
    refresh();
    navigate(`/expenses/${data.expense._id}`, { replace: true });
  };

  return (
    <>
      <PageHeader back={`/groups/${gid}`} title={expenseId ? 'Edit expense' : 'Add expense'} />
      <p className="-mt-3 mb-4 text-muted">{group.data.group.emoji} {group.data.group.name}</p>
      {draft?.expectedTotal > 0 && (
        <p className="mb-4 rounded-xl border border-warn/50 p-3 text-sm">You said the bill was <b>{formatINR(draft.expectedTotal)}</b>. Add each item’s price so the total matches.</p>
      )}
      <ExpenseForm
        key={location.key}
        group={group.data.group}
        initial={initial}
        printedTotal={draft?.expectedTotal}
        allowAttachment={!expenseId}
        submitLabel={expenseId ? 'Save changes' : 'Save expense'}
        onSubmit={save}
      />
    </>
  );
}
