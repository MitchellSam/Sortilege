import type { FileRow, ManifestListItem, CategoryNode, Source, ManifestMeta } from './types';

interface StatusResponse {
  workspace: string;
  has_data: boolean;
  manifests: ManifestListItem[];
}

interface ManifestResponse {
  meta: ManifestMeta;
  files: FileRow[];
  sources: Source[];
  categories: CategoryNode[];
  manifests: ManifestListItem[];
}

const isMock = import.meta.env.VITE_MOCK === 'true';

async function get<T>(url: string): Promise<T> {
  if (isMock) {
    const { getMockResponse } = await import('../data/mockData');
    return getMockResponse(url) as T;
  }
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json() as Promise<T>;
}

export async function fetchStatus(): Promise<StatusResponse> {
  return get('/api/status');
}

export async function fetchManifest(id: string): Promise<ManifestResponse> {
  return get(`/api/manifest/${id}`);
}

export async function patchDecisions(
  manifestId: string,
  decisions: { id: string; status: string }[],
): Promise<void> {
  if (isMock) return;
  await fetch(`/api/manifest/${manifestId}/decisions`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ decisions }),
  });
}

export async function putSources(sourceDirs: string[]): Promise<void> {
  if (isMock) return;
  await fetch('/api/config/sources', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source_directories: sourceDirs }),
  });
}
