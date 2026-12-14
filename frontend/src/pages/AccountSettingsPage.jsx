import { useEffect, useState } from 'react';
import { KeyRound, Save, UserRound } from 'lucide-react';
import { getApiError } from '../api/errors.js';
import { useAuth } from '../auth/AuthContext.jsx';

export default function AccountSettingsPage() {
  const { user, refreshProfile, updateProfile, changePassword } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  useEffect(() => {
    let active = true;
    refreshProfile()
      .then((profile) => { if (active) setName(profile.name); })
      .catch((error) => { if (active) setProfileError(getApiError(error).message); })
      .finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [refreshProfile]);

  const saveProfile = async (event) => {
    event.preventDefault();
    setProfileError('');
    setProfileSuccess('');
    const cleanName = name.trim();
    if (!cleanName || cleanName.length > 120) {
      setProfileError('Enter a name between 1 and 120 characters.');
      return;
    }
    setProfileSaving(true);
    try {
      const profile = await updateProfile({ name: cleanName });
      setName(profile.name);
      setProfileSuccess('Your profile has been updated.');
    } catch (error) {
      const apiError = getApiError(error);
      setProfileError(apiError.fields.length ? `${apiError.message} Check: ${apiError.fields.join(', ')}.` : apiError.message);
    } finally {
      setProfileSaving(false);
    }
  };

  const savePassword = async (event) => {
    event.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');
    if (!passwords.currentPassword) return setPasswordError('Enter your current password.');
    if (passwords.newPassword.length < 12) return setPasswordError('Use at least 12 characters for your new password.');
    if (new TextEncoder().encode(passwords.newPassword).length > 72) return setPasswordError('Use no more than 72 UTF-8 bytes for your new password.');
    if (passwords.newPassword !== passwords.confirmPassword) return setPasswordError('The new passwords do not match.');

    setPasswordSaving(true);
    try {
      const result = await changePassword({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordSuccess(result.message || 'Your password has been changed.');
    } catch (error) {
      setPasswordError(getApiError(error).message);
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <div className="page-stack account-settings-page">
      <div className="page-heading-row">
        <div><span className="eyebrow">YOUR ACCOUNT</span><h1>Account settings</h1><p>Manage your profile details and sign-in password.</p></div>
      </div>

      {profileLoading ? <div className="panel settings-loading" role="status">Loading your account…</div> : (
        <div className="settings-grid">
          <section className="panel settings-panel">
            <div className="settings-panel-heading"><span className="settings-icon"><UserRound size={18} /></span><div><h2>Profile</h2><p>Update the name shown in your workspace.</p></div></div>
            {profileError && <div className="notice notice-error settings-notice" role="alert">{profileError}</div>}
            {profileSuccess && <div className="notice notice-success settings-notice" role="status">{profileSuccess}</div>}
            <form className="settings-form" onSubmit={saveProfile}>
              <label className="form-field" htmlFor="settings-name"><span>Name</span><input id="settings-name" autoComplete="name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
              <label className="form-field" htmlFor="settings-email"><span>Email</span><input id="settings-email" type="email" value={user?.email || ''} readOnly /></label>
              <button className="button button-primary" type="submit" disabled={profileSaving}>{profileSaving ? 'Saving…' : 'Save profile'}<Save size={15} /></button>
            </form>
          </section>

          <section className="panel settings-panel">
            <div className="settings-panel-heading"><span className="settings-icon"><KeyRound size={18} /></span><div><h2>Change password</h2><p>Changing your password signs out your other active sessions.</p></div></div>
            {passwordError && <div className="notice notice-error settings-notice" role="alert">{passwordError}</div>}
            {passwordSuccess && <div className="notice notice-success settings-notice" role="status">{passwordSuccess}</div>}
            <form className="settings-form" onSubmit={savePassword}>
              <label className="form-field" htmlFor="current-password"><span>Current password</span><input id="current-password" type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={(event) => setPasswords((current) => ({ ...current, currentPassword: event.target.value }))} /></label>
              <label className="form-field" htmlFor="new-password"><span>New password</span><input id="new-password" type="password" autoComplete="new-password" value={passwords.newPassword} onChange={(event) => setPasswords((current) => ({ ...current, newPassword: event.target.value }))} /><small className="password-hint">Use at least 12 characters.</small></label>
              <label className="form-field" htmlFor="confirm-new-password"><span>Confirm new password</span><input id="confirm-new-password" type="password" autoComplete="new-password" value={passwords.confirmPassword} onChange={(event) => setPasswords((current) => ({ ...current, confirmPassword: event.target.value }))} /></label>
              <button className="button button-primary" type="submit" disabled={passwordSaving}>{passwordSaving ? 'Updating…' : 'Change password'}<KeyRound size={15} /></button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
