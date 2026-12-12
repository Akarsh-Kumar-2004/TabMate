import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ArrowLeftRight, Bell, LayoutDashboard, LogOut, Mic, ScanLine, User, Users, Wallet } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { AssistantProvider, useAssistant } from '../features/assistant/AssistantContext.jsx';
import AssistantPanel from '../features/assistant/AssistantPanel.jsx';
import { Avatar } from '../components/ui.jsx';
import { ErrorBoundary } from '../components/ErrorBoundary.jsx';
import { activityText } from '../utils/activity.js';
import { shortDate } from '../utils/format.js';

const NAV = [
  { to: '/', label: 'Groups', icon: Users, end: true, mobile: true },
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, mobile: true },
  { to: '/scan', label: 'Scan bill', icon: ScanLine, mobile: true },
  { to: '/balances', label: 'Balances', icon: Wallet, mobile: true },
  { to: '/settlements', label: 'Settlements', icon: ArrowLeftRight },
  { to: '/profile', label: 'Profile', icon: User, mobile: true },
];

export const Logo = ({ className = 'text-3xl' }) => (
  <span className={`${className} font-extrabold tracking-tight`}>tab<span className="text-accent">mate</span></span>
);

function Notifications() {
  const [open, setOpen] = useState(false);
  const { data, error } = useApi('/notifications');
  const items = data?.activity || [];
  const seen = Number(localStorage.getItem('tabmate.seen') || 0);
  const unread = items.some((a) => new Date(a.createdAt).getTime() > seen);

  const toggle = () => {
    if (!open) localStorage.setItem('tabmate.seen', Date.now());
    setOpen(!open);
  };

  return (
    <div className="relative" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button className="icon-btn relative" onClick={toggle} aria-expanded={open} aria-label={unread && !open ? 'Notifications, new activity' : 'Notifications'}>
        <Bell className="h-5 w-5" />
        {unread && !open && <span className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-owe" />}
      </button>
      {open && (
        <>
          <button className="fixed inset-0 z-30 cursor-default" aria-hidden tabIndex={-1} onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-2 max-h-96 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-2xl border border-line bg-card p-2 shadow-2xl">
            {error && <p className="p-3 text-sm text-owe">{error.message}</p>}
            {!error && !items.length && <p className="p-3 text-sm text-muted">No activity from others yet.</p>}
            {items.map((a) => (
              <Link key={a._id} to={`/groups/${a.groupId?._id}?tab=activity`} onClick={() => setOpen(false)} className="block rounded-xl p-3 text-sm hover:bg-raised">
                <span className="font-semibold">{a.actorId?.name}</span> {activityText(a)}
                <span className="mt-0.5 block text-xs text-muted">{a.groupId?.name} · {shortDate(a.createdAt)}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Shell() {
  const { user, logout } = useAuth();
  const { open, setOpen } = useAssistant();
  const { pathname } = useLocation();
  // Pages with their own add button leave less room at the corner, so the mic sits higher.
  const hasFab = pathname === '/' || /^\/groups\/[^/]+$/.test(pathname);

  return (
    <div className="min-h-dvh lg:pl-64">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2">Skip to content</a>

      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line/60 p-5 lg:flex">
        <Link to="/" className="px-2"><Logo /></Link>
        <p className="mt-1 px-2 text-xs text-muted">Shared expenses. Smarter settlements.</p>
        <nav className="mt-8 flex flex-col gap-1">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium ${isActive ? 'bg-accent-soft text-ink' : 'text-muted hover:bg-card hover:text-ink'}`}>
              <Icon className="h-5 w-5" /> {label}
            </NavLink>
          ))}
        </nav>
        <button onClick={logout} className="mt-auto flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium text-muted hover:bg-card hover:text-ink">
          <LogOut className="h-5 w-5" /> Log out
        </button>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between bg-bg/90 px-4 py-2 backdrop-blur lg:justify-end lg:px-8">
        <Link to="/" className="lg:hidden"><Logo className="text-2xl" /></Link>
        <div className="flex items-center gap-1">
          <Notifications />
          <Link to="/profile" className="flex items-center gap-2 rounded-full p-1" aria-label="Your profile">
            <Avatar user={user} size="h-9 w-9" />
            <span className="hidden pr-2 text-sm font-medium sm:block">{user.name}</span>
          </Link>
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-3xl px-4 pb-56 pt-3 lg:px-8">
        {/* Keyed by path so an error on one page clears when you move to another. */}
        <ErrorBoundary key={pathname}>
          <Outlet />
        </ErrorBoundary>
      </main>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex h-[72px] items-stretch border-t border-line/50 bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden">
        {NAV.filter((n) => n.mobile).map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-1 flex-col items-center justify-center gap-1 text-xs ${isActive ? 'text-accent' : 'text-ink'}`}>
            <Icon className="h-6 w-6" /> {label}
          </NavLink>
        ))}
      </nav>

      {!open && (
        <button
          onClick={() => setOpen(true)}
          aria-label="Open the TabMate assistant"
          className={`fixed right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-accent text-white shadow-xl shadow-black/50 transition hover:scale-105 active:scale-95 lg:bottom-6 lg:right-8 ${hasFab ? 'bottom-[104px]' : 'bottom-[88px]'}`}
        >
          <Mic className="h-6 w-6" />
        </button>
      )}
      {open && <AssistantPanel />}
    </div>
  );
}

export default function AppLayout() {
  return (
    <AssistantProvider>
      <Shell />
    </AssistantProvider>
  );
}
