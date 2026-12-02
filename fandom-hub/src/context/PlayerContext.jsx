import { createContext, useState, useEffect, useContext, useRef, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';
import { validateSignUpForm, validateLoginForm, validateEmail } from '../utils/authValidators';

const PlayerContext = createContext();

// eslint-disable-next-line react-refresh/only-export-components
export const usePlayer = () => useContext(PlayerContext);

const LEGACY_STORAGE_KEYS = ['fandomHubUsers', 'fandomHubCurrentUser'];

const readInitialAuthCallbackError = () => {
  if (typeof window === 'undefined') return '';
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const urlErrorDesc =
    searchParams.get('error_description') ||
    hashParams.get('error_description') ||
    searchParams.get('error') ||
    hashParams.get('error');
  return urlErrorDesc ? decodeURIComponent(urlErrorDesc.replace(/\+/g, ' ')) : '';
};

const mapProfileRow = (row, email = '') => {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    email,
    role: row.role || 'user',
    tickets: typeof row.tickets === 'number' ? row.tickets : 0,
    unlockedGames: Array.isArray(row.unlocked_games) ? row.unlocked_games : [],
    unlockedThemes:
      Array.isArray(row.unlocked_themes) && row.unlocked_themes.length > 0
        ? row.unlocked_themes
        : ['default'],
    unlockedAvatars:
      Array.isArray(row.unlocked_icons) && row.unlocked_icons.length > 0
        ? row.unlocked_icons
        : ['👾'],
    currentTheme: row.active_theme || 'default',
    avatar: row.active_icon || '👾',
  };
};

const clearLegacyLocalState = () => {
  LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
};

const AUTH_QUERY_KEYS = ['code', 'token_hash', 'type', 'error', 'error_code', 'error_description'];
const AUTH_HASH_KEYS = [
  'access_token',
  'refresh_token',
  'expires_in',
  'expires_at',
  'token_type',
  'type',
  'error',
  'error_code',
  'error_description',
];

const cleanAuthParamsFromUrl = () => {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  let changed = false;

  AUTH_QUERY_KEYS.forEach((key) => {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key);
      changed = true;
    }
  });

  const hash = url.hash.replace(/^#/, '');
  if (hash) {
    const hashParams = new URLSearchParams(hash);
    if (AUTH_HASH_KEYS.some((key) => hashParams.has(key))) {
      url.hash = '';
      changed = true;
    }
  }

  if (changed) {
    const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, document.title, cleanUrl || '/');
  }
};

export const PlayerProvider = ({ children }) => {
  const [session, setSession] = useState(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState('');
  const [authCallbackError, setAuthCallbackError] = useState(() =>
    readInitialAuthCallbackError()
  );

  const userRef = useRef(currentUser);
  useEffect(() => {
    userRef.current = currentUser;
  }, [currentUser]);

  const applyUserUpdate = useCallback((updater) => {
    setCurrentUser((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      userRef.current = next;
      return next;
    });
  }, []);

  const syncProfileFromServer = useCallback(async (activeSession) => {
    if (!supabase || !activeSession?.user) return null;

    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', activeSession.user.id)
      .single();

    if (error || !data) {
      return null;
    }

    const mapped = mapProfileRow(data, activeSession.user.email || '');
    applyUserUpdate(mapped);
    return mapped;
  }, [applyUserUpdate]);

  // Initialize auth listener and clean up any verification callback params in URL
  useEffect(() => {
    clearLegacyLocalState();

    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (
      searchParams.has('error') ||
      searchParams.has('error_description') ||
      hashParams.has('error') ||
      hashParams.has('error_description')
    ) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    if (!isSupabaseConfigured || !supabase) {
      queueMicrotask(() => {
        setSessionReady(true);
        setLoading(false);
      });
      return undefined;
    }

    let isMounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!isMounted) return;
      if (error) {
        setAuthCallbackError(error.message);
      }
      setSession(data?.session || null);
      setSessionReady(true);
      cleanAuthParamsFromUrl();
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        cleanAuthParamsFromUrl();
      }
      setSession(nextSession || null);
      setSessionReady(true);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Load verified user profile outside onAuthStateChange to avoid auth lock issues
  useEffect(() => {
    if (!sessionReady) return;

    let cancelled = false;

    const loadUserProfile = async () => {
      if (!session?.user) {
        applyUserUpdate(null);
        setLoading(false);
        return;
      }

      const isVerified = Boolean(session.user.email_confirmed_at);
      if (!isVerified) {
        applyUserUpdate(null);
        setPendingVerificationEmail(session.user.email || '');
        setLoading(false);
        return;
      }

      if (!userRef.current || userRef.current.id !== session.user.id) {
        setLoading(true);
      }
      const profile = await syncProfileFromServer(session);
      if (cancelled) return;

      if (profile) {
        setPendingVerificationEmail('');
        setAuthCallbackError('');
      } else {
        applyUserUpdate(null);
      }
      setLoading(false);
    };

    loadUserProfile();

    return () => {
      cancelled = true;
    };
  }, [session, sessionReady, syncProfileFromServer, applyUserUpdate]);

  const register = async (username, email, password) => {
    if (!isSupabaseConfigured || !supabase) {
      return {
        success: false,
        message: 'Supabase is not configured. Check your .env credentials.',
      };
    }

    setAuthCallbackError('');
    const validation = validateSignUpForm({ username, email, password });
    if (!validation.valid) {
      return { success: false, message: validation.message };
    }

    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    const { data: isAvailable, error: availError } = await supabase.rpc(
      'is_username_available',
      { p_username: cleanUsername }
    );

    if (availError) {
      return {
        success: false,
        message: 'Could not verify username availability. Please try again.',
      };
    }

    if (!isAvailable) {
      return { success: false, message: 'This username is already taken.' };
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: { username: cleanUsername },
        emailRedirectTo: window.location.origin,
      },
    });

    if (error) {
      const lowerMsg = error.message?.toLowerCase() || '';
      if (lowerMsg.includes('already registered') || lowerMsg.includes('already exists')) {
        return { success: false, message: 'An account with this email already exists.' };
      }
      if (lowerMsg.includes('database error saving new user')) {
        return { success: false, message: 'This username is already taken.' };
      }
      return { success: false, message: error.message || 'Sign up failed.' };
    }

    // Supabase returns an empty identities array when email is already registered & confirmed
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { success: false, message: 'An account with this email already exists.' };
    }

    if (!data?.session) {
      setPendingVerificationEmail(cleanEmail);
      return {
        success: true,
        requiresVerification: true,
        email: cleanEmail,
        message:
          'Account created! Please check your email (and spam folder) and click the confirmation link to activate your account.',
      };
    }

    return { success: true };
  };

  const login = async (identifier, password) => {
    if (!isSupabaseConfigured || !supabase) {
      return {
        success: false,
        message: 'Supabase is not configured. Check your .env credentials.',
      };
    }

    setAuthCallbackError('');
    const validation = validateLoginForm({ identifier, password });
    if (!validation.valid) {
      return { success: false, message: validation.message };
    }

    const cleanIdentifier = identifier.trim();
    let targetEmail = cleanIdentifier.toLowerCase();

    if (!cleanIdentifier.includes('@')) {
      const { data: resolvedEmail, error: lookupError } = await supabase.rpc(
        'get_login_email',
        { p_username: cleanIdentifier }
      );

      if (lookupError || !resolvedEmail) {
        return { success: false, message: 'Invalid username or password.' };
      }
      targetEmail = resolvedEmail;
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: targetEmail,
      password,
    });

    if (error) {
      const lowerMsg = error.message?.toLowerCase() || '';
      if (lowerMsg.includes('email not confirmed')) {
        setPendingVerificationEmail(targetEmail);
        return {
          success: false,
          requiresVerification: true,
          email: targetEmail,
          message: 'Please verify your email address before logging in.',
        };
      }
      return { success: false, message: 'Invalid login credentials.' };
    }

    if (data?.user && !data.user.email_confirmed_at) {
      await supabase.auth.signOut();
      setPendingVerificationEmail(targetEmail);
      return {
        success: false,
        requiresVerification: true,
        email: targetEmail,
        message: 'Please verify your email address before logging in.',
      };
    }

    setAuthCallbackError('');
    return { success: true };
  };

  const resendVerification = async (email) => {
    if (!isSupabaseConfigured || !supabase) {
      return { success: false, message: 'Supabase is not configured.' };
    }

    const cleanEmail = (email || pendingVerificationEmail || '').trim().toLowerCase();
    const emailCheck = validateEmail(cleanEmail);
    if (!emailCheck.valid) {
      return { success: false, message: emailCheck.error };
    }

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });

    if (error) {
      return { success: false, message: error.message || 'Could not resend verification email.' };
    }

    return {
      success: true,
      message: `A fresh confirmation link was sent to ${cleanEmail}. Check your inbox and spam folder.`,
    };
  };

  const clearPendingVerification = () => {
    setPendingVerificationEmail('');
    setAuthCallbackError('');
  };

  const clearAuthCallbackError = () => {
    setAuthCallbackError('');
  };

  const logout = async () => {
    applyUserUpdate(null);
    setPendingVerificationEmail('');
    clearLegacyLocalState();
    if (supabase) {
      await supabase.auth.signOut();
    }
  };

  const runProfileRpc = useCallback(
    async (rpcName, params = {}) => {
      if (!supabase || !userRef.current) return null;
      const { data, error } = await supabase.rpc(rpcName, params);
      if (error || !data) {
        await syncProfileFromServer(session);
        return { ok: false, error };
      }
      const updated = mapProfileRow(data, userRef.current?.email || session?.user?.email || '');
      applyUserUpdate(updated);
      return { ok: true, user: updated };
    },
    [applyUserUpdate, session, syncProfileFromServer]
  );

  const addTickets = (amount) => {
    const numericAmount = Number(amount);
    if (!userRef.current || !Number.isFinite(numericAmount) || numericAmount <= 0) return;

    applyUserUpdate((prev) =>
      prev ? { ...prev, tickets: prev.tickets + numericAmount } : prev
    );
    void runProfileRpc('award_tickets', { p_amount: Math.floor(numericAmount) });
  };

  const buyUnlockItem = (category, itemId, cost, checkUnlocked, applyLocal) => {
    const user = userRef.current;
    if (!user || user.tickets < cost || checkUnlocked(user)) {
      return false;
    }

    applyUserUpdate((prev) => (prev ? applyLocal(prev, cost, itemId) : prev));
    void runProfileRpc('purchase_unlock', { p_category: category, p_item_id: itemId });
    return true;
  };

  const buyAvatar = (avatar, cost) =>
    buyUnlockItem(
      'icon',
      avatar,
      cost,
      (u) => u.unlockedAvatars?.includes(avatar),
      (u, price, id) => ({
        ...u,
        tickets: u.tickets - price,
        unlockedAvatars: [...(u.unlockedAvatars || ['👾']), id],
      })
    );

  const equipAvatar = (avatar) => {
    const user = userRef.current;
    if (!user || !user.unlockedAvatars?.includes(avatar)) return;

    applyUserUpdate((prev) => (prev ? { ...prev, avatar } : prev));
    void runProfileRpc('equip_item', { p_category: 'icon', p_item_id: avatar });
  };

  const buyTheme = (theme, cost) =>
    buyUnlockItem(
      'theme',
      theme,
      cost,
      (u) => (u.unlockedThemes || ['default']).includes(theme),
      (u, price, id) => ({
        ...u,
        tickets: u.tickets - price,
        unlockedThemes: [...(u.unlockedThemes || ['default']), id],
      })
    );

  const equipTheme = (theme) => {
    const user = userRef.current;
    const unlockedT = user?.unlockedThemes || ['default'];
    if (!user || !unlockedT.includes(theme)) return;

    applyUserUpdate((prev) => (prev ? { ...prev, currentTheme: theme } : prev));
    void runProfileRpc('equip_item', { p_category: 'theme', p_item_id: theme });
  };

  const buyGame = (gameId, cost) =>
    buyUnlockItem(
      'game',
      gameId,
      cost,
      (u) => (u.unlockedGames || []).includes(gameId),
      (u, price, id) => ({
        ...u,
        tickets: u.tickets - price,
        unlockedGames: [...(u.unlockedGames || []), id],
      })
    );

  // Alias preserved for GameSuggestions.jsx compatibility
  const unlockGame = buyGame;

  // Admin-only actions (enforced by UI mount AND PostgreSQL assert_is_admin())
  const adminAdjustTickets = async (delta) => {
    if (userRef.current?.role !== 'admin') {
      return { success: false, message: 'Forbidden: admin access required.' };
    }
    const res = await runProfileRpc('admin_adjust_tickets', { p_delta: Number(delta) || 0 });
    return res?.ok
      ? { success: true }
      : { success: false, message: res?.error?.message || 'Failed to update tickets.' };
  };

  const adminSetTickets = async (amount) => {
    if (userRef.current?.role !== 'admin') {
      return { success: false, message: 'Forbidden: admin access required.' };
    }
    const res = await runProfileRpc('admin_set_tickets', {
      p_tickets: Math.max(0, Math.floor(Number(amount) || 0)),
    });
    return res?.ok
      ? { success: true }
      : { success: false, message: res?.error?.message || 'Failed to set tickets.' };
  };

  const adminToggleUnlock = async (category, itemId, unlock) => {
    if (userRef.current?.role !== 'admin') {
      return { success: false, message: 'Forbidden: admin access required.' };
    }
    const res = await runProfileRpc('admin_toggle_unlock', {
      p_category: category,
      p_item_id: itemId,
      p_unlock: Boolean(unlock),
    });
    return res?.ok
      ? { success: true }
      : { success: false, message: res?.error?.message || 'Failed to toggle unlock.' };
  };

  const adminResetProfile = async () => {
    if (userRef.current?.role !== 'admin') {
      return { success: false, message: 'Forbidden: admin access required.' };
    }
    const res = await runProfileRpc('admin_reset_profile');
    return res?.ok
      ? { success: true }
      : { success: false, message: res?.error?.message || 'Failed to reset profile.' };
  };

  return (
    <PlayerContext.Provider
      value={{
        currentUser,
        loading,
        pendingVerificationEmail,
        authCallbackError,
        register,
        login,
        resendVerification,
        clearPendingVerification,
        clearAuthCallbackError,
        logout,
        addTickets,
        buyAvatar,
        equipAvatar,
        buyTheme,
        equipTheme,
        buyGame,
        unlockGame,
        adminAdjustTickets,
        adminSetTickets,
        adminToggleUnlock,
        adminResetProfile,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
};
