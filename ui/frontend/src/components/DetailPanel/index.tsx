import type { LucideIcon } from 'lucide-react';
import {
  X, File, Move, Copy, GitBranch, Terminal, Layers, CheckCircle2,
  Folder, FileText, ImageIcon, Film, Archive, Code2, Package,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CAT_COLOR, CategoryPill, ActionBadge, StatusBadge, Tier, Confidence } from '@/components/primitives';
import type { FileRow } from '@/api/types';

const FILE_ICONS: Record<string, LucideIcon> = {
  folder: Folder, 'file-text': FileText, image: ImageIcon, film: Film,
  archive: Archive, code: Code2, package: Package, git: GitBranch, file: File,
};

function landscape(seed: number, dim: boolean) {
  const palettes = [
    ['#1e3a5f', '#2d6e8e', '#5aa9b8', '#e8c07d', '#f4d9a0'],
    ['#2b1f3a', '#4a3a6b', '#7b6ca8', '#d98a78', '#f0b59a'],
    ['#16302b', '#27513f', '#4e8c6a', '#a9c97e', '#dfe8b0'],
  ];
  const p = palettes[seed % palettes.length];
  const dark = dim ? 0.82 : 1;
  return `data:image/svg+xml;utf8,` + encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='240' viewBox='0 0 320 240'>
      <defs><linearGradient id='s' x1='0' y1='0' x2='0' y2='1'>
        <stop offset='0' stop-color='${p[1]}'/><stop offset='0.55' stop-color='${p[2]}'/><stop offset='1' stop-color='${p[4]}'/>
      </linearGradient></defs>
      <rect width='320' height='240' fill='url(#s)'/>
      <circle cx='${dim ? 232 : 240}' cy='62' r='26' fill='${p[4]}' opacity='0.85'/>
      <path d='M0 150 L70 96 L120 138 L170 92 L230 150 Z' fill='${p[0]}' opacity='0.92'/>
      <path d='M150 168 L210 110 L260 150 L320 104 L320 180 Z' fill='${p[1]}'/>
      <rect y='168' width='320' height='72' fill='${p[3]}' opacity='0.9'/>
      <rect width='320' height='240' fill='black' opacity='${1 - dark}'/>
    </svg>`,
  );
}

function KV({ k, v, path }: { k: string; v: React.ReactNode; path?: boolean }) {
  return (
    <div className="kv">
      <span className="kv-k">{k}</span>
      <span className={`kv-v ${path ? 'path' : ''}`}>{v}</span>
    </div>
  );
}

function ImageCompare({ r }: { r: FileRow }) {
  const orig = landscape(r.imgSeed ?? 0, false);
  const dupe = landscape(r.dupeImgSeed ?? r.imgSeed ?? 0, true);
  return (
    <div className="dt-block">
      <div className="dt-block-title">
        <Copy size={12} />Visual Comparison
        <span className="badge" style={{ marginLeft: 'auto', background: 'var(--warning-dim)', color: '#fbbf24' }}>
          of source · pHash
        </span>
      </div>
      <div className="img-compare">
        <div className="img-card">
          <div className="img-tag orig">
            <span className="tree-dot" style={{ background: 'var(--accent-bright)' }} />Original
          </div>
          <div className="img-frame orig">
            <img className="ph-img" src={orig} alt="original" />
            <span className="img-badge">keep</span>
          </div>
          <div className="img-fname" title={r.originalName}>{r.originalName}</div>
          <div className="img-fsize">{r.size}</div>
        </div>
        <div className="img-card">
          <div className="img-tag dupe">
            <span className="tree-dot" style={{ background: '#fb7185' }} />Duplicate
          </div>
          <div className="img-frame dupe">
            <img className="ph-img" src={dupe} alt="duplicate" />
            <span className="img-badge">candidate</span>
          </div>
          <div className="img-fname" title={r.dupeOf}>{r.dupeOf}</div>
          <div className="img-fsize">{r.dupeSize ?? r.size}</div>
        </div>
      </div>
      {r.matchPct && (
        <div className="match-meter">
          <span className="mlabel">Similarity</span>
          <div className="match-bar"><div style={{ width: `${r.matchPct}%` }} /></div>
          <span className="match-pct">{r.matchPct}%</span>
        </div>
      )}
    </div>
  );
}

const RENAME_LABEL: Record<string, string> = {
  keep: 'Keep name', normalize: 'Normalized', generate: 'Generated',
};

function RenameChip({ mode }: { mode: string }) {
  const c = mode === 'generate' ? 'var(--cat-photos)'
    : mode === 'normalize' ? 'var(--accent-bright)'
    : 'var(--muted)';
  return (
    <span className="pill" style={{ background: `color-mix(in srgb, ${c} 14%, transparent)`, color: c }}>
      <Terminal size={11} />{RENAME_LABEL[mode] ?? mode}
    </span>
  );
}

function fullDest(r: FileRow): string | null {
  if (r.action === 'delete') return null;
  return 'E:\\organized\\' + r.destination.replace(/\//g, '\\') + '\\';
}

export interface DetailPanelProps {
  r: FileRow;
  onClose: () => void;
  onApprove: (id: string) => void;
  onReject: (id: string, reset?: boolean) => void;
}

export function DetailPanel({ r, onClose, onApprove, onReject }: DetailPanelProps) {
  const decided = r.status !== 'pending';
  const dest = fullDest(r);
  const FileIconComp = FILE_ICONS[r.icon] ?? File;

  return (
    <aside className="detail">
      <div className="dt-head">
        <div className="dt-fileico" style={{ color: CAT_COLOR[r.category] }}>
          <FileIconComp size={18} />
        </div>
        <div className="dt-htext">
          <div className="dt-name">{r.proposedName}</div>
          <div className="dt-meta">{r.type} · {r.size}</div>
        </div>
        <button className="dt-close" onClick={onClose} title="Close (Esc)">
          <X size={16} />
        </button>
      </div>

      <div className="dt-scroll">
        {r.isImage && r.dupeOf && <ImageCompare r={r} />}

        <div className="dt-block">
          <div className="dt-block-title"><File size={12} />File Info</div>
          <KV k="Original path" v={r.originalPath} />
          <KV k="Size" v={r.size} />
          <KV k="Type" v={r.type} />
          <KV k="Created" v={r.created} />
          <KV k="Modified" v={r.modified} />
          <KV k="Tier used" v={<Tier t={r.tier} />} />
          {r.gps && <KV k="GPS (EXIF)" v={r.gps} />}
          {r.hash && <KV k="Hash" v={r.hash} />}
        </div>

        <div className="dt-block">
          <div className="dt-block-title"><Move size={12} />Proposed Action</div>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <ActionBadge action={r.action} />
            <CategoryPill cat={r.category} />
            <RenameChip mode={r.renameMode} />
            <StatusBadge status={r.status} />
          </div>
          {dest
            ? <KV k="Destination" v={dest} path />
            : <KV k="Destination" v={<span style={{ color: '#fb7185' }}>delete candidate — not moved</span>} />}
          <KV k="Proposed name" v={r.proposedName} />
          {r.collision && <KV k="Collision" v={<span style={{ color: 'var(--warning)' }}>resolved · hash suffix</span>} />}
          {!r.emptyFile && r.confidence > 0 ? (
            <div className="kv">
              <span className="kv-k">Confidence</span>
              <span style={{ width: 120 }}><Confidence value={r.confidence} /></span>
            </div>
          ) : (
            <KV k="Confidence" v={<span style={{ color: 'var(--muted)' }}>n/a · {r.emptyFile ? '0-byte' : 'rules'}</span>} />
          )}
          <div className="notes">
            <span className="nlabel">AI notes — </span>{r.notes}
          </div>
        </div>

        {r.dupeOf && !r.isImage && (
          <div className="dt-block">
            <div className="dt-block-title">
              <Copy size={12} />Duplicate
              <span className="badge" style={{
                marginLeft: 'auto',
                background: r.dupeType === 'destination' ? 'var(--accent-dim)' : 'var(--warning-dim)',
                color: r.dupeType === 'destination' ? 'var(--accent-bright)' : '#fbbf24',
              }}>
                {r.dupeType === 'destination' ? 'of destination' : 'of source'}
              </span>
            </div>
            <div className="dup-callout">
              <span className="dico"><Copy size={18} /></span>
              <div className="dup-text">
                {r.exact ? 'Exact duplicate of ' : 'Duplicate of '}<a>{r.dupeOf}</a>.
                {r.dupeType === 'destination'
                  ? ' Already present in E:\\organized\\ from a prior batch.'
                  : ' Another copy in this batch was kept as canonical.'}
              </div>
            </div>
          </div>
        )}

        {r.lnkTarget && (
          <div className="dt-block">
            <div className="dt-block-title"><GitBranch size={12} />Shortcut Target</div>
            <div className="notes">
              Not followed or hashed. Extracted target:
              <div style={{ marginTop: 6, color: 'var(--accent-bright)', wordBreak: 'break-all' }}>
                {r.lnkTarget}
              </div>
            </div>
          </div>
        )}

        {r.githubBacked && (
          <div className="dt-block">
            <div className="dt-block-title"><GitBranch size={12} />Backup Status</div>
            <div className="dup-callout" style={{ background: 'var(--success-dim)', borderColor: 'rgba(34,197,94,0.25)' }}>
              <span className="dico" style={{ color: '#4ade80' }}><GitBranch size={18} /></span>
              <div className="dup-text">
                Fully pushed to <a style={{ color: '#86efac' }}>{r.repo}</a>. Local copy is reproducible.
              </div>
            </div>
          </div>
        )}

        {r.nearDupeGroup && (
          <div className="dt-block">
            <div className="dt-block-title"><Layers size={12} />Near-duplicate Group</div>
            <div className="notes">
              Part of a group of similar files (<b style={{ color: 'var(--text)' }}>{r.nearDupeGroup}</b>).
              The pipeline kept the most recent revision and flagged older ones.
            </div>
          </div>
        )}
      </div>

      <div className="dt-actions">
        {decided ? (
          <div className="dt-decided">
            {r.status === 'approved'
              ? <><CheckCircle2 size={15} style={{ color: 'var(--success)' }} />Approved</>
              : <><X size={15} style={{ color: 'var(--danger)' }} />Rejected</>}
            <button className="dt-undo" onClick={() => onReject(r.id, true)}>Reset</button>
          </div>
        ) : (
          <>
            <Button variant="reject" size="lg" className="dt-btn" onClick={() => onReject(r.id)}>
              <X size={16} strokeWidth={2.2} />Reject
            </Button>
            <Button variant="approve" size="lg" className="dt-btn" onClick={() => onApprove(r.id)}>
              <CheckCircle2 size={16} strokeWidth={2.4} />Approve
            </Button>
          </>
        )}
      </div>
    </aside>
  );
}
