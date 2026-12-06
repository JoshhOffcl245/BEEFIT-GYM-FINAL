import { useCallback, useEffect, useState } from 'react';

const TOKEN_KEY = 'beefit_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) => (token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY));

/** Calls the Beefit API. Throws an Error whose message is safe to show to the user. */
export async function api(path, { method = 'GET', body } = {}) {
  const token = getToken();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Can't reach the server. Check that the Beefit server is running, then try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) window.dispatchEvent(new Event('beefit:logout'));
  if (!res.ok) throw new Error(data.error || `Something went wrong (error ${res.status}). Please try again.`);
  return data;
}

/** Loads data from the API on mount and whenever `path` changes. Pass null to skip. */
export function useApi(path) {
  const [state, setState] = useState({ data: null, loading: Boolean(path), error: null });

  const reload = useCallback(async () => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await api(path);
      setState({ data, loading: false, error: null });
    } catch (err) {
      setState((s) => ({ ...s, loading: false, error: err.message }));
    }
  }, [path]);

  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}
