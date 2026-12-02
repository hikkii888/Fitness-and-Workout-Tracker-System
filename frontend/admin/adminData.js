import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../src/services/api.js';

/** Load an admin endpoint; `reload()` fetches again. */
export function useAdminData(path) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const [token, setToken] = useState(0);
  useEffect(() => {
    let active = true;
    apiRequest(path)
      .then((data) => { if (active) setState({ data, error: null, loading: false }); })
      .catch((error) => { if (active) setState((current) => ({ ...current, error, loading: false })); });
    return () => { active = false; };
  }, [path, token]);
  const reload = useCallback(() => setToken((value) => value + 1), []);
  return { ...state, reload };
}

export function formatDateTime(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatDay(value) {
  if (!value) return '—';
  const text = String(value);
  // Account timestamps are "YYYY-MM-DD HH:MM:SS" in UTC.
  const date = /^\d{4}-\d{2}-\d{2} /.test(text) ? new Date(`${text.replace(' ', 'T')}Z`) : new Date(text);
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
