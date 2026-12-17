import { NextRequest } from 'next/server';
import { promises as fs } from 'node:fs';
import { getStudioWorkflow, resolveStudioPath } from '@/lib/studio-workflow-catalog';
import { uiWorkflowToApi } from '@/lib/ui-to-api';

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || '';
  const def = getStudioWorkflow(id);
  if (!def) {
    return Response.json({ error: 'unknown workflow id' }, { status: 404 });
  }
  const path = resolveStudioPath(def.relPath);
  try {
    const raw = await fs.readFile(path, 'utf-8');
    const json = JSON.parse(raw.replace(/^\uFEFF/, ''));
    const api = uiWorkflowToApi(json, { enableGroups: def.enableGroups });
    if (!api || Object.keys(api).length === 0) {
      return Response.json({ error: 'failed to convert workflow', path }, { status: 500 });
    }
    return Response.json({ id, label: def.label, path, nodeCount: Object.keys(api).length, workflow: api });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg, path }, { status: 500 });
  }
}
