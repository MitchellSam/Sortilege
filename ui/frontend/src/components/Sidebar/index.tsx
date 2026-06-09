import { useState } from 'react';
import {
  FolderOpen, Layers, ChevronDown, ChevronRight,
  AlertTriangle, CheckCircle2, Trash2, Wrench, Inbox, Plus, X,
} from 'lucide-react';
import {
  Select, SelectContent, SelectItem, SelectTrigger,
} from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Input } from '@/components/ui/input';
import { CheckboxAtom } from '@/components/primitives';
import type { AppData, AppStats, ManifestListItem, Source, CategoryNode } from '@/api/types';

function fmt(n: number) { return n.toLocaleString('en-US'); }

function RunSelect({
  manifests, selectedId, onSelect,
}: { manifests: ManifestListItem[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const cur = manifests.find((m) => m.id === selectedId) ?? manifests[0];
  if (!cur) return null;
  return (
    <Select value={selectedId ?? ''} onValueChange={onSelect}>
      <SelectTrigger className="w-full h-auto py-2 px-2.5 flex-col items-start gap-0.5">
        <div className="flex items-center gap-2 w-full">
          <Layers size={13} className="text-[var(--accent-bright)] shrink-0" />
          <div className="flex-1 min-w-0 text-left">
            <div className="run-name">{cur.run} · manifest {cur.id}</div>
            <div className="run-meta">{cur.ts} · {fmt(cur.files)} files</div>
          </div>
          <ChevronDown size={13} className="shrink-0 opacity-50" />
        </div>
      </SelectTrigger>
      <SelectContent>
        {manifests.map((m) => (
          <SelectItem key={m.id} value={m.id}>
            <div className="flex flex-col gap-0.5 text-left">
              <span>{m.run} · {m.id}</span>
              <span style={{ fontSize: 10.5, color: 'var(--muted)', fontFamily: 'var(--mono)' }}>
                {m.ts} · {fmt(m.files)} files · {m.note}
              </span>
            </div>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Stat({ val, lbl, cls }: { val: string; lbl: string; cls?: string }) {
  return (
    <div className="stat">
      <div className={`stat-val ${cls ?? ''}`}>{val}</div>
      <div className="stat-lbl">{lbl}</div>
    </div>
  );
}

function CategoryTree({ categories }: { categories: CategoryNode[] }) {
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({ photos: true });
  const toggle = (key: string) => setOpenMap((o) => ({ ...o, [key]: !o[key] }));
  return (
    <div>
      {categories.map((c) => {
        const isOpen = openMap[c.key];
        const total = c.children.reduce((s, ch) => s + ch[1], 0);
        return (
          <Collapsible key={c.key} open={isOpen} onOpenChange={() => toggle(c.key)}>
            <CollapsibleTrigger asChild>
              <button className="tree-row">
                <span className={`tree-chev ${isOpen ? 'open' : ''}`}>
                  <ChevronRight size={13} />
                </span>
                <span className="tree-dot" style={{ background: c.color }} />
                <span className="tree-name">{c.label}</span>
                <span className="tree-count">{fmt(total)}</span>
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              {c.children.map((ch) => (
                <button className="tree-row child" key={ch[0]}>
                  <span className="tree-name">{ch[0]}</span>
                  <span className="tree-count">{fmt(ch[1])}</span>
                </button>
              ))}
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </div>
  );
}

function Sources({
  sources, setSources, onSaveSource,
}: {
  sources: Source[];
  setSources: (s: Source[]) => void;
  onSaveSource?: (s: Source[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [val, setVal] = useState('');

  const commit = () => {
    const v = val.trim();
    if (v) {
      const next = [...sources, { path: v, on: true }];
      setSources(next);
      onSaveSource?.(next);
    }
    setVal(''); setAdding(false);
  };
  const toggle = (i: number) => {
    const next = sources.map((x, j) => j === i ? { ...x, on: !x.on } : x);
    setSources(next); onSaveSource?.(next);
  };
  const remove = (i: number) => {
    const next = sources.filter((_, j) => j !== i);
    setSources(next); onSaveSource?.(next);
  };

  return (
    <div className="sources">
      <div className="sb-label" style={{ padding: '0 4px 8px' }}>Source Directories</div>
      {sources.map((s, i) => (
        <div className={`src-row ${s.on ? '' : 'off'}`} key={i}>
          <CheckboxAtom on={s.on} onClick={() => toggle(i)} />
          <span className="src-path" title={s.path}>{s.path}</span>
          <button className="src-x" onClick={() => remove(i)} title="Remove">
            <X size={13} />
          </button>
        </div>
      ))}
      {adding ? (
        <div className="src-input-wrap">
          <Input
            autoFocus
            placeholder="C:\path\to\folder"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit();
              if (e.key === 'Escape') { setAdding(false); setVal(''); }
            }}
            onBlur={commit}
          />
        </div>
      ) : (
        <button className="src-add" onClick={() => setAdding(true)}>
          <Plus size={14} />Add Directory
        </button>
      )}
    </div>
  );
}

function Section({
  title, defaultOpen = true, right, children,
}: { title: string; defaultOpen?: boolean; right?: React.ReactNode; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="sb-section">
      <CollapsibleTrigger asChild>
        <button className="sb-toggle">
          <span className={`sec-chev ${open ? 'open' : ''}`}><ChevronRight size={11} /></span>
          <span className="sb-toggle-title">{title}</span>
          {right && <span className="sb-toggle-right">{right}</span>}
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent className="sb-section-body">{children}</CollapsibleContent>
    </Collapsible>
  );
}

const PRESET_ICONS = {
  attention: AlertTriangle,
  all: Layers,
  approved: CheckCircle2,
  delete: Trash2,
  manual: Wrench,
  unsorted: Inbox,
} as const;

export interface SidebarProps {
  data: AppData;
  stats: AppStats;
  preset: string;
  setPreset: (p: string) => void;
  sources: Source[];
  setSources: (s: Source[]) => void;
  selectedManifestId: string | null;
  onManifestChange: (id: string) => void;
  onSaveSource: (s: Source[]) => void;
}

export function Sidebar({
  data, stats, preset, setPreset, sources, setSources,
  selectedManifestId, onManifestChange, onSaveSource,
}: SidebarProps) {
  const presets = [
    { key: 'attention', label: 'Needs Attention', count: stats.attention },
    { key: 'all', label: 'All Files', count: stats.all },
    { key: 'approved', label: 'Approved', count: stats.approved },
    { key: 'delete', label: 'Delete Candidates', count: stats.delete },
    { key: 'manual', label: 'Manual Review', count: stats.manual },
    { key: 'unsorted', label: 'Unsorted', count: stats.unsorted },
  ];

  return (
    <aside className="sidebar">
      <div className="sb-head">
        <div className="sb-logo"><FolderOpen size={16} strokeWidth={1.9} /></div>
        <div>
          <div className="sb-title">Sortilege</div>
          <div className="sb-sub">review · localhost:8000</div>
        </div>
      </div>

      <div className="sb-run">
        <div className="sb-label" style={{ padding: '0 2px 6px' }}>Reviewing Run</div>
        <RunSelect
          manifests={data.manifests ?? []}
          selectedId={selectedManifestId}
          onSelect={onManifestChange}
        />
      </div>

      <div className="sb-scroll">
        <Section title="Run Summary">
          <div className="stat-grid">
            <div className="stat wide">
              <div>
                <div className="stat-val">{fmt(data.scannedTotal ?? 0)}</div>
                <div className="stat-lbl">Files scanned</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="stat-val" style={{ fontSize: 14 }}>{data.scannedSize ?? '—'}</div>
                <div className="stat-lbl">On disk</div>
              </div>
            </div>
            <Stat val={fmt(stats.pending)} lbl="Awaiting review" cls="warn" />
            <Stat val={fmt(stats.approved)} lbl="Approved" cls="ok" />
            <Stat val={fmt(stats.rejected)} lbl="Rejected" cls="no" />
            <Stat val={fmt(stats.delete)} lbl="Delete candidates" cls="del" />
            <div className="stat wide" style={{ display: 'block' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <div>
                  <span className="stat-val" style={{ fontSize: 14 }}>${(data.apiCost ?? 0).toFixed(2)}</span>
                  <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 6 }}>/ ${(data.apiCostCeiling ?? 10).toFixed(2)} ceiling</span>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="stat-val" style={{ fontSize: 14, color: '#fb7185' }}>{data.recoverable ?? '—'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                <span className="stat-lbl">API cost</span>
                <span className="stat-lbl">recoverable</span>
              </div>
              <div className="cost-bar" style={{ marginTop: 7 }}>
                <div style={{ width: `${Math.min(100, ((data.apiCost ?? 0) / (data.apiCostCeiling ?? 10)) * 100)}%` }} />
              </div>
            </div>
          </div>
        </Section>

        <Section title="Filters">
          {presets.map((p) => {
            const IconComp = PRESET_ICONS[p.key as keyof typeof PRESET_ICONS];
            return (
              <button
                key={p.key}
                className={`preset ${preset === p.key ? 'active' : ''}`}
                onClick={() => setPreset(p.key)}
              >
                <span className="ico">{IconComp && <IconComp size={15} />}</span>
                <span className="preset-name">{p.label}</span>
                <span className="preset-count">{fmt(p.count)}</span>
              </button>
            );
          })}
        </Section>

        <Section title="Proposed Taxonomy">
          <CategoryTree categories={data.categories ?? []} />
        </Section>
      </div>

      <Sources sources={sources} setSources={setSources} onSaveSource={onSaveSource} />
    </aside>
  );
}
