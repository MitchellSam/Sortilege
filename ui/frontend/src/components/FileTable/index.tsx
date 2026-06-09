import { useState, useRef, useCallback } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowUp, ArrowDown,
  Folder, FileText, ImageIcon, Film, Archive, Code2, Package, GitBranch, File,
} from 'lucide-react';
import { CheckboxAtom, CategoryPill, ActionBadge, StatusBadge, Tier, Confidence } from '@/components/primitives';
import type { FileRow, SortState } from '@/api/types';

const FILE_ICONS: Record<string, LucideIcon> = {
  folder: Folder,
  'file-text': FileText,
  image: ImageIcon,
  film: Film,
  archive: Archive,
  code: Code2,
  package: Package,
  git: GitBranch,
  file: File,
};

const COLS = [
  { id: 'originalPath' as const, label: 'Original Path', w: 300, min: 120 },
  { id: 'proposedName' as const, label: 'Proposed Name', w: 240, min: 120 },
  { id: 'destination' as const, label: 'Destination', w: 178, min: 90 },
  { id: 'category' as const, label: 'Category', w: 120, min: 84 },
  { id: 'confidence' as const, label: 'Confidence', w: 134, min: 96 },
  { id: 'tier' as const, label: 'Tier', w: 62, min: 48, align: 'center' as const },
  { id: 'action' as const, label: 'Action', w: 116, min: 88 },
  { id: 'status' as const, label: 'Status', w: 118, min: 88 },
];
const CBX_W = 40;

function FileIcon({ name, size = 14 }: { name: string; size?: number }) {
  const Comp: LucideIcon = FILE_ICONS[name] ?? File;
  return <Comp size={size} />;
}

interface RowProps {
  r: FileRow;
  selected: boolean;
  active: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}

function Row({ r, selected, active, onToggle, onOpen }: RowProps) {
  const tint = r.action === 'delete' ? 'tint-del' : r.action === 'manual' ? 'tint-manual' : '';
  const done = r.status !== 'pending';
  return (
    <tr
      className={[selected ? 'sel' : '', active ? 'active' : '', tint, done ? 'done' : ''].filter(Boolean).join(' ')}
      onClick={() => onOpen(r.id)}
    >
      <td className="td-cbx">
        <CheckboxAtom on={selected} onClick={() => onToggle(r.id)} />
      </td>
      <td>
        <div className="path-cell" title={r.originalPath}>
          <span className="fico"><FileIcon name={r.icon} /></span>
          <span className="path-txt">{r.originalPath}</span>
        </div>
      </td>
      <td>
        {r.renamed ? (
          <div className="name-diff">
            <span className="name-old">{r.originalName}</span>
            <span className="name-new">{r.proposedName}</span>
          </div>
        ) : (
          <span className="name-plain">{r.proposedName}</span>
        )}
      </td>
      <td><span className="dest-cell" title={r.destination}>{r.destination}</span></td>
      <td><CategoryPill cat={r.category} /></td>
      <td><Confidence value={r.confidence} /></td>
      <td style={{ textAlign: 'center' }}><Tier t={r.tier} /></td>
      <td><ActionBadge action={r.action} /></td>
      <td><StatusBadge status={r.status} /></td>
    </tr>
  );
}

export interface FileTableProps {
  rows: FileRow[];
  selectedSet: Set<string>;
  activeId: string | null;
  sort: SortState;
  setSort: (s: SortState | ((prev: SortState) => SortState)) => void;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  headState: 'none' | 'some' | 'all';
  onHeadToggle: () => void;
}

export function FileTable({
  rows, selectedSet, activeId, sort, setSort,
  onToggle, onOpen, headState, onHeadToggle,
}: FileTableProps) {
  const [widths, setWidths] = useState<Record<string, number>>(
    () => Object.fromEntries(COLS.map((c) => [c.id, c.w])),
  );
  const drag = useRef<{ id: string; min: number; startX: number; startW: number } | null>(null);

  const onGripDown = useCallback((e: React.MouseEvent, col: (typeof COLS)[number]) => {
    e.preventDefault();
    e.stopPropagation();
    drag.current = { id: col.id, min: col.min, startX: e.clientX, startW: widths[col.id] };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const move = (ev: MouseEvent) => {
      const d = drag.current;
      if (!d) return;
      const next = Math.max(d.min, d.startW + (ev.clientX - d.startX));
      setWidths((w) => (w[d.id] === next ? w : { ...w, [d.id]: next }));
    };
    const up = () => {
      drag.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }, [widths]);

  const total = CBX_W + COLS.reduce((s, c) => s + widths[c.id], 0);

  return (
    <table className="tbl" style={{ width: total, tableLayout: 'fixed' }}>
      <colgroup>
        <col style={{ width: CBX_W }} />
        {COLS.map((c) => <col key={c.id} style={{ width: widths[c.id] }} />)}
      </colgroup>
      <thead>
        <tr>
          <th className="td-cbx">
            <CheckboxAtom
              on={headState === 'all'}
              indeterminate={headState === 'some'}
              onClick={onHeadToggle}
            />
          </th>
          {COLS.map((c) => {
            const activeSort = sort.col === c.id;
            return (
              <th
                key={c.id}
                className="sortable"
                style={c.align ? { textAlign: c.align } : undefined}
                onClick={() => setSort((s) => ({
                  col: c.id,
                  dir: s.col === c.id && s.dir === 'asc' ? 'desc' : 'asc',
                }))}
              >
                <span
                  className="th-inner"
                  style={c.align === 'center' ? { justifyContent: 'center' } : undefined}
                >
                  {c.label}
                  <span className={`sort-ind ${activeSort ? '' : 'dim'}`}>
                    {activeSort && sort.dir === 'asc'
                      ? <ArrowUp size={12} strokeWidth={2.2} />
                      : <ArrowDown size={12} strokeWidth={2.2} />}
                  </span>
                </span>
                <span
                  className="col-grip"
                  title="Drag to resize"
                  onMouseDown={(e) => onGripDown(e, c)}
                  onClick={(e) => e.stopPropagation()}
                />
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <Row
            key={r.id}
            r={r}
            selected={selectedSet.has(r.id)}
            active={activeId === r.id}
            onToggle={onToggle}
            onOpen={onOpen}
          />
        ))}
      </tbody>
    </table>
  );
}
