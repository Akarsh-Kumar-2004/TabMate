import { useState } from 'react';
import { X } from 'lucide-react';
import api from '../services/api.js';
import { useData } from '../context/DataContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { resizeImage } from '../utils/format.js';
import MemberSearch from './MemberSearch.jsx';
import { GroupIcon, Modal, Spinner } from './ui.jsx';

const EMOJIS = ['🏖️', '🏠', '🍽️', '🎓', '👨‍👩‍👧', '✈️', '🏔️', '🎉', '🐒', '🚗', '💼', '⚽'];

/** Creates a group, or edits one when `group` is given. */
export default function GroupFormModal({ group, onClose, onSaved }) {
  const [form, setForm] = useState({ name: group?.name || '', description: group?.description || '', emoji: group?.emoji || '🏖️', image: group?.image || '' });
  const [members, setMembers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { refresh } = useData();
  const toast = useToast();

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = group
        ? await api.patch(`/groups/${group.id}`, form)
        : await api.post('/groups', { ...form, memberIds: members.map((m) => m.id) });
      toast.success(group ? 'Group updated' : 'Group created');
      refresh();
      onSaved(data.group);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const pickImage = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const image = await resizeImage(file);
      setForm((f) => ({ ...f, image }));
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Modal title={group ? 'Edit group' : 'New group'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="group-name">Name</label>
          <input id="group-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Goa Trip" maxLength={60} required />
        </div>
        <div>
          <label className="label" htmlFor="group-desc">Description (optional)</label>
          <input id="group-desc" className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} maxLength={300} />
        </div>
        <fieldset>
          <legend className="label">Icon</legend>
          <div className="flex flex-wrap gap-1.5">
            {EMOJIS.map((emoji) => (
              <button type="button" key={emoji} aria-pressed={!form.image && form.emoji === emoji} onClick={() => setForm({ ...form, emoji, image: '' })}
                className={`h-11 w-11 rounded-xl text-2xl ${!form.image && form.emoji === emoji ? 'bg-accent-soft ring-2 ring-accent' : 'bg-raised'}`}>
                {emoji}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-3">
            {form.image && <GroupIcon group={form} className="h-11 w-11" />}
            <label className="btn-soft cursor-pointer">
              {form.image ? 'Change photo' : 'Use a photo'}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pickImage} />
            </label>
          </div>
        </fieldset>
        {!group && (
          <div>
            <MemberSearch exclude={members.map((m) => m.id)} onPick={(u) => setMembers([...members, u])} />
            {members.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {members.map((m) => (
                  <button type="button" key={m.id} className="chip chip-on flex items-center gap-1" onClick={() => setMembers(members.filter((x) => x.id !== m.id))} aria-label={`Remove ${m.name}`}>
                    {m.name} <X className="h-4 w-4" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {error && <p role="alert" className="text-sm text-owe">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy && <Spinner />} {group ? 'Save changes' : 'Create group'}</button>
      </form>
    </Modal>
  );
}
