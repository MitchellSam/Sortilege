import type { FileRow, CategoryNode, Source, ManifestListItem } from '@/api/types';

const MOCK_MANIFEST_ID = 'mock-2024-01';

const MOCK_MANIFESTS: ManifestListItem[] = [
  { id: MOCK_MANIFEST_ID, run: 'Run 1', ts: '2024-01-15 14:32', files: 847, note: 'Documents, Photos' },
];

const MOCK_FILES: FileRow[] = [
  {
    id: '001', originalPath: 'C:\\Users\\msam4\\Downloads\\invoice_2023_q4.pdf',
    originalName: 'invoice_2023_q4.pdf', proposedName: 'Invoice_2023_Q4_Acme.pdf',
    destination: 'financial/invoices/2023', category: 'financial', subcategory: 'invoices',
    confidence: 92, tier: 1, action: 'move', status: 'pending', renamed: true, renameMode: 'normalize',
    size: '142 KB', type: 'PDF', created: '2023-12-31', modified: '2024-01-02',
    notes: 'Q4 invoice from Acme Corp, clearly labeled with vendor and quarter.',
    manual: false, needsAttention: false, isImage: false, exact: false,
    githubBacked: false, repo: '', emptyFile: false, collision: false, icon: 'file-text',
  },
  {
    id: '002', originalPath: 'C:\\Users\\msam4\\Pictures\\IMG_20230715_142233.jpg',
    originalName: 'IMG_20230715_142233.jpg', proposedName: '2023-07-15_Beach_Sunset.jpg',
    destination: 'photos/2023/july', category: 'photos', subcategory: 'nature',
    confidence: 78, tier: 2, action: 'move', status: 'pending', renamed: true, renameMode: 'generate',
    size: '3.2 MB', type: 'JPEG', created: '2023-07-15', modified: '2023-07-15',
    notes: 'Beach landscape photo, GPS metadata confirms coastal location.',
    manual: false, needsAttention: false, isImage: true, gps: '36.7°N 121.8°W',
    exact: false, githubBacked: false, repo: '', emptyFile: false, collision: false,
    icon: 'image', imgSeed: 1,
  },
  {
    id: '003', originalPath: 'C:\\Users\\msam4\\Downloads\\duplicate_photo.jpg',
    originalName: 'duplicate_photo.jpg', proposedName: 'duplicate_photo.jpg',
    destination: 'photos/2023/july', category: 'photos', subcategory: 'nature',
    confidence: 95, tier: 1, action: 'delete', status: 'pending', renamed: false, renameMode: 'keep',
    size: '3.1 MB', type: 'JPEG', created: '2023-07-15', modified: '2023-07-16',
    notes: 'Near-exact duplicate of IMG_20230715_142233.jpg. pHash similarity 97%.',
    manual: false, needsAttention: true, isImage: true,
    dupeOf: 'IMG_20230715_142233.jpg', dupeType: 'source', dupeSize: '3.2 MB',
    exact: false, githubBacked: false, repo: '', emptyFile: false, collision: false,
    icon: 'image', imgSeed: 1, dupeImgSeed: 2, matchPct: 97,
  },
  {
    id: '004', originalPath: 'C:\\Users\\msam4\\Desktop\\setup.exe',
    originalName: 'setup.exe', proposedName: 'setup.exe',
    destination: 'misc/executables', category: 'misc', subcategory: 'executables',
    confidence: 45, tier: 3, action: 'manual', status: 'pending', renamed: false, renameMode: 'keep',
    size: '28.4 MB', type: 'EXE', created: '2023-11-20', modified: '2023-11-20',
    notes: 'Executable file. Cannot determine purpose from name alone. Manual review recommended.',
    manual: true, needsAttention: true, isImage: false, exact: false,
    githubBacked: false, repo: '', emptyFile: false, collision: false, icon: 'package',
  },
  {
    id: '005', originalPath: 'C:\\Users\\msam4\\Documents\\report_final_v3_FINAL.docx',
    originalName: 'report_final_v3_FINAL.docx', proposedName: 'Annual_Report_2023.docx',
    destination: 'documents/reports/2023', category: 'documents', subcategory: 'reports',
    confidence: 83, tier: 2, action: 'move', status: 'approved', renamed: true, renameMode: 'normalize',
    size: '892 KB', type: 'DOCX', created: '2023-12-20', modified: '2023-12-28',
    notes: 'Annual report document. Version noise stripped from filename.',
    manual: false, needsAttention: false, isImage: false, exact: false,
    githubBacked: false, repo: '', emptyFile: false, collision: false, icon: 'file-text',
  },
];

const MOCK_SOURCES: Source[] = [
  { path: 'C:\\Users\\msam4\\Downloads', on: true },
  { path: 'C:\\Users\\msam4\\Documents', on: true },
  { path: 'C:\\Users\\msam4\\Desktop', on: false },
];

const MOCK_CATEGORIES: CategoryNode[] = [
  { key: 'financial', label: 'financial', color: 'var(--cat-financial)', icon: 'dollar', children: [['invoices', 1]] },
  { key: 'photos', label: 'photos', color: 'var(--cat-photos)', icon: 'image', children: [['nature', 2]] },
  { key: 'documents', label: 'documents', color: 'var(--cat-documents)', icon: 'file-text', children: [['reports', 1]] },
  { key: 'misc', label: 'misc', color: 'var(--cat-misc)', icon: 'box', children: [['executables', 1]] },
];

const MOCK_RESPONSE = {
  meta: {
    run_id: MOCK_MANIFEST_ID,
    timestamp: '2024-01-15T14:32:00',
    scannedTotal: 847,
    scannedSize: '12.4 GB',
    apiCost: 1.24,
    apiCostCeiling: 10.0,
    recoverable: '8.1 GB',
  },
  files: MOCK_FILES,
  sources: MOCK_SOURCES,
  categories: MOCK_CATEGORIES,
  manifests: MOCK_MANIFESTS,
};

export function getMockResponse(url: string): unknown {
  if (url === '/api/status') {
    return { workspace: '/mock', has_data: true, manifests: MOCK_MANIFESTS };
  }
  if (url.startsWith('/api/manifest/')) {
    return MOCK_RESPONSE;
  }
  return null;
}
