import { Search, X, Check } from 'lucide-react';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { CAT_COLOR } from '@/components/primitives';
import type { FilterState } from '@/api/types';

function fmt(n: number) { return n.toLocaleString('en-US'); }

interface FilterDropdownProps {
  label: string;
  value: string;
  options: { val: string; label: string; color?: string }[];
  onChange: (v: string) => void;
}

function FilterDropdown({ label, value, options, onChange }: FilterDropdownProps) {
  const isSet = value !== 'all';
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={`fdrop ${isSet ? 'set' : ''} border-0 p-0 h-8 gap-1.5 font-[inherit] text-[12px]`}>
        <span className="lbl-muted">{label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.val} value={o.val}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {o.color && (
                <span className="menu-dot" style={{ background: o.color }} />
              )}
              {o.label}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export interface ToolbarProps {
  search: string;
  setSearch: (s: string) => void;
  filters: FilterState;
  setFilters: (f: FilterState) => void;
  selCount: number;
  shown: number;
  total: number;
  onBulkApprove: () => void;
  onBulkReject: () => void;
}

export function Toolbar({
  search, setSearch, filters, setFilters,
  selCount, shown, total, onBulkApprove, onBulkReject,
}: ToolbarProps) {
  const catOpts = [
    { val: 'all', label: 'All categories' },
    ...Object.keys(CAT_COLOR).map((k) => ({ val: k, label: k, color: CAT_COLOR[k] })),
  ];
  const actOpts = [
    { val: 'all', label: 'All actions' },
    { val: 'move', label: 'Move', color: 'var(--accent)' },
    { val: 'delete', label: 'Delete Candidate', color: 'var(--danger)' },
    { val: 'manual', label: 'Manual Review', color: 'var(--warning)' },
  ];
  const tierOpts = [
    { val: 'all', label: 'All tiers' },
    ...[1, 2, 3, 4].map((t) => ({ val: String(t), label: `Tier ${t}` })),
  ];
  const statusOpts = [
    { val: 'all', label: 'All statuses' },
    { val: 'pending', label: 'Pending', color: 'var(--muted)' },
    { val: 'approved', label: 'Approved', color: 'var(--success)' },
    { val: 'rejected', label: 'Rejected', color: 'var(--danger)' },
  ];
  const confOpts = [
    { val: 'all', label: 'Any confidence' },
    { val: 'hi', label: 'High (≥80%)', color: 'var(--success)' },
    { val: 'mid', label: 'Medium (60–79%)', color: 'var(--warning)' },
    { val: 'lo', label: 'Low (<60%)', color: 'var(--danger)' },
  ];
  const set = (k: keyof FilterState) => (v: string) => setFilters({ ...filters, [k]: v });

  return (
    <div className="toolbar">
      <div className="search">
        <Search size={15} style={{ color: 'var(--muted)', flexShrink: 0 }} />
        <input
          placeholder="Filter by filename or path…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {search ? (
          <button className="src-x" onClick={() => setSearch('')}><X size={13} /></button>
        ) : <kbd>/</kbd>}
      </div>

      <div className="filters">
        <FilterDropdown label="Category" value={filters.category} options={catOpts} onChange={set('category')} />
        <FilterDropdown label="Action" value={filters.action} options={actOpts} onChange={set('action')} />
        <FilterDropdown label="Tier" value={filters.tier} options={tierOpts} onChange={set('tier')} />
        <FilterDropdown label="Status" value={filters.status} options={statusOpts} onChange={set('status')} />
        <FilterDropdown label="Confidence" value={filters.conf} options={confOpts} onChange={set('conf')} />
      </div>

      <div className="spacer" />

      <span className="count-display">Showing <b>{fmt(shown)}</b> of {fmt(total)} files</span>

      <button className="btn btn-reject" disabled={selCount === 0} onClick={onBulkReject}>
        <X size={14} strokeWidth={2.2} />
        Reject{selCount > 0 && <> <span className="btn-cnt">{fmt(selCount)}</span> files</>}
      </button>
      <button className="btn btn-approve" disabled={selCount === 0} onClick={onBulkApprove}>
        <Check size={14} strokeWidth={2.4} />
        Approve{selCount > 0 && <> <span className="btn-cnt">{fmt(selCount)}</span> files</>}
      </button>
    </div>
  );
}
