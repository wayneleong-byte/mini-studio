import { NextRequest } from 'next/server';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  USER_WORKFLOWS_DIR,
  H3_SHEET_DIR,
  LOCAL_WORKFLOW_EXCLUDE,
} from '@/lib/studio-workflow-catalog';
import { uiWorkflowToApi } from '@/lib/ui-to-api';

const ROOTS = [
  { id: 'user', label: '本機工作流', dir: USER_WORKFLOWS_DIR },
  { id: 'h3-sheet', label: 'H3 Character Sheet', dir: H3_SHEET_DIR },
];

function excluded(name: string): boolean {
  return LOCAL_WORKFLOW_EXCLUDE.some((re) => re.test(name));
}

async function walkJson(dir: string, prefix = ''): Promise<Array<{ id: string; label: string; rel: string; group: string }>> {
  const out: Array<{ id: string; label: string; rel: string; group: string }> = [];
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      out.push(...(await walkJson(full, rel)));
    } else if (ent.isFile() && ent.name.toLowerCase().endsWith('.json') && !excluded(rel)) {
      out.push({
        id: rel,
        label: rel.replace(/\\/g, '/'),
        rel,
        group: '',
      });
    }
  }
  return out;
}

export async function GET(req: NextRequest) {
  const file = req.nextUrl.searchParams.get('file');
  const group = req.nextUrl.searchParams.get('group') || 'user';
  if (file) {
    const root = ROOTS.find((r) => r.id === group);
    if (!root) return Response.json({ error: 'unknown group' }, { status: 404 });
    if (file.includes('..') || excluded(file)) {
      return Response.json({ error: 'forbidden' }, { status: 403 });
    }
    const full = path.join(root.dir, file);
    const resolved = path.resolve(full);
    if (!resolved.toLowerCase().startsWith(path.resolve(root.dir).toLowerCase())) {
      return Response.json({ error: 'forbidden' }, { status: 403 });
    }
    try {
      const raw = await fs.readFile(resolved, 'utf-8');
      const json = JSON.parse(raw.replace(/^\uFEFF/, ''));
      const api = uiWorkflowToApi(json);
      if (!api) return Response.json({ error: 'unrecognized workflow format' }, { status: 400 });
      return Response.json({ group, file, workflow: api, nodeCount: Object.keys(api).length });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return Response.json({ error: msg }, { status: 500 });
    }
  }

  const lists = [];
  for (const root of ROOTS) {
    const files = await walkJson(root.dir);
    lists.push({
      id: root.id,
      label: root.label,
      files: files.map((f) => ({ ...f, group: root.id })),
    });
  }
  return Response.json({ groups: lists });
}
