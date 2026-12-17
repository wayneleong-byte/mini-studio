import fs from 'node:fs';
import path from 'node:path';
import { poseCostumeRoot } from '@/lib/machine-paths';
import type { PoseCostumeFileRecord, PoseCostumeGroup, PoseCostumeKind, PoseCostumeVariant } from '@/lib/pose-costume-types';

export const LIBRARY_ROOT = poseCostumeRoot();

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;

const ANGLE_LABEL: Record<string, string> = {
  front: '正面',
  high: '俯視',
  low: '仰視',
  side: '側面',
  diag: '斜側',
};

type Cache = {
  mtime: number;
  records: PoseCostumeFileRecord[];
  byId: Map<string, PoseCostumeFileRecord>;
};

let cache: Cache | null = null;

function loc(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    const o = value as Record<string, unknown>;
    return String(o.zh || o.en || o.ja || '');
  }
  return String(value);
}

function exists(file: string): boolean {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function newestMtime(files: string[]): number {
  let max = 0;
  for (const file of files) {
    try {
      const t = fs.statSync(file).mtimeMs;
      if (t > max) max = t;
    } catch {
      // missing source is fine
    }
  }
  return max;
}

function joinRoot(...parts: string[]): string {
  return path.join(LIBRARY_ROOT, ...parts);
}

function loadJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function addRecord(records: PoseCostumeFileRecord[], rec: PoseCostumeFileRecord) {
  if (!ID_RE.test(rec.id)) return;
  if (!exists(rec.originalPath)) return;
  if (!exists(rec.coverPath)) rec.coverPath = rec.originalPath;
  records.push(rec);
}

function indexOfficialPoses(records: PoseCostumeFileRecord[]) {
  const file = joinRoot('data', 'source', 'pose-zh.json');
  if (!exists(file)) return;
  const rows = loadJson(file) as Array<Record<string, string>>;
  for (const row of rows) {
    const id = String(row.id || '').trim();
    if (!id) continue;
    const original = joinRoot('pose', 'originals', `${id}.png`);
    const coverJpg = joinRoot('pose', 'covers', `${id}.jpg`);
    const coverPng = joinRoot('pose', 'covers', `${id}.png`);
    const angle = (id.match(/_(front|high|low|side|diag)$/) || [])[1] || 'front';
    addRecord(records, {
      id,
      kind: 'pose',
      code: String(row['姿势编号'] || '').trim(),
      title: String(row['姿势名称'] || '').trim(),
      category: String(row['分类'] || '').trim(),
      series: String(row['体系'] || '').trim(),
      seriesKey: id.replace(/_(front|high|low|side|diag)$/, ''),
      keywords: String(row['检索'] || '').trim(),
      angle,
      angleLabel: ANGLE_LABEL[angle] || String(row['角度'] || angle),
      coverPath: exists(coverJpg) ? coverJpg : coverPng,
      originalPath: original,
    });
  }
}

function indexOfficialCostumes(records: PoseCostumeFileRecord[]) {
  const file = joinRoot('data', 'source', 'costume.json');
  if (!exists(file)) return;
  const rows = loadJson(file) as Array<Record<string, string>>;
  for (const row of rows) {
    const id = String(row.id || '').trim();
    if (!id) continue;
    const original = joinRoot('costume', 'originals', `${id}.png`);
    const coverWebp = joinRoot('costume', 'covers', `${id}.webp`);
    const coverJpg = joinRoot('costume', 'covers', `${id}.jpg`);
    addRecord(records, {
      id,
      kind: 'costume',
      code: id,
      title: String(row['キーワード'] || id).trim(),
      category: String(row['カテゴリ'] || '').trim(),
      series: '官方服飾庫',
      seriesKey: id,
      keywords: [id, row['カテゴリ'], row['キーワード']].filter(Boolean).join(' '),
      angle: 'front',
      angleLabel: '正面',
      coverPath: exists(coverWebp) ? coverWebp : coverJpg,
      originalPath: original,
    });
  }
}

function resolveCustomMedia(rel: string, kind: PoseCostumeKind, id: string, role: 'original' | 'cover'): string {
  const cleaned = (rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (cleaned && !cleaned.includes('..')) {
    const abs = joinRoot('public', ...cleaned.split('/'));
    if (exists(abs)) return abs;
  }
  if (role === 'original') {
    const candidates = [
      joinRoot('public', 'custom', kind, 'originals', `${id}.png`),
      joinRoot('public', 'custom', kind, 'originals', `${id}.webp`),
    ];
    return candidates.find(exists) || candidates[0];
  }
  const candidates = [
    joinRoot('public', 'custom', kind, 'thumbnails', `${id}.webp`),
    joinRoot('public', 'custom', kind, 'images', `${id}.webp`),
    joinRoot('public', 'custom', kind, 'thumbnails', `${id}.jpg`),
  ];
  return candidates.find(exists) || candidates[0];
}

function indexCustom(records: PoseCostumeFileRecord[], kind: PoseCostumeKind) {
  const file = joinRoot('data', 'custom', `${kind}.json`);
  if (!exists(file)) return;
  const rows = loadJson(file) as Array<Record<string, unknown>>;
  for (const row of rows) {
    const variants = Array.isArray(row.variants) ? (row.variants as Array<Record<string, unknown>>) : [row];
    const fallbackCode = String(row.code || row.id || '').trim();
    const title = loc(row.title) || fallbackCode;
    const category = loc(row.category) || '';
    const series = loc(row.series) || '自訂庫';
    const keywords = [fallbackCode, title, category, series, loc(row.keywords)].filter(Boolean).join(' ');
    for (const variant of variants) {
      const id = String(variant.id || row.id || '').trim();
      if (!id) continue;
      const angle = String(variant.angle || 'front');
      addRecord(records, {
        id,
        kind,
        code: fallbackCode || id,
        title,
        category,
        series,
        seriesKey: String(row.id || fallbackCode || id),
        keywords,
        angle,
        angleLabel: loc(variant.label) || ANGLE_LABEL[angle] || angle,
        coverPath: resolveCustomMedia(String(variant.thumbnail || variant.image || ''), kind, id, 'cover'),
        originalPath: resolveCustomMedia(String(variant.original || ''), kind, id, 'original'),
      });
    }
  }
}

function sourceFiles(): string[] {
  return [
    joinRoot('data', 'source', 'pose-zh.json'),
    joinRoot('data', 'source', 'costume.json'),
    joinRoot('data', 'custom', 'pose.json'),
    joinRoot('data', 'custom', 'costume.json'),
  ];
}

function buildIndex(): Cache {
  const records: PoseCostumeFileRecord[] = [];
  indexOfficialPoses(records);
  indexOfficialCostumes(records);
  indexCustom(records, 'pose');
  indexCustom(records, 'costume');
  const byId = new Map<string, PoseCostumeFileRecord>();
  for (const rec of records) {
    if (!byId.has(rec.id)) byId.set(rec.id, rec);
  }
  return { mtime: newestMtime(sourceFiles()), records, byId };
}

export function getLibrary(): Cache {
  const mtime = newestMtime(sourceFiles());
  if (!cache || cache.mtime !== mtime) cache = buildIndex();
  return cache;
}

export function getRecord(id: string): PoseCostumeFileRecord | undefined {
  if (!ID_RE.test(id)) return undefined;
  return getLibrary().byId.get(id);
}

export function fileUrl(kind: PoseCostumeKind, id: string, variant: 'cover' | 'original' = 'cover'): string {
  return `/api/pose-costume/file?kind=${encodeURIComponent(kind)}&id=${encodeURIComponent(id)}&variant=${variant}`;
}

function normalize(q: string): string {
  return q.trim().toLowerCase().replace(/[\s　]+/g, ' ');
}


function seriesPreference(rec: PoseCostumeFileRecord): number {
  const key = rec.seriesKey.toLowerCase();
  const series = `${rec.series} ${rec.category} ${rec.title}`;
  if (key.startsWith('full_single') || /标准|標準/.test(series)) return 0;
  if (
    key.startsWith('full_sexy') ||
    key.startsWith('pair') ||
    key.startsWith('upper80') ||
    /性感|缠绵|纏綿|挤胸|擠胸|事业线|事業線/.test(series)
  ) {
    return 80;
  }
  return 20;
}

function scoreRecord(q: string, rec: PoseCostumeFileRecord): number {
  if (!q) return 1;
  const nq = normalize(q);
  const id = rec.id.toLowerCase();
  const code = rec.code.toLowerCase();
  const seriesKey = rec.seriesKey.toLowerCase();
  if (id === nq || code === nq || seriesKey === nq) return 100;
  if (code === nq.replace(/-/g, '') || id === nq.replace(/-/g, '_')) return 98;
  if (seriesKey === nq.replace(/-/g, '_')) return 96;
  if (code.startsWith(nq) || id.startsWith(nq) || seriesKey.startsWith(nq)) return 80;
  if (id.includes(nq) || code.includes(nq) || seriesKey.includes(nq)) return 70;
  const hay = `${rec.title} ${rec.category} ${rec.series} ${rec.keywords}`.toLowerCase();
  if (hay.includes(nq)) return 40;
  const parts = nq.split(' ').filter(Boolean);
  if (parts.length > 1 && parts.every((p) => hay.includes(p) || id.includes(p) || code.includes(p))) return 30;
  return 0;
}

export function searchLibrary(kind: PoseCostumeKind, q: string, limit = 24): { groups: PoseCostumeGroup[]; total: number } {
  const nq = normalize(q);
  const hits = getLibrary()
    .records.filter((rec) => rec.kind === kind)
    .map((rec) => ({ rec, score: scoreRecord(nq, rec) }))
    .filter((x) => (nq ? x.score > 0 : false));

  hits.sort((a, b) => b.score - a.score || seriesPreference(a.rec) - seriesPreference(b.rec) || a.rec.seriesKey.localeCompare(b.rec.seriesKey) || a.rec.id.localeCompare(b.rec.id));

  const grouped = new Map<string, PoseCostumeGroup>();
  const order: string[] = [];
  for (const { rec } of hits) {
    const key = rec.seriesKey || rec.id;
    let group = grouped.get(key);
    if (!group) {
      group = {
        key,
        kind: rec.kind,
        code: rec.code,
        title: rec.title,
        category: rec.category,
        series: rec.series,
        keywords: rec.keywords,
        variants: [],
      };
      grouped.set(key, group);
      order.push(key);
    }
    if (!group.variants.some((v) => v.id === rec.id)) {
      group.variants.push({
        id: rec.id,
        angle: rec.angle,
        angleLabel: rec.angleLabel,
        coverUrl: fileUrl(rec.kind, rec.id, 'cover'),
      });
    }
  }

  const groups = order.map((key) => {
    const group = grouped.get(key)!;
    const angleRank = (angle: string) => ({ front: 0, diag: 1, side: 2, high: 3, low: 4 }[angle] ?? 9);
    group.variants.sort((a, b) => angleRank(a.angle) - angleRank(b.angle) || a.id.localeCompare(b.id));
    return group;
  });

  const capped = Math.max(1, Math.min(60, limit));
  return { groups: groups.slice(0, capped), total: groups.length };
}

export function resolveLibraryFile(kind: PoseCostumeKind, id: string, variant: 'cover' | 'original'): PoseCostumeFileRecord & { path: string } | null {
  const rec = getRecord(id);
  if (!rec || rec.kind !== kind) return null;
  const target = variant === 'original' ? rec.originalPath : rec.coverPath;
  if (!target || !exists(target)) return null;
  const root = path.resolve(LIBRARY_ROOT);
  const resolved = path.resolve(target);
  const rel = path.relative(root, resolved);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return { ...rec, path: resolved };
}
