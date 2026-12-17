import { isPlaceholderImage, type CustomWorkflowProfile } from '@/lib/custom-workflow-ui';

const STORAGE_KEY = 'super-studio-custom-workflow-images';

function readAll(): Record<string, Record<string, string>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, Record<string, string>>;
  } catch {
    return {};
  }
}

function writeAll(all: Record<string, Record<string, string>>) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // private mode / quota
  }
}

export function loadSavedImages(workflowId?: string): Record<string, string> {
  if (!workflowId) return {};
  return readAll()[workflowId] || {};
}

export function saveImageValue(workflowId: string | undefined, key: string, name: string) {
  if (!workflowId) return;
  const all = readAll();
  const current = { ...(all[workflowId] || {}) };
  if (!name || isPlaceholderImage(name)) {
    delete current[key];
  } else {
    current[key] = name;
  }
  if (Object.keys(current).length === 0) delete all[workflowId];
  else all[workflowId] = current;
  writeAll(all);
}

export function overlaySavedImages(
  values: Record<string, unknown>,
  profile: CustomWorkflowProfile,
  workflowId?: string,
): Record<string, unknown> {
  const saved = loadSavedImages(workflowId);
  if (Object.keys(saved).length === 0) return values;
  const next = { ...values };
  for (const slot of profile.images) {
    const name = saved[slot.key];
    if (typeof name === 'string' && !isPlaceholderImage(name)) {
      next[slot.key] = name;
    }
  }
  return next;
}
