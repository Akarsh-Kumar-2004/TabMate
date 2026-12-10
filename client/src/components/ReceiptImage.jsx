import { useEffect, useState } from 'react';
import api from '../services/api.js';

/** Receipt photos are private, so they are fetched with the login token instead of a plain URL. */
export default function ReceiptImage({ id, className, alt }) {
  const [state, setState] = useState({ url: null, error: '' });
  useEffect(() => {
    let url;
    let live = true;
    api.get(`/receipts/${id}/image`, { responseType: 'blob' })
      .then((blob) => {
        if (!live) return;
        url = URL.createObjectURL(blob);
        setState({ url, error: '' });
      })
      .catch(() => live && setState({ url: null, error: 'Image unavailable' }));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id]);

  if (state.error) return <div className={`${className} flex items-center justify-center bg-raised text-sm text-muted`}>{state.error}</div>;
  if (!state.url) return <div className={`${className} animate-pulse bg-raised`} />;
  return <img src={state.url} alt={alt} className={className} />;
}
