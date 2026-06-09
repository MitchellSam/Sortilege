export type FileAction = 'move' | 'delete' | 'manual';
export type FileStatus = 'pending' | 'approved' | 'rejected';
export type RenameMode = 'keep' | 'normalize' | 'generate';

export interface FileRow {
  id: string;
  originalPath: string;
  originalName: string;
  proposedName: string;
  destination: string;
  category: string;
  subcategory: string;
  confidence: number;
  tier: number;
  action: FileAction;
  status: FileStatus;
  renamed: boolean;
  renameMode: RenameMode;
  size: string;
  type: string;
  created: string;
  modified: string;
  notes: string;
  manual: boolean;
  needsAttention: boolean;
  isImage: boolean;
  gps?: string;
  dupeOf?: string;
  dupeType?: 'source' | 'destination';
  dupeSize?: string;
  exact: boolean;
  hash?: string;
  githubBacked: boolean;
  repo: string;
  lnkTarget?: string;
  emptyFile: boolean;
  collision: boolean;
  nearDupeGroup?: string;
  icon: string;
  // design-prototype only
  imgSeed?: number;
  dupeImgSeed?: number;
  matchPct?: number;
}

export interface ManifestMeta {
  run_id: string;
  timestamp: string;
  scannedTotal: number;
  scannedSize: string;
  apiCost: number;
  apiCostCeiling: number;
  recoverable: string;
}

export interface CategoryNode {
  key: string;
  label: string;
  color: string;
  icon: string;
  children: [string, number][];
}

export interface Source {
  path: string;
  on: boolean;
}

export interface ManifestListItem {
  id: string;
  run: string;
  ts: string;
  files: number;
  note: string;
}

export interface AppData {
  manifests: ManifestListItem[];
  scannedTotal: number;
  scannedSize: string;
  recoverable: string;
  apiCost: number;
  apiCostCeiling: number;
  categories: CategoryNode[];
}

export interface AppStats {
  all: number;
  pending: number;
  approved: number;
  rejected: number;
  delete: number;
  manual: number;
  unsorted: number;
  attention: number;
}

export interface FilterState {
  category: string;
  action: string;
  tier: string;
  status: string;
  conf: string;
}

export interface SortState {
  col: keyof FileRow;
  dir: 'asc' | 'desc';
}
