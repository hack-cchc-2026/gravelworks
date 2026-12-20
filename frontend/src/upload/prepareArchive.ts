import { toApiError } from '../api/http';

export type PreparedArchive = {
  filename: string; file_count: number; item_count: number | null;
  source_ids: string[]; document_ids: string[];
  unavailable: { path: string; reason: string }[];
};

export async function prepareArchive(projectId: string, file: File): Promise<PreparedArchive> {
  const form = new FormData();
  form.append('file', file);
  const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/study/archives:prepare`, { method: 'POST', body: form });
  const text = await response.text();
  if (!response.ok) throw toApiError(response.status, text);
  return JSON.parse(text) as PreparedArchive;
}
