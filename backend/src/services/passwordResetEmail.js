function getAppBaseUrl(env = process.env) {
  try {
    const value = new URL(env.APP_BASE_URL);
    const isLocal = ['localhost', '127.0.0.1'].includes(value.hostname);
    if (!['http:', 'https:'].includes(value.protocol) || (!isLocal && value.protocol !== 'https:')) return null;
    return value.origin;
  } catch {
    return null;
  }
}

export function isPasswordResetEmailConfigured(env = process.env) {
  return env.EMAIL_PROVIDER === 'resend'
    && Boolean(env.RESEND_API_KEY?.trim())
    && Boolean(env.RESET_EMAIL_FROM?.trim())
    && Boolean(getAppBaseUrl(env));
}

export async function sendPasswordResetEmail(email, token, env = process.env) {
  if (!isPasswordResetEmailConfigured(env)) return false;

  const resetUrl = new URL('/reset-password', getAppBaseUrl(env));
  resetUrl.searchParams.set('token', token);
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.RESET_EMAIL_FROM,
        to: [email],
        subject: 'Reset your MarketPulse password',
        text: `Use this link to reset your MarketPulse password. It expires in 15 minutes: ${resetUrl.toString()}`,
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
}
