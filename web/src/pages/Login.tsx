import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.ts';
import { useStore } from '../store.tsx';

export function Login() {
  const { setUser } = useStore();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [registering, setRegistering] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      const { user } = await api(registering ? '/register' : '/login', 'POST', form);
      setUser(user);
      // Only go to pages inside this site.
      const next = params.get('next') ?? '/';
      navigate(/^\/(?![\/\\])/.test(next) ? next : '/', { replace: true });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const field = (key: keyof typeof form, label: string, type = 'text') => (
    <label>
      {label}
      <input type={type} required minLength={key === 'password' && registering ? 8 : undefined}
        value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );

  return (
    <form onSubmit={submit} className="panel form auth">
      <h1>{registering ? 'Create account' : 'Sign in'}</h1>
      {registering && field('name', 'Name')}
      {field('email', 'Email', 'email')}
      {field('password', 'Password', 'password')}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit">{registering ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="link" onClick={() => setRegistering(!registering)}>
        {registering ? 'I already have an account' : 'Create an account'}
      </button>
    </form>
  );
}
