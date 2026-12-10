import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Mic, Send, Square, Volume2, VolumeX, X } from 'lucide-react';
import { speakEnabled, useAssistant } from './AssistantContext.jsx';
import { useSpeech } from './useSpeech.js';
import { useApi } from '../../hooks/useApi.js';
import { Balance, Spinner } from '../../components/ui.jsx';
import { formatINR } from '../../utils/format.js';

function suggestions(path, hasDraft) {
  if (hasDraft) return ['I had the pizza and coke', 'Garlic bread was shared by everyone'];
  if (path.startsWith('/groups/')) return ['Add ₹500 for dinner', 'Show balances', 'How can we settle up?'];
  if (path.startsWith('/expenses/')) return ['Who owes me money?', 'How can we settle up?'];
  return ['Who owes me money?', 'Show my active groups', 'Create a group called Manali Trip'];
}

function Message({ m }) {
  const { send, confirm, cancel, openEditor, setOpen } = useAssistant();
  if (m.from === 'user') return <div className="ml-10 self-end rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-white">{m.text}</div>;

  const tone = m.type === 'error' ? 'border border-owe/40' : m.type === 'success' ? 'border border-owed/40' : '';
  return (
    <div className={`mr-6 self-start rounded-2xl rounded-bl-md bg-raised px-4 py-3 ${tone}`}>
      <p>{m.message}</p>
      {m.notice && <p className="mt-1 text-xs text-warn">{m.notice}</p>}

      {m.lines && (
        <ul className="mt-2 divide-y divide-line">
          {m.lines.map((line, i) => {
            const row = (
              <span className="flex justify-between gap-4 py-1.5 text-sm">
                <span>{line.label}</span>
                {line.amount !== undefined ? <Balance value={line.amount} /> : <span className="whitespace-nowrap font-semibold">{line.text}</span>}
              </span>
            );
            return <li key={i}>{line.link ? <Link to={line.link} onClick={() => setOpen(false)} className="block hover:text-accent">{row}</Link> : row}</li>;
          })}
        </ul>
      )}

      {m.options?.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {m.options.map((o) => (
            <button key={o.value} className="chip text-ink hover:border-accent" onClick={() => send(o.value, o.label)}>{o.label}</button>
          ))}
        </div>
      )}

      {m.type === 'proposal' && (
        <>
          {m.preview && (
            <dl className="mt-2 rounded-xl bg-card px-3 py-1.5 text-sm">
              {m.preview.map((p) => (
                <div key={p.name} className="flex justify-between py-1"><dt>{p.name}</dt><dd className="tabular-nums">{formatINR(p.amount)}</dd></div>
              ))}
            </dl>
          )}
          {m.state === 'open' || m.state === 'running' ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <button className={m.destructive ? 'btn-danger' : 'btn-primary'} disabled={m.state === 'running'} onClick={() => confirm(m)}>
                {m.state === 'running' && <Spinner />} {m.destructive ? 'Yes, do it' : 'Confirm'}
              </button>
              {m.action.type === 'CREATE_EXPENSE' && <button className="btn-soft border border-line" onClick={() => openEditor(m)}>Edit</button>}
              <button className="btn-soft border border-line" onClick={() => cancel(m)}>Cancel</button>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">{m.state === 'done' ? 'Confirmed' : 'Cancelled'}</p>
          )}
        </>
      )}

      {m.type === 'open_editor' && m.state === 'open' && <button className="btn-primary mt-3" onClick={() => openEditor(m)}>Open editor</button>}
      {m.link && <Link to={m.link} onClick={() => setOpen(false)} className="mt-2 inline-block text-sm font-semibold text-accent">View →</Link>}
    </div>
  );
}

export default function AssistantPanel() {
  const { messages, busy, send, setOpen, hasDraft } = useAssistant();
  const { pathname } = useLocation();
  const { data: status } = useApi('/assistant/status');
  const [text, setText] = useState('');
  const [speaking, setSpeaking] = useState(speakEnabled());
  const speech = useSpeech(send);
  const end = useRef(null);
  const input = useRef(null);

  // Braces matter: newer browsers return a Promise from scrollIntoView, which React would try to call as a cleanup.
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [messages, busy]);

  const submit = (e) => {
    e.preventDefault();
    if (busy) return;
    send(text);
    setText('');
  };

  const toggleSpeak = () => {
    localStorage.setItem('tabmate.speak', speaking ? 'off' : 'on');
    if (speaking) window.speechSynthesis?.cancel();
    setSpeaking(!speaking);
  };

  return (
    <section
      aria-label="TabMate assistant"
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      className="fixed inset-x-0 bottom-0 z-40 flex h-[80dvh] flex-col rounded-t-3xl border border-line bg-card shadow-2xl sm:inset-x-auto sm:bottom-6 sm:right-6 sm:h-[640px] sm:max-h-[85dvh] sm:w-[400px] sm:rounded-3xl"
    >
      <header className="flex items-center gap-2 border-b border-line px-4 py-2">
        <div className="flex-1">
          <h2 className="font-bold">Ask TabMate</h2>
          {status && <p className="text-xs text-muted">{status.aiEnabled ? 'AI understanding on' : 'Basic mode: simple commands only'}</p>}
        </div>
        <button className="icon-btn" onClick={toggleSpeak} aria-pressed={speaking} aria-label="Read replies aloud">
          {speaking ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5 text-muted" />}
        </button>
        <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close assistant"><X className="h-5 w-5" /></button>
      </header>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4" aria-live="polite">
        {!messages.length && (
          <div className="m-auto text-center">
            <p aria-hidden className="text-5xl">💬</p>
            <p className="mt-3 font-semibold">Type or say what you need</p>
            <p className="mt-1 text-sm text-muted">Nothing is saved until you confirm it.</p>
          </div>
        )}
        {messages.map((m) => <Message key={m.key} m={m} />)}
        {busy && <div className="self-start rounded-2xl bg-raised px-4 py-3"><Spinner label="Thinking" /></div>}
        <div ref={end} />
      </div>

      <div className="border-t border-line p-3">
        <div className="mb-2 flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {suggestions(pathname, hasDraft).map((s) => <button key={s} className="chip shrink-0" onClick={() => send(s)} disabled={busy}>{s}</button>)}
        </div>
        {speech.error && <p role="alert" className="mb-2 text-sm text-warn">{speech.error}</p>}
        <form onSubmit={submit} className="flex gap-2">
          <input
            ref={input}
            className="input flex-1"
            value={speech.listening ? speech.interim : text}
            onChange={(e) => setText(e.target.value)}
            placeholder={speech.listening ? 'Listening…' : 'Add ₹500 for dinner in Goa Trip'}
            aria-label="Command"
            readOnly={speech.listening}
            maxLength={600}
          />
          <button type="button" onClick={speech.toggle} aria-label={speech.listening ? 'Stop listening' : 'Speak a command'} className={`btn w-11 px-0 ${speech.listening ? 'animate-pulse bg-owe text-white' : 'bg-raised'}`}>
            {speech.listening ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
          </button>
          <button type="submit" className="btn-primary w-11 px-0" disabled={busy || !text.trim()} aria-label="Send"><Send className="h-5 w-5" /></button>
        </form>
      </div>
    </section>
  );
}
