import { useState, useEffect } from 'react';
import { usePlayer } from '../context/PlayerContext';

export default function AuthPage() {
  const {
    login,
    register,
    resendVerification,
    pendingVerificationEmail,
    clearPendingVerification,
    clearAuthCallbackError,
    authCallbackError,
  } = usePlayer();

  const [isLogin, setIsLogin] = useState(true);
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const displayedError = error || authCallbackError;

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    setSubmitting(true);

    try {
      const result = isLogin
        ? await login(identifier, password)
        : await register(username, email, password);

      if (!result.success) {
        setError(result.message || 'Authentication failed.');
      } else if (result.requiresVerification) {
        setStatusMessage(result.message || 'Verification email sent.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldown > 0 || submitting) return;
    setError('');
    setStatusMessage('');
    setSubmitting(true);

    try {
      const result = await resendVerification(pendingVerificationEmail);
      if (result.success) {
        setStatusMessage(result.message);
        setResendCooldown(30);
      } else {
        setError(result.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const switchMode = () => {
    setIsLogin((prev) => !prev);
    setError('');
    setStatusMessage('');
    clearAuthCallbackError();
  };

  if (pendingVerificationEmail) {
    return (
      <div className="w-full max-w-md mx-auto mt-20 animate-fade-in">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold tracking-wider text-white arcade-font mb-2">
            FANDOM<span className="text-purple-500">HUB</span>
          </h1>
          <p className="text-slate-400">Account Verification Required</p>
        </div>

        <div className="bg-slate-900/80 border border-slate-700 p-8 rounded-3xl shadow-[0_0_30px_rgba(168,85,247,0.15)] backdrop-blur-sm">
          <h2 className="text-2xl font-bold text-white mb-4 text-center arcade-font">
            VERIFY EMAIL
          </h2>

          <p className="text-slate-300 text-sm text-center mb-6 leading-relaxed">
            We sent a confirmation link to{' '}
            <span className="text-purple-400 font-bold break-all">
              {pendingVerificationEmail}
            </span>
            . Please check your email (and spam folder) and click the
            confirmation link to activate your account.
          </p>

          {displayedError && (
            <div className="bg-red-900/40 border border-red-500 text-red-400 p-3 rounded-lg mb-4 text-sm text-center font-bold">
              {displayedError}
            </div>
          )}

          {statusMessage && (
            <div className="bg-green-900/40 border border-green-500 text-green-400 p-3 rounded-lg mb-4 text-sm text-center font-bold">
              {statusMessage}
            </div>
          )}

          <button
            type="button"
            onClick={handleResend}
            disabled={resendCooldown > 0 || submitting}
            className="w-full bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-600 text-slate-200 font-bold py-2.5 rounded-xl transition-all cursor-pointer"
          >
            {resendCooldown > 0
              ? `Resend Available in ${resendCooldown}s`
              : 'Resend Confirmation Email'}
          </button>

          <div className="mt-6 text-center border-t border-slate-700 pt-4">
            <button
              type="button"
              onClick={() => {
                clearPendingVerification();
                setError('');
                setStatusMessage('');
                setIsLogin(true);
              }}
              className="text-purple-400 font-bold hover:text-purple-300 transition-colors cursor-pointer"
            >
              Back to Login
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto mt-20 animate-fade-in">
      <div className="text-center mb-8">
        <h1 className="text-4xl font-bold tracking-wider text-white arcade-font mb-2">
          FANDOM<span className="text-purple-500">HUB</span>
        </h1>
        <p className="text-slate-400">Insert Coin to Continue</p>
      </div>

      <div className="bg-slate-900/80 border border-slate-700 p-8 rounded-3xl shadow-[0_0_30px_rgba(168,85,247,0.15)] backdrop-blur-sm">
        <h2 className="text-2xl font-bold text-white mb-6 text-center arcade-font">
          {isLogin ? 'PLAYER LOGIN' : 'NEW PLAYER'}
        </h2>

        {displayedError && (
          <div className="bg-red-900/40 border border-red-500 text-red-400 p-3 rounded-lg mb-6 text-sm text-center font-bold animate-pulse">
            {displayedError}
          </div>
        )}

        {statusMessage && (
          <div className="bg-green-900/40 border border-green-500 text-green-400 p-3 rounded-lg mb-6 text-sm text-center font-bold">
            {statusMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {isLogin ? (
            <div>
              <label className="text-xs font-bold text-slate-400 uppercase tracking-widest ml-1 mb-1 block">
                Email or Username
              </label>
              <input
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                autoComplete="username"
                className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all"
                placeholder="e.g. PlayerOne or you@example.com"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest ml-1 mb-1 block">
                  Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all"
                  placeholder="e.g. PlayerOne"
                />
                <p className="text-[11px] text-slate-500 mt-1 ml-1">
                  3–20 chars: letters, numbers, and underscore (_)
                </p>
              </div>

              <div>
                <label className="text-xs font-bold text-slate-400 uppercase tracking-widest ml-1 mb-1 block">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all"
                  placeholder="you@example.com"
                />
              </div>
            </>
          )}

          <div className="mb-2">
            <label className="text-xs font-bold text-slate-400 uppercase tracking-widest ml-1 mb-1 block">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isLogin ? 'current-password' : 'new-password'}
              className="w-full bg-slate-800 border border-slate-600 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500 transition-all"
              placeholder="••••••••"
            />
            {!isLogin && (
              <p className="text-[11px] text-slate-500 mt-1 ml-1">
                Min 8 chars with uppercase, lowercase, number & symbol (@$!%*?&.#_-)
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-purple-600 hover:bg-purple-500 disabled:opacity-60 disabled:hover:scale-100 text-white font-bold py-3 rounded-xl transition-all hover:scale-105 hover:shadow-[0_0_15px_rgba(168,85,247,0.4)] mt-2 cursor-pointer"
          >
            {submitting
              ? 'PROCESSING...'
              : isLogin
                ? 'START GAME'
                : 'CREATE ACCOUNT'}
          </button>
        </form>

        <div className="mt-6 text-center border-t border-slate-700 pt-4">
          <p className="text-slate-400 text-sm">
            {isLogin ? "Don't have an account?" : 'Already have an account?'}
          </p>
          <button
            type="button"
            onClick={switchMode}
            className="text-purple-400 font-bold hover:text-purple-300 transition-colors mt-1 cursor-pointer"
          >
            {isLogin ? 'Register Here' : 'Login Here'}
          </button>
        </div>
      </div>
    </div>
  );
}
