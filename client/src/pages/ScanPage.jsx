import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Camera, ImagePlus } from 'lucide-react';
import api from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useData } from '../context/DataContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import ExpenseForm from '../features/expense/ExpenseForm.jsx';
import { Empty, ErrorState, ListSkeleton, PageHeader, Spinner } from '../components/ui.jsx';

const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export default function ScanPage() {
  const [params] = useSearchParams();
  const groups = useApi('/groups');
  const status = useApi('/assistant/status');
  const [chosen, setChosen] = useState(params.get('group') || '');
  const groupId = chosen || groups.data?.groups[0]?.id || '';
  const group = useApi(groupId ? `/groups/${groupId}` : null);
  const [image, setImage] = useState(null);
  const [progress, setProgress] = useState(null);
  const [scan, setScan] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { refresh } = useData();
  const toast = useToast();

  useEffect(() => () => image && URL.revokeObjectURL(image.url), [image]);

  const pick = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!TYPES.includes(file.type)) return setError('Use a JPG, PNG or WebP image.');
    if (file.size > 8 * 1024 * 1024) return setError('The image must be smaller than 8 MB.');
    setError('');
    setScan(null);
    setImage({ file, url: URL.createObjectURL(file) });
  };

  const read = async () => {
    setError('');
    setProgress(0);
    const body = new FormData();
    body.append('groupId', groupId);
    body.append('receipt', image.file);
    try {
      setScan(await api.post('/receipts/scan', body, { onUploadProgress: (p) => setProgress(Math.round((p.loaded / p.total) * 100)) }));
    } catch (err) {
      setError(err.message);
    }
    setProgress(null);
  };

  const save = async (expense) => {
    const data = await api.post('/receipts/confirm', { groupId, expense, reviewed: true });
    toast.success('Bill saved');
    refresh();
    navigate(`/expenses/${data.expense._id}`);
  };

  if (groups.loading) return <ListSkeleton />;
  if (groups.error) return <ErrorState error={groups.error} onRetry={groups.reload} />;
  if (!groups.data.groups.length) return <Empty emoji="🧾" title="Create a group first" text="A scanned bill is split between the members of a group." to="/" action="Go to groups" />;

  return (
    <>
      <PageHeader back="/" title="Smart bill split" />

      {status.data && !status.data.aiEnabled && (
        <p className="mb-4 rounded-xl border border-warn/60 bg-warn/10 p-3 text-sm">
          <b>Demo mode.</b> No AI key is configured, so scanning returns sample items instead of reading your photo.
        </p>
      )}

      <label className="label" htmlFor="scan-group">Split in group</label>
      <select id="scan-group" className="input mb-4" value={groupId} onChange={(e) => { setChosen(e.target.value); setScan(null); }}>
        {groups.data.groups.map((g) => <option key={g.id} value={g.id}>{g.emoji} {g.name}</option>)}
      </select>

      {image && <img src={image.url} alt="Your bill" className={`card mb-4 w-full object-contain ${scan ? 'max-h-56' : 'max-h-96'}`} />}

      {!scan && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label className="card flex cursor-pointer flex-col items-center gap-2 py-6 font-medium focus-within:ring-2 focus-within:ring-accent hover:bg-raised">
              <Camera className="h-8 w-8 text-accent" /> Take a photo
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={pick} />
            </label>
            <label className="card flex cursor-pointer flex-col items-center gap-2 py-6 font-medium focus-within:ring-2 focus-within:ring-accent hover:bg-raised">
              <ImagePlus className="h-8 w-8 text-accent" /> Upload image
              <input type="file" accept={TYPES.join(',')} className="sr-only" onChange={pick} />
            </label>
          </div>
          {image && (
            <button className="btn-primary mt-4 w-full text-base" onClick={read} disabled={progress !== null}>
              {progress !== null && <Spinner />}
              {progress === null ? 'Read this bill' : progress < 100 ? `Uploading ${progress}%` : 'Reading the bill…'}
            </button>
          )}
          {progress !== null && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-raised" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-accent transition-all" style={{ width: `${progress}%` }} />
            </div>
          )}
          <p className="mt-4 text-center text-sm text-muted">
            No bill to hand? <Link className="font-semibold text-accent" to={`/groups/${groupId}/expenses/new?split=ITEMIZED`}>Enter items yourself</Link>
          </p>
        </>
      )}

      {error && <p role="alert" className="mt-4 text-owe">{error}</p>}

      {scan && group.data && (
        <>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-medium">Review the bill</h2>
            <button className="btn-soft" onClick={() => { setScan(null); setImage(null); }}>Start over</button>
          </div>
          {scan.receipt.warnings.length > 0 && (
            <ul role="alert" className="mb-4 space-y-1 rounded-xl border border-warn/60 bg-warn/10 p-3 text-sm">
              {scan.receipt.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}
          <ExpenseForm
            key={scan.receiptId}
            group={group.data.group}
            initial={{
              title: scan.receipt.merchant || 'Scanned bill',
              category: 'Food',
              date: scan.receipt.date || undefined,
              splitType: 'ITEMIZED',
              items: scan.receipt.items,
              taxAmount: scan.receipt.taxAmount,
              serviceCharge: scan.receipt.serviceCharge,
              tipAmount: scan.receipt.tipAmount,
              discountAmount: scan.receipt.discountAmount,
              receiptId: scan.receiptId,
            }}
            printedTotal={scan.receipt.total}
            submitLabel="Confirm and save"
            onSubmit={save}
          />
        </>
      )}
      {scan && !group.data && <ListSkeleton />}
    </>
  );
}
