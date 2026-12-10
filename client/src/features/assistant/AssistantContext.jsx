import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { matchPath, useLocation, useNavigate } from 'react-router-dom';
import api from '../../services/api.js';
import { useData } from '../../context/DataContext.jsx';

// One assistant for the whole app. Pages with an editable bill register it here, so the same
// text and voice commands work on the dashboard, a group, the item editor and the receipt review.
const AssistantContext = createContext(null);
export const useAssistant = () => useContext(AssistantContext);

/** Called by an editor: { groupId, items: [{name}], apply(assignments) }. */
export function useAssistantDraft(draft) {
  const { draftRef, setHasDraft } = useAssistant();
  const active = Boolean(draft?.items.length);
  const latest = useRef(null);
  latest.current = active ? draft : null;
  // Runs after every render so the assistant always sees the current items.
  useEffect(() => {
    draftRef.current = latest.current;
  });
  useEffect(() => {
    draftRef.current = latest.current;
    setHasDraft(active);
    return () => {
      draftRef.current = null;
      setHasDraft(false);
    };
  }, [active, draftRef, setHasDraft]);
}

export function speakEnabled() {
  return localStorage.getItem('tabmate.speak') === 'on';
}

function speak(text) {
  if (!speakEnabled() || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.replace(/→/g, 'to'));
  utterance.lang = 'en-IN';
  window.speechSynthesis.speak(utterance);
}

let nextKey = 0;

export function AssistantProvider({ children }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const draftRef = useRef(null);
  const pending = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const { refresh } = useData();

  const pageContext = useCallback(() => {
    const match = (pattern) => matchPath({ path: pattern, end: false }, location.pathname)?.params;
    const draft = draftRef.current;
    return {
      groupId: match('/groups/:id')?.id,
      expenseId: match('/expenses/:id')?.id,
      draft: draft ? { groupId: draft.groupId, items: draft.items.map((i) => ({ name: i.name || 'Unnamed item' })) } : undefined,
    };
  }, [location.pathname]);

  const add = useCallback((message) => setMessages((list) => [...list.slice(-40), { key: ++nextKey, ...message }]), []);
  const update = useCallback((key, changes) => setMessages((list) => list.map((m) => (m.key === key ? { ...m, ...changes } : m))), []);

  const send = useCallback(
    // `shown` is what appears in the chat when the value sent is an id picked from a list.
    async (text, shown) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setOpen(true);
      add({ from: 'user', text: shown || trimmed });
      setBusy(true);
      try {
        const reply = await api.post('/assistant/interpret', { text: trimmed, context: pageContext(), pending: pending.current || undefined });
        pending.current = reply.pending || null;
        if (reply.type === 'draft_update') draftRef.current?.apply(reply.assignments);
        add({ from: 'assistant', ...reply, state: 'open' });
        speak(reply.message);
      } catch (e) {
        add({ from: 'assistant', type: 'error', message: e.message });
      } finally {
        setBusy(false);
      }
    },
    [add, pageContext]
  );

  const confirm = useCallback(
    async (message) => {
      update(message.key, { state: 'running' });
      try {
        const result = await api.post('/assistant/execute', { action: message.action, confirmed: true });
        update(message.key, { state: 'done' });
        add({ from: 'assistant', type: 'success', message: result.message, link: result.link });
        speak(result.message);
        refresh();
        // Don't leave the user looking at something that no longer exists.
        if (message.action.type === 'DELETE_EXPENSE' && location.pathname.includes(message.action.expenseId)) navigate(result.link);
      } catch (e) {
        update(message.key, { state: 'open' });
        add({ from: 'assistant', type: 'error', message: e.message });
      }
    },
    [add, update, refresh, location.pathname, navigate]
  );

  const cancel = useCallback((message) => update(message.key, { state: 'cancelled' }), [update]);

  const openEditor = useCallback(
    (message) => {
      update(message.key, { state: 'done' });
      setOpen(false);
      if (message.expenseId) navigate(`/expenses/${message.expenseId}/edit`);
      else navigate(`/groups/${message.groupId || message.action.groupId}/expenses/new`, { state: { draft: message.draft || message.action.expense } });
    },
    [navigate, update]
  );

  const value = useMemo(
    () => ({ open, setOpen, messages, busy, send, confirm, cancel, openEditor, draftRef, hasDraft, setHasDraft }),
    [open, messages, busy, send, confirm, cancel, openEditor, hasDraft]
  );
  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}
