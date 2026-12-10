import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Loader2, Plus, X } from 'lucide-react';
import { formatINR } from '../utils/format.js';

export function Avatar({ user, size = 'h-11 w-11' }) {
  if (user?.avatar) return <img src={user.avatar} alt="" className={`${size} shrink-0 rounded-full object-cover`} />;
  return (
    <span aria-hidden className={`${size} inline-flex shrink-0 items-center justify-center rounded-full bg-zinc-300 text-lg font-semibold text-zinc-600`}>
      {user?.name?.[0]?.toUpperCase() || '?'}
    </span>
  );
}

export function GroupIcon({ group, className = 'h-14 w-14 text-4xl' }) {
  if (group?.image) return <img src={group.image} alt="" className={`${className} shrink-0 rounded-2xl object-cover`} />;
  return <span aria-hidden className={`${className} inline-flex shrink-0 items-center justify-center leading-none`}>{group?.emoji || '🏖️'}</span>;
}

/** Signed balance: green when owed to the person, red when they owe, grey when settled. */
export function Balance({ value, className = '' }) {
  const tone = value > 0 ? 'text-owed' : value < 0 ? 'text-owe' : 'text-muted';
  return <span className={`${tone} whitespace-nowrap font-semibold tabular-nums ${className}`}>{value >= 0 ? '+' : ''}{formatINR(value)}</span>;
}

export const balanceLabel = (net) => (net > 0 ? 'You are owed' : net < 0 ? 'You owe' : 'Settled');

export function Spinner({ label = 'Loading' }) {
  return <Loader2 className="h-5 w-5 animate-spin" aria-label={label} />;
}

export function ListSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <div key={i} className="card h-[76px] animate-pulse" />)}
    </div>
  );
}

export function Empty({ emoji, title, text, action, to, onAction }) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <span aria-hidden className="text-5xl">{emoji}</span>
      <h2 className="mt-4 text-lg font-semibold">{title}</h2>
      {text && <p className="mt-1 max-w-sm text-sm text-muted">{text}</p>}
      {action && to && <Link to={to} className="btn-primary mt-5">{action}</Link>}
      {action && onAction && <button className="btn-primary mt-5" onClick={onAction}>{action}</button>}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return <Empty emoji="⚠️" title="Couldn't load this" text={error.message} action="Try again" onAction={onRetry} />;
}

export function PageHeader({ title, back, children }) {
  const navigate = useNavigate();
  return (
    <header className="mb-5 flex items-center gap-2">
      {back && (
        <button className="icon-btn -ml-3" aria-label="Back" onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate(back))}>
          <ArrowLeft />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate text-2xl font-bold tracking-tight">{title}</h1>
      {children}
    </header>
  );
}

export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const dialog = ref.current;
    dialog.showModal();
    return () => {
      dialog.close();
      previous?.focus?.();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-full rounded-t-3xl bg-card p-0 text-ink backdrop:bg-black/70 sm:m-auto sm:max-w-lg sm:rounded-3xl"
    >
      <div className="p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{title}</h2>
          <button className="icon-btn -mr-2" onClick={onClose} aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function ConfirmDialog({ title, message, confirmLabel, danger, busy, onConfirm, onClose }) {
  return (
    <Modal title={title} onClose={onClose}>
      <p className="text-muted">{message}</p>
      <div className="mt-6 flex justify-end gap-3">
        <button className="btn-soft" onClick={onClose}>Cancel</button>
        <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm} disabled={busy}>
          {busy && <Spinner />} {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function Segmented({ tabs, value, onChange }) {
  return (
    <div role="tablist" className="flex overflow-x-auto rounded-2xl border border-ink/80 [scrollbar-width:none]">
      {tabs.map(([key, label]) => (
        <button
          key={key}
          role="tab"
          aria-selected={value === key}
          onClick={(e) => { onChange(key); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}
          className={`min-h-12 flex-1 whitespace-nowrap border-r border-ink/80 px-4 text-sm font-medium last:border-r-0 ${value === key ? 'bg-ink/85 text-bg' : 'hover:bg-raised'}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** The big round add button that floats above the list. */
export function Fab({ label, to, onClick }) {
  const inner = (
    <>
      <span className="flex h-[68px] w-[68px] items-center justify-center rounded-full border-2 border-accent bg-accent-soft text-accent shadow-lg shadow-black/40 transition group-hover:scale-105 group-active:scale-95">
        <Plus className="h-9 w-9" strokeWidth={2.5} />
      </span>
      <span className="text-xs text-muted">{label}</span>
    </>
  );
  const cls = 'group pointer-events-auto flex flex-col items-center gap-1.5';
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[72px] z-20 flex justify-center bg-gradient-to-t from-bg via-bg/80 to-transparent pb-2 pt-8 lg:bottom-0 lg:left-64 lg:pb-4">
      {to ? <Link to={to} className={cls}>{inner}</Link> : <button onClick={onClick} className={cls}>{inner}</button>}
    </div>
  );
}

export function LinkRow({ to, icon, title, subtitle, right }) {
  return (
    <Link to={to} className="row">
      {icon}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-lg font-medium">{title}</span>
        {subtitle && <span className="block truncate text-sm text-muted">{subtitle}</span>}
      </span>
      {right ?? <ChevronRight className="h-5 w-5 shrink-0 text-muted" />}
    </Link>
  );
}
