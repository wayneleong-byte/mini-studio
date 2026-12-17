import type { WorkflowNode } from '@/types/comfyui';

export async function fetchStudioWorkflow(id: string): Promise<Record<string, WorkflowNode>> {
  const r = await fetch(`/api/studio-workflows?id=${encodeURIComponent(id)}`);
  const data = await r.json();
  if (!r.ok || !data?.workflow) {
    throw new Error(data?.error || `無法載入官方工作流 ${id}`);
  }
  return data.workflow as Record<string, WorkflowNode>;
}

export async function fetchLocalWorkflow(group: string, file: string): Promise<Record<string, WorkflowNode>> {
  const r = await fetch(
    `/api/local-workflows?group=${encodeURIComponent(group)}&file=${encodeURIComponent(file)}`,
  );
  const data = await r.json();
  if (!r.ok || !data?.workflow) {
    throw new Error(data?.error || `無法載入本機工作流 ${file}`);
  }
  return data.workflow as Record<string, WorkflowNode>;
}

export interface LocalWorkflowList {
  groups: Array<{
    id: string;
    label: string;
    files: Array<{ id: string; label: string; rel: string; group: string }>;
  }>;
}

export async function listLocalWorkflows(): Promise<LocalWorkflowList> {
  const r = await fetch('/api/local-workflows');
  const data = await r.json();
  if (!r.ok) throw new Error(data?.error || '無法列出本機工作流');
  return data as LocalWorkflowList;
}
