'use client';

import { useEffect, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { api, currentDealerId, errorMessage } from '@/lib/api';
import { useDealer } from '@/components/dealer-context';
import { useDealerApi } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { Badge, ErrorNote, Modal, Notice } from '@/components/ui';

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function Import() {
  const { dealerId } = useDealer();
  const history = useDealerApi<any[]>('/dealer/inventory/imports', dealerId);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  // Poll while an import is running
  useEffect(() => {
    if (!history.data?.some((i) => ['QUEUED', 'PROCESSING'].includes(i.status))) return;
    const t = setTimeout(history.reload, 2000);
    return () => clearTimeout(t);
  }, [history.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const downloadTemplate = async () => {
    const res = await fetch('/api/v1/dealer/inventory/template.csv', { headers: { 'x-dealer-id': currentDealerId() ?? '' }, credentials: 'include' });
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'inventory-template.csv';
    a.click();
  };

  return (
    <div className="space-y-6">
      <h1 className="h1">Bulk import</h1>
      <div className="card space-y-3 p-5 text-sm">
        <p>Upload a CSV or Excel (.xlsx) file with one vehicle per row. Rows with an existing <code>stock_ref</code> update that vehicle; new refs create vehicles. Brand, model and variant names must match our catalogue. Photos can be given as <code>|</code>-separated URLs.</p>
        <p>Set <code>submit</code> to <code>true</code> to publish immediately (subject to your verification status and the approval policy).</p>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-secondary" onClick={downloadTemplate}><Download size={16} /> Download template</button>
          <label className="btn btn-primary cursor-pointer">
            <Upload size={16} /> {busy ? 'Uploading…' : 'Upload file'}
            <input
              type="file"
              className="sr-only"
              accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              disabled={busy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setBusy(true);
                setErr(null);
                try {
                  const fd = new FormData();
                  fd.append('file', file);
                  await api('/dealer/inventory/import', { method: 'POST', form: fd, dealer: true });
                  history.reload();
                } catch (x) {
                  setErr(errorMessage(x));
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
        </div>
        <ErrorNote error={err} />
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>File</th><th>Uploaded</th><th>Status</th><th className="text-right">Rows</th><th className="text-right">Created</th><th className="text-right">Updated</th><th className="text-right">Errors</th><th /></tr></thead>
          <tbody>
            {history.data?.map((i) => (
              <tr key={i.id}>
                <td>{i.fileName}</td>
                <td className="text-xs">{dateTime(i.createdAt)}</td>
                <td><Badge value={i.status} /></td>
                <td className="text-right">{i.totalRows}</td>
                <td className="text-right">{i.createdRows}</td>
                <td className="text-right">{i.updatedRows}</td>
                <td className="text-right">{i.errorRows}</td>
                <td>{i.errorRows > 0 && <button className="text-brand-700" onClick={async () => setDetail(await api(`/dealer/inventory/imports/${i.id}`, { dealer: true }))}>View errors</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {history.data?.length === 0 && <p className="muted p-4">No imports yet.</p>}
      </div>
      <Modal open={!!detail} onClose={() => setDetail(null)} title="Import errors" wide>
        {detail && (
          <>
            <Notice tone="warn">Fix these rows and upload the file again — successful rows will be updated, not duplicated.</Notice>
            <table className="table mt-3">
              <thead><tr><th>Row</th><th>Stock ref</th><th>Error</th></tr></thead>
              <tbody>{(detail.errors as any[]).map((e, i) => <tr key={i}><td>{e.row}</td><td>{e.stockRef ?? e.ref ?? '—'}</td><td>{e.message ?? e.error}</td></tr>)}</tbody>
            </table>
          </>
        )}
      </Modal>
    </div>
  );
}
