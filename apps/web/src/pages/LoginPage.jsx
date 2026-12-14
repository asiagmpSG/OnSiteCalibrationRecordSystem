import { useState } from 'react';
import { api } from '../api.js';
import ErrorBox from '../components/ErrorBox.jsx';

/** Log in with the calibration lab system's login: work email (or username) and password. */
export default function LoginPage({ onLogin }) {
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await api.login(login, password));
    } catch (e) {
      setError(e.message);
      setPassword('');
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="login-card" onSubmit={submit}>
        <div className="brand">
          <img src="/api/assets/agmp-logo.png" alt="Asia GMP" />
          <span>On-site<br />Calibration</span>
        </div>
        <h1>Log in</h1>
        <p className="muted small">Use the same email and password as the calibration lab system.</p>
        <label>Work email or username
          <input value={login} onChange={(e) => setLogin(e.target.value)} autoComplete="username" autoFocus required />
        </label>
        <label>Password
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </label>
        <ErrorBox message={error} />
        <button type="submit" className="primary" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
    </div>
  );
}
