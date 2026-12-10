import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';

const ToastContext = createContext(null);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, kind) => {
    const id = Math.random();
    setToasts((list) => [...list.slice(-2), { id, message, kind }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 4000);
  }, []);
  const value = useMemo(() => ({ success: (m) => push(m, 'success'), error: (m) => push(m, 'error') }), [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div key={t.id} role="status" className="pointer-events-auto flex max-w-md items-center gap-2.5 rounded-xl border border-line bg-raised px-4 py-3 text-sm font-medium shadow-xl">
            {t.kind === 'error' ? <AlertCircle className="h-5 w-5 shrink-0 text-owe" /> : <CheckCircle2 className="h-5 w-5 shrink-0 text-owed" />}
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
