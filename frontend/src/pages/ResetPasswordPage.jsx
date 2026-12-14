import { useState } from 'react';
import { Activity, ArrowRight, ShieldCheck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import authApi from '../api/auth.js';
import { getApiError } from '../api/errors.js';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState(token ? '' : 'This reset link is missing its token. Request a new link.');
  const [complete, setComplete] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (password.length < 12) return setError('Use at least 12 characters for your password.');
    if (new TextEncoder().encode(password).length > 72) return setError('Use no more than 72 UTF-8 bytes for your password.');
    if (password !== confirmPassword) return setError('The passwords do not match.');
    setSubmitting(true);
    try {
      await authApi.resetPassword({ token, password });
      setComplete(true);
    } catch (requestError) {
      setError(getApiError(requestError).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <Link to="/login" className="auth-brand"><span className="brand-mark"><Activity size={21} strokeWidth={2.6} /></span><strong>MarketPulse</strong></Link>
        <div className="auth-brand-message"><span className="eyebrow">ACCOUNT SECURITY</span><h1>A fresh start for your account.</h1><p>Choose a new password to secure your MarketPulse workspace.</p></div>
        <div className="auth-privacy"><ShieldCheck size={17} /><span>Completing a reset signs out any existing sessions.</span></div>
      </section>
      <section className="auth-form-panel"><div className="auth-form-wrap">
        <span className="eyebrow">NEW PASSWORD</span>
        <h2>Reset your password</h2>
        <p className="auth-subtitle">Use at least 12 characters and no more than 72 UTF-8 bytes.</p>
        {error && <div className="notice notice-error auth-error" role="alert">{error}</div>}
        {complete ? (
          <div className="notice notice-success" role="status">Your password has been reset. <Link to="/login">Sign in</Link></div>
        ) : (
          <form className="auth-form" onSubmit={submit} noValidate>
            <label className="form-field" htmlFor="reset-password"><span>New password</span><input id="reset-password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <label className="form-field" htmlFor="reset-confirm-password"><span>Confirm new password</span><input id="reset-confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
            <button className="button button-primary auth-submit" type="submit" disabled={submitting || !token}>{submitting ? 'Please wait…' : 'Set new password'}<ArrowRight size={16} /></button>
          </form>
        )}
        <p className="auth-switch"><Link to="/forgot-password">Request another reset link</Link></p>
      </div></section>
    </main>
  );
}
