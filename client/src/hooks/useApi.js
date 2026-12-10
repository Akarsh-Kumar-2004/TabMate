import { useCallback, useEffect, useState } from 'react';
import api from '../services/api.js';
import { useData } from '../context/DataContext.jsx';

/** GET `url`, reloading when it changes or when data is refreshed. Pass null to skip. */
export function useApi(url) {
  const { version } = useData();
  const [state, setState] = useState({ url: null, data: null, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;
    let live = true;
    api.get(url)
      .then((data) => live && setState({ url, data, error: null }))
      .catch((error) => live && setState({ url, data: null, error }));
    return () => {
      live = false;
    };
  }, [url, version, attempt]);

  const reload = useCallback(() => setAttempt((a) => a + 1), []);
  const current = state.url === url;
  return { data: current ? state.data : null, error: current ? state.error : null, loading: Boolean(url) && !current, reload };
}
