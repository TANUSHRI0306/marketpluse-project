import { useState } from 'react';
import { Activity, ArrowRight, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import authApi from '../api/auth.js';
import { getApiError } from '../api/errors.js';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    setSubmitting(true);
    try {
      await authApi.forgotPassword(email.trim());
      setSubmitted(true);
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
        <div className="auth-brand-message"><span className="eyebrow">ACCOUNT SECURITY</span><h1>Get back to your workspace.</h1><p>We’ll help you reset your password through a short-lived, single-use link.</p></div>
        <div className="auth-privacy"><ShieldCheck size={17} /><span>Reset links expire after 15 minutes and can only be used once.</span></div>
      </section>
      <section className="auth-form-panel"><div className="auth-form-wrap">
        <span className="eyebrow">PASSWORD HELP</span>
        <h2>Forgot your password?</h2>
        <p className="auth-subtitle">Enter the email address for your MarketPulse account.</p>
        {error && <div className="notice notice-error auth-error" role="alert">{error}</div>}
        {submitted ? (
          <div className="notice notice-success" role="status">If an account matches that address, reset instructions will be sent when email delivery is configured.</div>
        ) : (
          <form className="auth-form" onSubmit={submit} noValidate>
            <label className="form-field" htmlFor="forgot-email"><span>Email</span><input id="forgot-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(error)} /></label>
            <button className="button button-primary auth-submit" type="submit" disabled={submitting}>{submitting ? 'Please wait…' : 'Send reset link'}<ArrowRight size={16} /></button>
          </form>
        )}
        <p className="auth-switch"><Link to="/login">Back to sign in</Link></p>
      </div></section>
    </main>
  );
}
