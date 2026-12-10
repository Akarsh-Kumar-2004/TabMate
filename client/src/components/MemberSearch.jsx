import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import api from '../services/api.js';
import { Avatar, Spinner } from './ui.jsx';

/** Finds registered users by name or email. */
export default function MemberSearch({ exclude = [], onPick }) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState({ query: '', users: [], error: '' });

  useEffect(() => {
    if (query.trim().length < 2) return;
    let live = true;
    const timer = setTimeout(() => {
      api.get(`/users/search?q=${encodeURIComponent(query.trim())}`)
        .then((d) => live && setResult({ query, users: d.users, error: '' }))
        .catch((e) => live && setResult({ query, users: [], error: e.message }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);

  const ready = query.trim().length >= 2;
  const users = result.users.filter((u) => !exclude.includes(u.id));

  return (
    <div>
      <label className="label" htmlFor="member-search">Add people by name or email</label>
      <input id="member-search" className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Start typing a name" autoComplete="off" />
      {ready && result.query !== query && <div className="p-3"><Spinner label="Searching" /></div>}
      {ready && result.query === query && (
        <ul className="mt-2 max-h-52 overflow-y-auto">
          {result.error && <li className="p-2 text-sm text-owe">{result.error}</li>}
          {!result.error && !users.length && <li className="p-2 text-sm text-muted">Nobody found. They need a TabMate account first.</li>}
          {users.map((u) => (
            <li key={u.id}>
              <button type="button" className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-raised" onClick={() => { onPick(u); setQuery(''); }}>
                <Avatar user={u} size="h-9 w-9" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{u.name}</span>
                  <span className="block truncate text-xs text-muted">{u.email}</span>
                </span>
                <UserPlus className="h-5 w-5 text-accent" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
