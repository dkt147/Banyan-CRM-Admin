import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { apiRequest, wakeServer, API_BASE_URL } from "../api";
import { setLoginNotice } from "../utils/loginNotice";

const ACCESS_TOKEN_KEY = "banyan_access_token";
const USER_KEY = "banyan_user";
// The CRM (vercel.app) and API (onrender.com) are different sites, so Safari/iPad blocks the
// httpOnly refresh cookie and users were signed out when the 15-minute access token expired.
// When the backend also returns refreshToken in the body, keep it here and send it on refresh.
const REFRESH_TOKEN_KEY = "banyan_refresh_token";
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v) localStorage.setItem(k, v); } catch { /* ignore */ } },
  remove(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } },
};
const AuthContext = createContext(null);

function readStoredUser() {
  try {
    const v = localStorage.getItem(USER_KEY);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [accessToken, setAccessToken] = useState(() =>
    localStorage.getItem(ACCESS_TOKEN_KEY),
  );
  const [user, setUser] = useState(readStoredUser);
  const [isLoading, setIsLoading] = useState(true);

  const persistSession = useCallback((token, nextUser, refreshToken) => {
    if (refreshToken) store.set(REFRESH_TOKEN_KEY, refreshToken);
    localStorage.setItem(ACCESS_TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setAccessToken(token);
    setUser(nextUser);
  }, []);

  // Refresh the signed-in user after a profile change (e.g. saved views in preferences).
  const updateUser = useCallback((nextUser) => {
    if (!nextUser) return;
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setUser(nextUser);
  }, []);

  const clearSession = useCallback(() => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    store.remove(REFRESH_TOKEN_KEY);
    setAccessToken(null);
    setUser(null);
  }, []);

  // One refresh at a time: refresh tokens rotate, so parallel 401s must share one request.
  const refreshing = useRef(null);
  const refreshSession = useCallback(() => {
    if (refreshing.current) return refreshing.current;
    refreshing.current = (async () => {
      const stored = store.get(REFRESH_TOKEN_KEY);
      const payload = await apiRequest("/auth/refresh", {
        method: "POST",
        body: stored ? { refreshToken: stored } : {},
      });
      const token = payload?.data?.accessToken;
      const nextUser = payload?.data?.user;
      if (!token || !nextUser)
        throw new Error("Refresh response did not contain a valid session.");
      persistSession(token, nextUser, payload?.data?.refreshToken);
      return token;
    })().finally(() => { refreshing.current = null; });
    return refreshing.current;
  }, [persistSession]);

  const request = useCallback(
    async (path, options = {}) => {
      const token = accessToken;
      // 23 Dec (client: "data loading not always working"): a page load (GET) that fails on a
      // network error, a server restart (502/503/504) or a rate limit (429) is retried up to twice
      // after a short wait. Saves (POST/PATCH/DELETE) are never retried, so nothing is done twice.
      const isRead = !options.method || String(options.method).toUpperCase() === "GET";
      const transient = (e) => !e?.status || [429, 502, 503, 504].includes(e.status);
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const attempt = async (tok) => {
        for (let i = 0; ; i += 1) {
          try {
            return await apiRequest(path, { ...options, token: tok });
          } catch (e) {
            if (!isRead || i >= 3 || !transient(e) || e?.name === "AbortError" || options.signal?.aborted) throw e;
            // Unreachable or restarting: wait until the server answers /health (up to 2 minutes
            // while Render wakes it), then try again. A rate limit just waits briefly.
            if (e?.status === 429) await wait(2000);
            else if (!(await wakeServer())) throw e;
            else await wait(300 * (i + 1));
          }
        }
      };
      try {
        return await attempt(token);
      } catch (error) {
        if (
          error?.status === 401 &&
          path !== "/auth/refresh" &&
          path !== "/auth/login"
        ) {
          try {
            const nextToken = await refreshSession();
            return await apiRequest(path, { ...options, token: nextToken });
          } catch (refreshError) {
            // Only an invalid session signs the user out. A rate limit (429), a server
            // error or a network failure keeps the session so the user can retry.
            if ([400, 401, 403].includes(refreshError?.status)) {
              // 401 SESSION_ENDED: the password was changed (here or by an admin) after this sign-in.
              if (error?.payload?.code === "SESSION_ENDED") setLoginNotice(error.message || "Your password was changed. Please sign in again.");
              clearSession();
            }
            throw refreshError?.status === 429 ? refreshError : error;
          }
        }
        throw error;
      }
    },
    [accessToken, clearSession, refreshSession],
  );

  const loadCurrentUser = useCallback(
    async (token) => {
      try {
        const payload = await apiRequest("/auth/me", { token });
        const currentUser = payload?.data?.user;
        if (currentUser) {
          localStorage.setItem(USER_KEY, JSON.stringify(currentUser));
          setUser(currentUser);
        }
        return true;
      } catch (error) {
        if (error?.status === 401) {
          try {
            await refreshSession();
            return true;
          } catch (refreshError) {
            if (![400, 401, 403].includes(refreshError?.status)) return true;
          }
        } else if (error?.status !== 403) {
          // Rate limit, server or network error: keep the stored session.
          return true;
        }
        clearSession();
        return false;
      }
    },
    [clearSession, refreshSession],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = localStorage.getItem(ACCESS_TOKEN_KEY);
      if (token) await loadCurrentUser(token);
      if (!cancelled) setIsLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [loadCurrentUser]);

  const login = useCallback(
    async (email, password) => {
      const payload = await apiRequest("/auth/login", {
        method: "POST",
        body: { email, password },
      });
      const token = payload?.data?.accessToken;
      const nextUser = payload?.data?.user;
      if (!token || !nextUser)
        throw new Error("Login response did not contain a valid session.");
      persistSession(token, nextUser, payload?.data?.refreshToken);
      return nextUser;
    },
    [persistSession],
  );

  const logout = useCallback(async () => {
    try {
      const stored = store.get(REFRESH_TOKEN_KEY);
      await apiRequest("/auth/logout", { method: "POST", body: stored ? { refreshToken: stored } : {} });
    } catch {}
    clearSession();
  }, [clearSession]);

  const value = useMemo(
    () => ({
      accessToken,
      user,
      isLoading,
      isAuthenticated: Boolean(accessToken && user),
      login,
      logout,
      request,
      refreshSession,
      updateUser,
      apiBaseUrl: API_BASE_URL,
    }),
    [accessToken, user, isLoading, login, logout, request, refreshSession, updateUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
