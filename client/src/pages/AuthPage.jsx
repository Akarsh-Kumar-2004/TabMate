import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Logo } from '../layouts/AppLayout.jsx';
import { Spinner } from '../components/ui.jsx';

export default function AuthPage({ mode }) {
  const register = mode === 'register';
  const { user, authenticate } = useAuth();
  const location = useLocation();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from || '/'} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await authenticate(`/auth/${mode}`, register ? form : { email: form.email, password: form.password });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const field = (key, label, props) => (
    <div>
      <label className="label" htmlFor={key}>{label}</label>
      <input id={key} className="input" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} required {...props} />
    </div>
  );

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
      <Logo className="text-5xl" />
      <p className="mt-2 text-muted">Shared expenses. Smarter settlements.</p>

      <form key={mode} onSubmit={submit} className="card mt-8 space-y-4 p-5">
        <h1 className="text-xl font-bold">{register ? 'Create your account' : 'Log in'}</h1>
        {register && field('name', 'Name', { autoComplete: 'name', maxLength: 60 })}
        {field('email', 'Email', { type: 'email', autoComplete: 'email' })}
        {field('password', 'Password', { type: 'password', autoComplete: register ? 'new-password' : 'current-password', minLength: register ? 8 : 1, maxLength: 72 })}
        {register && <p className="text-xs text-muted">At least 8 characters.</p>}
        {error && <p role="alert" className="text-sm text-owe">{error}</p>}
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Spinner />} {register ? 'Create account' : 'Log in'}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-muted">
        {register ? 'Already have an account?' : 'New to TabMate?'}{' '}
        <Link className="font-semibold text-accent" to={register ? '/login' : '/register'} state={location.state}>
          {register ? 'Log in' : 'Create an account'}
        </Link>
      </p>
    </main>
  );
}
