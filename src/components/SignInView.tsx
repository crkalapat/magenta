import React, { useEffect, useState } from 'react';
import { Loader2, Moon, Sun, AlertCircle } from 'lucide-react';
import type { AuthUser, ThemeMode } from '../../shared/types';
import { signInWithGoogle } from '../lib/googleAuth';

interface SignInViewProps {
  theme: ThemeMode;
  googleClientId: string;
  onToggleTheme: () => void;
  onSignedIn: (user: AuthUser) => void;
}

const GoogleLogo: React.FC = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3.01h3.87c2.26-2.08 3.56-5.15 3.56-8.66Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.29v3.1A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.29 14.28A7.2 7.2 0 0 1 4.91 12c0-.79.14-1.56.38-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l4-3.1Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l4 3.1C6.23 6.88 8.88 4.77 12 4.77Z"
    />
  </svg>
);

export const SignInView: React.FC<SignInViewProps> = ({
  theme,
  googleClientId,
  onToggleTheme,
  onSignedIn,
}) => {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isLocalPreviewWithoutGoogle =
    !googleClientId &&
    (import.meta.env.DEV ||
      (typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' ||
          window.location.hostname === '127.0.0.1')));

  const handleGoogleClick = async () => {
    setErrorMsg('');

    if (!googleClientId) {
      setErrorMsg(
        'Set VITE_GOOGLE_CLIENT_ID in .env (or Vercel Environment Variables) to enable Google Sign-In.'
      );
      return;
    }

    setLoading(true);
    try {
      const user = await signInWithGoogle(googleClientId);
      onSignedIn(user);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!/cancelled|closed/i.test(msg)) {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLocalDevContinue = () => {
    onSignedIn({
      id: 'local-dev',
      email: 'local@localhost',
      name: 'Local Account',
      isLocalDev: true,
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !loading) {
        e.preventDefault();
        if (isLocalPreviewWithoutGoogle) {
          handleLocalDevContinue();
        } else {
          void handleGoogleClick();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loading, googleClientId, isLocalPreviewWithoutGoogle]);

  return (
    <div className="min-h-dvh flex flex-col relative">
      {/* Subtle theme toggle in top-right */}
      <div className="absolute top-5 right-5 sm:top-6 sm:right-8">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="tv-focusable w-10 h-10 rounded-xl border flex items-center justify-center"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>

      {/* Centered Brand + Sign in */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-12">
        <div className="w-full max-w-xs flex flex-col items-center text-center">
          {/* Magenta Brand */}
          <div className="flex flex-col items-center gap-4 mb-9 select-none">
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center"
              style={{
                backgroundColor: 'var(--accent)',
                color: '#ffffff',
              }}
              aria-hidden="true"
            >
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
                <path
                  d="M4.5 18.5V6.5C4.5 5.95 5.15 5.65 5.58 6.02L12 11.6L18.42 6.02C18.85 5.65 19.5 5.95 19.5 6.5V18.5"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <h1
              className="text-3xl font-bold leading-none"
              style={{ color: 'var(--text-primary)' }}
            >
              Magenta
            </h1>
          </div>

          {isLocalPreviewWithoutGoogle ? (
            <button
              type="button"
              data-focused="true"
              onClick={handleLocalDevContinue}
              className="tv-focusable tv-focusable-primary w-full h-13 px-5 rounded-2xl font-semibold text-base text-white inline-flex items-center justify-center gap-2"
              style={{
                backgroundColor: 'var(--accent)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <span>Continue Preview without Google</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={loading}
              data-focused="true"
              onClick={() => void handleGoogleClick()}
              className="tv-focusable w-full h-13 px-5 rounded-2xl border font-semibold text-base inline-flex items-center justify-center gap-3 disabled:opacity-60"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              {loading ? (
                <Loader2 size={20} className="animate-spin" />
              ) : (
                <GoogleLogo />
              )}
              <span>Sign in with Google</span>
            </button>
          )}

          {/* Error / setup notice */}
          {errorMsg && (
            <div
              className="mt-4 w-full rounded-xl border px-3.5 py-2.5 text-left text-xs flex items-start gap-2"
              style={{
                backgroundColor: 'var(--wrong-bg)',
                borderColor: 'var(--wrong-border)',
                color: 'var(--wrong)',
              }}
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {isLocalPreviewWithoutGoogle && (
            <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Preview mode — Google Sign-In works automatically on the live site.
            </p>
          )}
        </div>
      </main>
    </div>
  );
};
