import { useState } from 'react';
import { Activity, ArrowRight, ShieldCheck } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';
import { getApiError } from '../api/errors.js';

export default function AuthPage({ mode }) {
  const isRegister = mode === 'register';
  const { user, signIn, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [requestError, setRequestError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (event) => {
    event.preventDefault();
    setRequestError('');
    const nextErrors = {};
    if (isRegister && !values.name.trim()) nextErrors.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) nextErrors.email = 'Enter a valid email address.';
    if (!values.password) nextErrors.password = 'Enter your password.';
    if (isRegister && values.password.length < 12) nextErrors.password = 'Use at least 12 characters.';
    if (isRegister && new TextEncoder().encode(values.password).length > 72) nextErrors.password = 'Use no more than 72 bytes.';
    if (isRegister && values.password !== values.confirmPassword) nextErrors.confirmPassword = 'Passwords do not match.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    try {
      const credentials = { email: values.email.trim(), password: values.password };
      if (isRegister) await register({ ...credentials, name: values.name.trim() });
      else await signIn(credentials);
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (error) {
      const apiError = getApiError(error);
      setRequestError(apiError.fields.length
        ? `${apiError.message} Check: ${apiError.fields.join(', ')}.`
        : apiError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const update = (event) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }));
    setErrors((current) => ({ ...current, [name]: '' }));
  };

  return (
    <main className="auth-page">
      <section className="auth-brand-panel">
        <Link to="/login" className="auth-brand"><span className="brand-mark"><Activity size={21} strokeWidth={2.6} /></span><strong>MarketPulse</strong></Link>
        <div className="auth-brand-message"><span className="eyebrow">YOUR REVENUE WORKSPACE</span><h1>Clarity for every customer conversation.</h1><p>Bring your companies, contacts, leads, and campaigns into one calm, focused workspace.</p></div>
        <div className="auth-privacy"><ShieldCheck size={17} /><span>Your session token stays in memory and clears when you sign out or close the page.</span></div>
      </section>

      <section className="auth-form-panel">
        <div className="auth-form-wrap">
          <span className="eyebrow">{isRegister ? 'GET STARTED' : 'WELCOME BACK'}</span>
          <h2>{isRegister ? 'Create your account' : 'Sign in to MarketPulse'}</h2>
          <p className="auth-subtitle">{isRegister ? 'Set up your workspace access.' : 'Enter your details to continue.'}</p>
          {requestError && <div className="notice notice-error auth-error" role="alert">{requestError}</div>}

          <form className="auth-form" onSubmit={submit} noValidate>
            {isRegister && <label className="form-field" htmlFor="auth-name"><span>Name</span><input id="auth-name" name="name" autoComplete="name" value={values.name} onChange={update} aria-invalid={Boolean(errors.name)} />{errors.name && <small className="field-error">{errors.name}</small>}</label>}
            <label className="form-field" htmlFor="auth-email"><span>Email</span><input id="auth-email" name="email" type="email" autoComplete="email" value={values.email} onChange={update} aria-invalid={Boolean(errors.email)} />{errors.email && <small className="field-error">{errors.email}</small>}</label>
            <label className="form-field" htmlFor="auth-password"><span>Password</span><input id="auth-password" name="password" type="password" autoComplete={isRegister ? 'new-password' : 'current-password'} value={values.password} onChange={update} aria-invalid={Boolean(errors.password)} />{errors.password && <small className="field-error">{errors.password}</small>}{isRegister && <small className="password-hint">Use at least 12 characters.</small>}</label>
            {isRegister && <label className="form-field" htmlFor="auth-confirm-password"><span>Confirm password</span><input id="auth-confirm-password" name="confirmPassword" type="password" autoComplete="new-password" value={values.confirmPassword} onChange={update} aria-invalid={Boolean(errors.confirmPassword)} />{errors.confirmPassword && <small className="field-error">{errors.confirmPassword}</small>}</label>}
            <button className="button button-primary auth-submit" type="submit" disabled={submitting}>{submitting ? 'Please wait…' : isRegister ? 'Create account' : 'Sign in'}<ArrowRight size={16} /></button>
          </form>

          <p className="auth-switch">{isRegister ? 'Already have an account?' : 'New to MarketPulse?'} <Link to={isRegister ? '/login' : '/register'}>{isRegister ? 'Sign in' : 'Create an account'}</Link></p>
          {!isRegister && <p className="auth-switch auth-forgot-link"><Link to="/forgot-password">Forgot your password?</Link></p>}
        </div>
      </section>
    </main>
  );
}
