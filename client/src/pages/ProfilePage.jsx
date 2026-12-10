import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, LogOut } from 'lucide-react';
import api from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useData } from '../context/DataContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar, PageHeader, Spinner } from '../components/ui.jsx';
import { resizeImage } from '../utils/format.js';

function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
      <span><span className="block font-medium">{label}</span><span className="block text-sm text-muted">{hint}</span></span>
      <input type="checkbox" role="switch" className="h-6 w-6 shrink-0 accent-[rgb(var(--accent))]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const { refresh } = useData();
  const status = useApi('/assistant/status');
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [light, setLight] = useState(document.documentElement.dataset.theme === 'light');
  const [speak, setSpeak] = useState(localStorage.getItem('tabmate.speak') === 'on');

  const save = async (changes) => {
    setBusy(true);
    try {
      const data = await api.patch('/auth/me', changes);
      setUser(data.user);
      refresh();
      toast.success('Profile updated');
    } catch (e) {
      toast.error(e.message);
    }
    setBusy(false);
  };

  const pickAvatar = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      await save({ avatar: await resizeImage(file) });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const setTheme = (value) => {
    setLight(value);
    const theme = value ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('tabmate.theme', theme);
  };

  return (
    <>
      <PageHeader title="Profile" />
      <div className="card flex flex-col items-center gap-3 p-5">
        <Avatar user={user} size="h-24 w-24" />
        <label className="btn-soft cursor-pointer">
          Change photo
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pickAvatar} />
        </label>
        <p className="text-muted">{user.email}</p>
      </div>

      <form className="card mt-4 p-4" onSubmit={(e) => { e.preventDefault(); save({ name }); }}>
        <label className="label" htmlFor="name">Name</label>
        <div className="flex gap-2">
          <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
          <button className="btn-primary" disabled={busy || !name.trim() || name === user.name}>{busy && <Spinner />} Save</button>
        </div>
      </form>

      <div className="card mt-4 divide-y divide-line px-4">
        <Toggle label="Light theme" hint="Switch from the dark look" checked={light} onChange={setTheme} />
        <Toggle label="Spoken replies" hint="The assistant reads its answers aloud" checked={speak}
          onChange={(v) => { setSpeak(v); localStorage.setItem('tabmate.speak', v ? 'on' : 'off'); }} />
        <div className="py-3">
          <p className="font-medium">AI features</p>
          <p className="text-sm text-muted">
            {status.data
              ? status.data.aiEnabled
                ? 'On: receipts are read and commands understood by an AI model.'
                : 'Demo mode: no AI key is set on the server. Commands use a basic parser and receipt scans return sample data.'
              : status.error?.message || 'Checking…'}
          </p>
        </div>
      </div>

      <Link to="/settlements" className="row mt-4"><ArrowLeftRight className="h-5 w-5" /> <span className="font-medium">Settlement history</span></Link>
      <button className="btn-danger mt-4 w-full" onClick={logout}><LogOut className="h-4 w-4" /> Log out</button>
    </>
  );
}
