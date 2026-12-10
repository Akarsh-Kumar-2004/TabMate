import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { useApi } from '../hooks/useApi.js';
import GroupFormModal from '../components/GroupFormModal.jsx';
import { Empty, ErrorState, Fab, GroupIcon, LinkRow, ListSkeleton } from '../components/ui.jsx';
import { formatINR } from '../utils/format.js';

export default function GroupsPage() {
  const { data, error, loading, reload } = useApi('/groups');
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  return (
    <>
      <h1 className="sr-only">Your groups</h1>
      {loading && <ListSkeleton rows={5} />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && !data.groups.length && (
        <Empty emoji="🏖️" title="No groups yet" text="Create a group for a trip, a flat or a dinner, then add what everyone paid." />
      )}
      <ul className="space-y-4">
        {data?.groups.map((g) => (
          <li key={g.id}>
            <LinkRow
              to={`/groups/${g.id}`}
              icon={<GroupIcon group={g} />}
              title={g.name}
              subtitle={g.net > 0 ? <span className="text-owed">You are owed {formatINR(g.net)}</span> : g.net < 0 ? <span className="text-owe">You owe {formatINR(-g.net)}</span> : g.totalSpending ? 'Settled up' : `${g.memberCount} ${g.memberCount === 1 ? 'member' : 'members'}`}
              right={<ChevronRight className="h-6 w-6 shrink-0 text-muted" />}
            />
          </li>
        ))}
      </ul>
      <Fab label="Add a group" onClick={() => setCreating(true)} />
      {creating && <GroupFormModal onClose={() => setCreating(false)} onSaved={(g) => navigate(`/groups/${g.id}`)} />}
    </>
  );
}
