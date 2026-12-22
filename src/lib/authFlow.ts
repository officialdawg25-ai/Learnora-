// Sign-in helpers shared by the web site and the Android app.
//
// Every message here is shown ON the sign-in screen: before this existed, auth errors
// were written to a notice that only exists inside the signed-in app, so a wrong
// password looked like a button that greyed out and did nothing.

/** Turns a Supabase Auth error (or a network failure) into a message the person can act on. */
export function authErrorMessage(error: { message?: string; status?: number; code?: string; name?: string } | null | undefined): string {
  if (!error) return '';
  const msg = String(error.message ?? '');
  const code = String(error.code ?? '');
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(msg))
    return 'That email and password don’t match an account. Check both, or reset your password below.';
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(msg))
    return 'Please confirm your email first: open the link we sent you, then sign in.';
  if (code === 'user_already_exists' || /already registered|already exists/i.test(msg))
    return 'An account with this email already exists. Sign in instead, or reset your password.';
  if (code === 'weak_password' || /password should be|weak password/i.test(msg))
    return 'Choose a stronger password: at least 8 characters, ideally a short phrase.';
  if (code === 'over_request_rate_limit' || code === 'over_email_send_rate_limit' || error.status === 429 || /rate limit|too many/i.test(msg))
    return 'Too many attempts in a short time. Please wait a minute and try again.';
  if (error.name === 'TimeoutError' || error.name === 'AbortError' || /timed? ?out|aborted/i.test(msg))
    return 'The connection is too slow right now. Check your signal or Wi-Fi and try again.';
  if (error.status === 0 || /failed to fetch|network|load failed|fetch failed/i.test(msg) || error.name === 'AuthRetryableFetchError')
    return 'Learnora can’t reach the internet right now. Check your connection and try again.';
  if (/same_password|should be different/i.test(code + msg)) return 'Your new password must be different from the old one.';
  if (/session|jwt|expired/i.test(msg)) return 'This link has expired or was already used. Ask for a new reset link.';
  return msg || 'Something went wrong. Please try again.';
}

/** Where emailed sign-up and reset links return to. The Android app shows the live site, so links return there;
 *  a copy running from the files bundled in the APK (origin https://localhost)
 *  links open the public Learnora website, where the person sets a new password and then signs in
 *  in the app with it. */
export function authRedirectUrl(origin = typeof window !== 'undefined' ? window.location.origin : ''): string {
  const site = String(import.meta.env.VITE_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');
  const native = /^(https?|capacitor):\/\/localhost(:\d+)?$/.test(origin);
  if (native && site) return site + '/';
  return (native ? 'https://learnora-staging.pages.dev' : origin) + '/';
}
