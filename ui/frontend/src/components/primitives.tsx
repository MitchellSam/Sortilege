import { Check, X, Trash2, AlertTriangle, Move } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';

export const CAT_COLOR: Record<string, string> = {
  financial: 'var(--cat-financial)',
  documents: 'var(--cat-documents)',
  photos: 'var(--cat-photos)',
  media: 'var(--cat-media)',
  code: 'var(--cat-code)',
  misc: 'var(--cat-misc)',
};

interface CheckboxAtomProps {
  on: boolean;
  indeterminate?: boolean;
  onClick?: () => void;
}

export function CheckboxAtom({ on, indeterminate, onClick }: CheckboxAtomProps) {
  return (
    <div style={{ display: 'contents' }} onClick={(e) => e.stopPropagation()}>
      <Checkbox
        checked={indeterminate ? 'indeterminate' : on}
        onCheckedChange={() => onClick?.()}
      />
    </div>
  );
}

export function CategoryPill({ cat }: { cat: string }) {
  const c = CAT_COLOR[cat] ?? 'var(--muted)';
  return (
    <span className="pill" style={{ background: `color-mix(in srgb, ${c} 14%, transparent)`, color: c }}>
      <span className="pdot" style={{ background: c }} />
      {cat}
    </span>
  );
}

export function ActionBadge({ action }: { action: string }) {
  if (action === 'delete') return <Badge variant="delete"><Trash2 size={11} />Delete</Badge>;
  if (action === 'manual') return <Badge variant="manual"><AlertTriangle size={11} />Manual</Badge>;
  return <Badge variant="move"><Move size={11} />Move</Badge>;
}

export function StatusBadge({ status }: { status: string }) {
  if (status === 'approved') return <Badge variant="approved"><Check size={11} strokeWidth={2.4} />Approved</Badge>;
  if (status === 'rejected') return <Badge variant="rejected"><X size={11} strokeWidth={2.4} />Rejected</Badge>;
  return <Badge variant="pending">Pending</Badge>;
}

const TIER_COLOR: Record<number, string> = {
  1: 'var(--success)',
  2: 'var(--cat-code)',
  3: 'var(--warning)',
  4: 'var(--cat-photos)',
};

export function Tier({ t }: { t: number }) {
  const c = TIER_COLOR[t] ?? 'var(--muted)';
  return (
    <span
      className="tier"
      title={`Tier ${t}`}
      style={{
        color: c,
        background: `color-mix(in srgb, ${c} 14%, transparent)`,
        borderColor: `color-mix(in srgb, ${c} 30%, transparent)`,
      }}
    >
      {t}
    </span>
  );
}

export function Confidence({ value }: { value: number }) {
  const cls = value >= 80 ? 'conf-hi' : value >= 60 ? 'conf-mid' : 'conf-lo';
  return (
    <div className={`conf ${cls}`}>
      <div className="conf-bar">
        <div className="conf-fill" style={{ width: `${value}%` }} />
      </div>
      <span className="conf-num">{value}%</span>
    </div>
  );
}
