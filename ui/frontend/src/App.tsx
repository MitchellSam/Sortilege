import { useState, useMemo, useEffect, useCallback } from 'react';
import { FolderOpen, Inbox } from 'lucide-react';
import { toast } from 'sonner';
import { Toaster } from '@/components/ui/sonner';
import { Sidebar } from '@/components/Sidebar';
import { Toolbar } from '@/components/Toolbar';
import { FileTable } from '@/components/FileTable';
import { DetailPanel } from '@/components/DetailPanel';
import { DeleteModal } from '@/components/modals/DeleteModal';
import { fetchStatus, fetchManifest, patchDecisions, putSources } from '@/api/client';
import type { FileRow, AppData, AppStats, FilterState, SortState, Source } from '@/api/types';

// ---------------------------------------------------------------------------
// Loading / empty screens
// ---------------------------------------------------------------------------
function LoadingScreen() {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', height: '100vh', gap: 16,
      color: 'var(--muted)', background: 'var(--bg)',
    }}>
      <div style={{
        width: 48, height: 48, borderRadius: 12,
        background: 'linear-gradient(150deg, var(--accent), #4f46e5)',
        display: 'grid', placeItems: 'center', color: '#fff',
      }}>
        <FolderOpen size={24} strokeWidth={1.8} />
      </div>
      <div style={{ fontSize: 14, color: 'var(--text-2)' }}>Loading manifest…</div>
    </div>
  );
}

function EmptyScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <div style={{
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', height: '100vh', gap: 16,
      color: 'var(--muted)', background: 'var(--bg)',
    }}>
      <div className="empty-ico"><Inbox size={26} /></div>
      <h3 style={{ margin: 0, fontSize: 16, color: 'var(--text-2)' }}>No manifests found</h3>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', textAlign: 'center', maxWidth: 340 }}>
        Run the pipeline first to generate a manifest file, then refresh.
      </p>
      <div style={{
        fontFamily: 'var(--mono)', fontSize: 11, background: 'var(--surface)',
        border: '1px solid var(--border)', borderRadius: 6, padding: '12px 16px',
        color: 'var(--text-2)', lineHeight: 1.7,
      }}>
        <div style={{ color: 'var(--muted)', marginBottom: 4 }}># Quick start</div>
        <div><span style={{ color: 'var(--accent-bright)' }}>python</span> 1_scan.py</div>
        <div><span style={{ color: 'var(--accent-bright)' }}>python</span> 2_dedupe.py</div>
        <div><span style={{ color: 'var(--accent-bright)' }}>python</span> 3_classify.py --tier-max 2</div>
        <div><span style={{ color: 'var(--accent-bright)' }}>python</span> 4_manifest.py</div>
      </div>
      <button onClick={onRetry} style={{
        background: 'var(--surface)', border: '1px solid var(--border)',
        color: 'var(--accent-bright)', padding: '8px 16px',
        borderRadius: 6, fontSize: 13, cursor: 'pointer',
      }}>Refresh</button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main App
// ---------------------------------------------------------------------------
const DEFAULT_APP_DATA: AppData = {
  manifests: [],
  scannedTotal: 0,
  scannedSize: '—',
  recoverable: '—',
  apiCost: 0,
  apiCostCeiling: 10.0,
  categories: [],
};

export default function App() {
  const [rows, setRows] = useState<FileRow[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [appData, setAppData] = useState<AppData>(DEFAULT_APP_DATA);
  const [selectedManifestId, setSelectedManifestId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasData, setHasData] = useState(false);

  const [preset, setPreset] = useState('attention');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterState>({
    category: 'all', action: 'all', tier: 'all', status: 'all', conf: 'all',
  });
  const [sort, setSort] = useState<SortState>({ col: 'confidence', dir: 'asc' });
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{
    ids: string[]; files: FileRow[]; after: () => void;
  } | null>(null);

  // ---- load manifest ----
  const loadManifest = useCallback(async (manifestId: string) => {
    setLoading(true);
    try {
      const data = await fetchManifest(manifestId);
      setRows(data.files ?? []);
      setSources(data.sources ?? []);
      setSelectedManifestId(manifestId);
      setAppData({
        manifests: data.manifests ?? [],
        scannedTotal: data.meta?.scannedTotal ?? 0,
        scannedSize: data.meta?.scannedSize ?? '—',
        recoverable: data.meta?.recoverable ?? '—',
        apiCost: data.meta?.apiCost ?? 0,
        apiCostCeiling: data.meta?.apiCostCeiling ?? 10.0,
        categories: data.categories ?? [],
      });
      setHasData(true);
    } catch (e) {
      console.error('Failed to load manifest:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  // ---- initial load ----
  useEffect(() => {
    fetchStatus()
      .then((data) => {
        if (data.has_data && data.manifests?.length > 0) {
          return loadManifest(data.manifests[0].id);
        }
        setHasData(false);
        setLoading(false);
      })
      .catch(() => { setHasData(false); setLoading(false); });
  }, [loadManifest]);

  // ---- derived stats ----
  const stats = useMemo<AppStats>(() => {
    const s: AppStats = { all: rows.length, pending: 0, approved: 0, rejected: 0, delete: 0, manual: 0, unsorted: 0, attention: 0 };
    rows.forEach((r) => {
      if (r.status === 'pending') s.pending++;
      if (r.status === 'approved') s.approved++;
      if (r.status === 'rejected') s.rejected++;
      if (r.action === 'delete') s.delete++;
      if (r.manual) s.manual++;
      if (r.subcategory === 'unsorted' || r.category === 'misc') s.unsorted++;
      if (r.needsAttention) s.attention++;
    });
    return s;
  }, [rows]);

  // ---- filtering ----
  const filtered = useMemo(() => {
    let out = rows;
    if (preset === 'attention') out = out.filter((r) => r.needsAttention);
    else if (preset === 'approved') out = out.filter((r) => r.status === 'approved');
    else if (preset === 'delete') out = out.filter((r) => r.action === 'delete');
    else if (preset === 'manual') out = out.filter((r) => r.manual);
    else if (preset === 'unsorted') out = out.filter((r) => r.subcategory === 'unsorted' || r.category === 'misc');

    const q = search.trim().toLowerCase();
    if (q) out = out.filter((r) =>
      r.originalPath.toLowerCase().includes(q) || r.proposedName.toLowerCase().includes(q));
    if (filters.category !== 'all') out = out.filter((r) => r.category === filters.category);
    if (filters.action !== 'all') out = out.filter((r) => r.action === filters.action);
    if (filters.tier !== 'all') out = out.filter((r) => String(r.tier) === filters.tier);
    if (filters.status !== 'all') out = out.filter((r) => r.status === filters.status);
    if (filters.conf !== 'all') out = out.filter((r) =>
      filters.conf === 'hi' ? r.confidence >= 80
        : filters.conf === 'mid' ? (r.confidence >= 60 && r.confidence < 80)
        : r.confidence < 60);

    const dir = sort.dir === 'asc' ? 1 : -1;
    const col = sort.col;
    return [...out].sort((a, b) => {
      let av: string | number = a[col] as string | number;
      let bv: string | number = b[col] as string | number;
      if (typeof av === 'string') { av = av.toLowerCase(); bv = String(bv).toLowerCase(); }
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  }, [rows, preset, search, filters, sort]);

  const filteredIds = useMemo(() => new Set(filtered.map((r) => r.id)), [filtered]);
  const visibleSelected = useMemo(() => {
    const s = new Set<string>();
    selected.forEach((id) => { if (filteredIds.has(id)) s.add(id); });
    return s;
  }, [selected, filteredIds]);

  const headState: 'none' | 'some' | 'all' = visibleSelected.size === 0 ? 'none'
    : visibleSelected.size === filtered.length ? 'all' : 'some';

  const activeRow = useMemo(() => rows.find((r) => r.id === activeId) ?? null, [rows, activeId]);

  // ---- actions ----
  const setStatus = useCallback((ids: string[], status: string) => {
    const idSet = new Set(ids);
    setRows((rs) => rs.map((r) => idSet.has(r.id) ? { ...r, status: status as FileRow['status'] } : r));
    if (selectedManifestId) {
      patchDecisions(selectedManifestId, ids.map((id) => ({ id, status }))).catch(console.error);
    }
  }, [selectedManifestId]);

  const applyApprove = useCallback((ids: string[]) => {
    const deleteOnes = rows.filter((r) => ids.includes(r.id) && r.action === 'delete' && r.status !== 'approved');
    const proceed = () => {
      setStatus(ids, 'approved');
      setSelected(new Set());
      toast.success(`Approved ${ids.length.toLocaleString()} proposal${ids.length === 1 ? '' : 's'}`);
    };
    if (deleteOnes.length) {
      setPendingDelete({ ids, files: deleteOnes, after: proceed });
    } else {
      proceed();
    }
  }, [rows, setStatus]);

  const applyReject = useCallback((ids: string[], reset?: boolean) => {
    setStatus(ids, reset ? 'pending' : 'rejected');
    setSelected(new Set());
    if (!reset) toast.error(`Rejected ${ids.length.toLocaleString()} proposal${ids.length === 1 ? '' : 's'}`);
  }, [setStatus]);

  const toggleRow = useCallback((id: string) => {
    setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }, []);

  const headToggle = useCallback(() => {
    setSelected((s) => {
      if (visibleSelected.size === filtered.length && filtered.length) {
        const n = new Set(s); filtered.forEach((r) => n.delete(r.id)); return n;
      }
      const n = new Set(s); filtered.forEach((r) => n.add(r.id)); return n;
    });
  }, [filtered, visibleSelected]);

  const saveSourceDirectories = useCallback((newSources: Source[]) => {
    const dirs = newSources.filter((s) => s.on).map((s) => s.path);
    putSources(dirs).catch(console.error);
  }, []);

  // ---- keyboard shortcuts ----
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT') {
        e.preventDefault();
        (document.querySelector('.search input') as HTMLInputElement)?.focus();
      }
      if (e.key === 'Escape') { setActiveId(null); setPendingDelete(null); }
      if (activeRow && activeRow.status === 'pending' && document.activeElement?.tagName !== 'INPUT') {
        if (e.key.toLowerCase() === 'a') applyApprove([activeRow.id]);
        if (e.key.toLowerCase() === 'r') applyReject([activeRow.id]);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [activeRow, applyApprove, applyReject]);

  if (loading) return <LoadingScreen />;
  if (!hasData) return <EmptyScreen onRetry={() => window.location.reload()} />;

  const selCount = visibleSelected.size;

  return (
    <div className="app">
      <Toaster />
      <Sidebar
        data={appData}
        stats={stats}
        preset={preset}
        setPreset={(p) => { setPreset(p); setSelected(new Set()); }}
        sources={sources}
        setSources={setSources}
        selectedManifestId={selectedManifestId}
        onManifestChange={loadManifest}
        onSaveSource={saveSourceDirectories}
      />

      <div className="workspace">
        <Toolbar
          search={search} setSearch={setSearch}
          filters={filters} setFilters={setFilters}
          selCount={selCount} shown={filtered.length} total={rows.length}
          onBulkApprove={() => applyApprove([...visibleSelected])}
          onBulkReject={() => applyReject([...visibleSelected])}
        />

        <div className="table-wrap">
          <FileTable
            rows={filtered}
            selectedSet={visibleSelected}
            activeId={activeId}
            sort={sort}
            setSort={setSort}
            onToggle={toggleRow}
            onOpen={setActiveId}
            headState={headState}
            onHeadToggle={headToggle}
          />
          {filtered.length === 0 && (
            <div className="empty">
              <div className="empty-ico"><Inbox size={26} /></div>
              <h3>No files match this filter</h3>
              <p>Try a different preset, clear the search, or reset the filters.</p>
              <button onClick={() => {
                setSearch('');
                setFilters({ category: 'all', action: 'all', tier: 'all', status: 'all', conf: 'all' });
                setPreset('all');
              }}>
                Reset filters
              </button>
            </div>
          )}
        </div>

        {activeRow && (
          <DetailPanel
            r={activeRow}
            onClose={() => setActiveId(null)}
            onApprove={(id) => applyApprove([id])}
            onReject={(id, reset) => applyReject([id], reset)}
          />
        )}
      </div>

      {pendingDelete && (
        <DeleteModal
          files={pendingDelete.files}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            const after = pendingDelete.after;
            setPendingDelete(null);
            after();
          }}
        />
      )}
    </div>
  );
}
