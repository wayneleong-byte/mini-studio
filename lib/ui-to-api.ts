/** Convert Comfy UI / subgraph workflow JSON into API prompt format. */

const CONTROL = new Set(['fixed', 'randomize', 'increment', 'decrement', 'increment-one', 'decrement-one']);

type LinkTuple = [unknown, unknown, unknown, unknown, unknown?];
type ApiNode = { class_type: string; inputs: Record<string, unknown>; _meta?: { title?: string } };
type ApiGraph = Record<string, ApiNode>;

function subgraphsOf(data: Record<string, unknown>, acc: Map<string, Record<string, unknown>> = new Map()) {
  const defs = (data['definitions'] as Record<string, unknown> | undefined) || {};
  const items = defs['subgraphs'] as unknown;
  if (Array.isArray(items)) {
    for (const sg of items) {
      if (sg && typeof sg === 'object' && (sg as { id?: string }).id) {
        const rec = sg as Record<string, unknown>;
        acc.set(String(rec.id), rec);
        subgraphsOf(rec, acc);
      }
    }
  } else if (items && typeof items === 'object') {
    for (const [k, sg] of Object.entries(items as Record<string, unknown>)) {
      if (sg && typeof sg === 'object') {
        const rec = sg as Record<string, unknown>;
        acc.set(String(rec.id || k), rec);
        subgraphsOf(rec, acc);
      }
    }
  }
  return acc;
}

function linkIndex(links: unknown): Map<number, LinkTuple> {
  const idx = new Map<number, LinkTuple>();
  if (!Array.isArray(links)) return idx;
  for (const L of links) {
    if (L && typeof L === 'object' && !Array.isArray(L)) {
      const o = L as Record<string, unknown>;
      idx.set(Number(o.id), [o.origin_id, o.origin_slot, o.target_id, o.target_slot, o.type]);
    } else if (Array.isArray(L) && L.length >= 5) {
      idx.set(Number(L[0]), [L[1], L[2], L[3], L[4], L[5]]);
    }
  }
  return idx;
}

function normalizeLink(L: unknown): { id: number; originId: number; originSlot: number; targetId: number; targetSlot: number } | null {
  if (L && typeof L === 'object' && !Array.isArray(L)) {
    const o = L as Record<string, unknown>;
    if (o.origin_id == null || o.target_id == null) return null;
    return {
      id: Number(o.id),
      originId: Number(o.origin_id),
      originSlot: Number(o.origin_slot),
      targetId: Number(o.target_id),
      targetSlot: Number(o.target_slot),
    };
  }
  if (Array.isArray(L) && L.length >= 5) {
    return {
      id: Number(L[0]),
      originId: Number(L[1]),
      originSlot: Number(L[2]),
      targetId: Number(L[3]),
      targetSlot: Number(L[4]),
    };
  }
  return null;
}

/** Keep widget defaults even when the input is linked (GraphInput links may not resolve). */
function zipWidgets(node: Record<string, unknown>): Record<string, unknown> {
  const named = node['widgets_values_named'];
  const inputs = (node['inputs'] as Array<Record<string, unknown>> | undefined) || [];
  const out: Record<string, unknown> = {};
  if (named && typeof named === 'object') {
    for (const [k, v] of Object.entries(named as Record<string, unknown>)) {
      out[k] = v;
    }
    if (Object.keys(out).length) return out;
  }
  const values = Array.isArray(node['widgets_values']) ? [...(node['widgets_values'] as unknown[])] : [];
  const widgetInputs = inputs.filter((inp) => inp && inp.widget);
  let vi = 0;
  for (const inp of widgetInputs) {
    const name = String(inp.name || '');
    if (vi >= values.length) break;
    const val = values[vi++];
    if (vi < values.length && typeof values[vi] === 'string' && CONTROL.has(String(values[vi]).toLowerCase())) {
      vi += 1;
    }
    if (name) out[name] = val;
  }
  return out;
}

function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

function inputNodeIdOf(sg: Record<string, unknown>): number {
  const raw = sg['inputNode'] as unknown;
  if (raw && typeof raw === 'object' && (raw as { id?: unknown }).id != null) {
    return Number((raw as { id: unknown }).id);
  }
  if (typeof raw === 'number' || typeof raw === 'string') return Number(raw);
  return -10;
}

function outputNodeIdOf(sg: Record<string, unknown>): number {
  const raw = sg['outputNode'] as unknown;
  if (raw && typeof raw === 'object' && (raw as { id?: unknown }).id != null) {
    return Number((raw as { id: unknown }).id);
  }
  if (typeof raw === 'number' || typeof raw === 'string') return Number(raw);
  return -20;
}

function sgInputsOf(sg: Record<string, unknown>): Array<Record<string, unknown>> {
  return Array.isArray(sg['inputs']) ? (sg['inputs'] as Array<Record<string, unknown>>) : [];
}

/** Instance widgets_values usually follow the full subgraph input list, not the visible sockets. */
function widgetValuesFromInstance(instance: Record<string, unknown>, sg: Record<string, unknown>): Record<string, unknown> {
  const named = instance['widgets_values_named'];
  if (named && typeof named === 'object' && Object.keys(named as object).length) {
    return { ...(named as Record<string, unknown>) };
  }
  const values = Array.isArray(instance['widgets_values']) ? [...(instance['widgets_values'] as unknown[])] : [];
  const sgInputs = sgInputsOf(sg);
  if (sgInputs.length && values.length >= sgInputs.length) {
    const out: Record<string, unknown> = {};
    let vi = 0;
    for (const inp of sgInputs) {
      const name = String(inp.name || '');
      if (vi >= values.length) break;
      const val = values[vi++];
      if (vi < values.length && typeof values[vi] === 'string' && CONTROL.has(String(values[vi]).toLowerCase())) {
        vi += 1;
      }
      if (name) out[name] = val;
    }
    return out;
  }
  return zipWidgets(instance);
}

/** Map subgraph input slots to the instance's widget values (and later, parent links). */
function buildSlotValues(instance: Record<string, unknown>, sg: Record<string, unknown>): Map<number, unknown> {
  const slots = new Map<number, unknown>();
  const widgets = widgetValuesFromInstance(instance, sg);
  const instInputs = (instance['inputs'] as Array<Record<string, unknown>> | undefined) || [];
  const instByName = new Map(instInputs.map((inp) => [String(inp.name || ''), inp]));
  sgInputsOf(sg).forEach((inp, slot) => {
    const name = String(inp.name || '');
    if (!name) return;
    const instInp = instByName.get(name);
    // Parent-graph connections on the instance are handled after flatten, by name.
    if (instInp && instInp.link != null) {
      slots.set(slot, { __instanceLink: instInp.link, name, type: inp.type });
      return;
    }
    if (name in widgets) {
      slots.set(slot, widgets[name]);
    }
  });
  return slots;
}

type SlotValues = Map<number, unknown>;

function isImageType(t: unknown): boolean {
  return /IMAGE/i.test(String(t || ''));
}

function subgraphOutputSources(sg: Record<string, unknown>, prefix: string): Map<number, [string, number]> {
  const map = new Map<number, [string, number]>();
  const outId = outputNodeIdOf(sg);
  const links = Array.isArray(sg['links']) ? (sg['links'] as unknown[]) : [];
  for (const L of links) {
    const n = normalizeLink(L);
    if (!n) continue;
    if (n.targetId === outId) {
      map.set(n.targetSlot, [`${prefix}${n.originId}`, n.originSlot]);
    }
  }
  return map;
}

function applyParentLinksToInner(
  api: ApiGraph,
  instance: Record<string, unknown>,
  sg: Record<string, unknown>,
  prefix: string,
  parentLinks: Map<number, LinkTuple>,
): void {
  const instInputs = (instance['inputs'] as Array<Record<string, unknown>> | undefined) || [];
  const sgSlotByName = new Map(sgInputsOf(sg).map((inp, i) => [String(inp.name || ''), i]));
  const inId = inputNodeIdOf(sg);
  const sgLinks = Array.isArray(sg['links']) ? (sg['links'] as unknown[]) : [];
  const sgNodes = (sg['nodes'] as Array<Record<string, unknown>> | undefined) || [];
  const byId = new Map(sgNodes.map((n) => [String(n.id), n]));

  for (const instInp of instInputs) {
    if (instInp?.link == null) continue;
    const name = String(instInp.name || '');
    const sgSlot = sgSlotByName.get(name);
    if (sgSlot == null) continue;
    const L = parentLinks.get(Number(instInp.link));
    if (!L) continue;
    const [originId, originSlot] = L;
    if (originId == null || Number(originId) < 0) continue;
    const parentRef: [string, number] = [String(originId), Number(originSlot)];
    for (const raw of sgLinks) {
      const n = normalizeLink(raw);
      if (!n || n.originId !== inId || n.originSlot !== sgSlot) continue;
      const target = byId.get(String(n.targetId));
      if (!target) continue;
      const tInputs = (target.inputs as Array<Record<string, unknown>> | undefined) || [];
      const tInp = tInputs[n.targetSlot] || tInputs.find((x) => Number(x.link) === n.id);
      const inputName = String(tInp?.name || '');
      if (!inputName) continue;
      const node = api[`${prefix}${n.targetId}`];
      if (!node) continue;
      node.inputs[inputName] = parentRef;
    }
  }
}

function remapInstanceOutputs(api: ApiGraph, instanceOutputs: Map<string, Map<number, [string, number]>>): void {
  let changed = true;
  let guard = 0;
  while (changed && guard < 8) {
    changed = false;
    guard += 1;
    for (const node of Object.values(api)) {
      for (const [k, v] of Object.entries(node.inputs || {})) {
        if (!Array.isArray(v) || v.length !== 2) continue;
        const src = String(v[0]);
        const slot = Number(v[1]);
        const m = instanceOutputs.get(src);
        if (!m || !m.has(slot)) continue;
        node.inputs[k] = m.get(slot)!;
        changed = true;
      }
    }
  }
}


const SKIP_TYPES = new Set([
  'MarkdownNote',
  'Note',
  'Label (rgthree)',
  'Fast Groups Bypasser (rgthree)',
]);

function isSkippedType(ntype: string): boolean {
  return SKIP_TYPES.has(ntype);
}

function isInactiveMode(node: Record<string, unknown>): boolean {
  const mode = Number(node['mode'] ?? 0);
  return mode === 2 || mode === 4;
}

function nodeCenter(node: Record<string, unknown>): [number, number] {
  const pos = Array.isArray(node['pos']) ? (node['pos'] as unknown[]) : [0, 0];
  const size = Array.isArray(node['size']) ? (node['size'] as unknown[]) : [0, 0];
  return [Number(pos[0] || 0) + Number(size[0] || 0) / 2, Number(pos[1] || 0) + Number(size[1] || 0) / 2];
}

function nodeInGroup(node: Record<string, unknown>, group: Record<string, unknown>): boolean {
  const b = group['bounding'];
  if (!Array.isArray(b) || b.length < 4) return false;
  const [cx, cy] = nodeCenter(node);
  const x = Number(b[0]), y = Number(b[1]), w = Number(b[2]), h = Number(b[3]);
  return cx >= x && cx <= x + w && cy >= y && cy <= y + h;
}

/** Enable named groups (mode 0) and bypass other groups (mode 4). Ungrouped nodes stay as saved. */
export function activateWorkflowGroups(data: Record<string, unknown>, titles: string[]): Record<string, unknown> {
  const groups = Array.isArray(data['groups']) ? (data['groups'] as Array<Record<string, unknown>>) : [];
  if (!titles.length || !groups.length) return data;
  const enabled = groups.filter((g) => titles.includes(String(g['title'] || '')));
  if (!enabled.length) return data;
  const nodes = Array.isArray(data['nodes']) ? (data['nodes'] as Array<Record<string, unknown>>) : [];
  const next = nodes.map((n) => {
    if (enabled.some((g) => nodeInGroup(n, g))) return { ...n, mode: 0 };
    // Bypass other groups and leftover ungrouped nodes (e.g. a shared LoRA loader).
    return { ...n, mode: 4 };
  });
  return { ...data, nodes: next };
}

function withTitle(node: Record<string, unknown>, rec: ApiNode): ApiNode {
  const title = node['title'];
  if (title != null && String(title).trim()) {
    rec._meta = { title: String(title) };
  }
  return rec;
}

function flattenGraph(
  data: Record<string, unknown>,
  catalog?: Map<string, Record<string, unknown>>,
  incomingSlots?: SlotValues,
): ApiGraph {
  const cat = catalog || subgraphsOf(data);
  const nodes = (data['nodes'] as Array<Record<string, unknown>> | undefined) || [];
  const links = linkIndex(data['links']);
  const inputNodeId = inputNodeIdOf(data);

  const real = nodes.filter((n) => n && !isSkippedType(String(n.type || '')) && !isInactiveMode(n));
  if (
    real.length === 1 &&
    typeof real[0].type === 'string' &&
    isUuid(real[0].type) &&
    cat.has(real[0].type)
  ) {
    const inst = real[0];
    const sg = cat.get(inst.type as string) as Record<string, unknown>;
    const slots = buildSlotValues(inst, sg);
    const inner = flattenGraph(sg, cat, slots);
    return inner;
  }

  const api: ApiGraph = {};
  const pendingImage: Array<{ slot: number; nodeKey: string; inputName: string; type: unknown }> = [];
  const instanceOutputs = new Map<string, Map<number, [string, number]>>();

  for (const node of nodes) {
    if (!node) continue;
    const ntype = String(node.type || '');
    const keepOptionalLoader = isInactiveMode(node) && ntype === 'LoadImage';
    if (isSkippedType(ntype) || (isInactiveMode(node) && !keepOptionalLoader)) continue;
    const nid = node.id;
    if (nid == null || Number(nid) < 0) continue;
    if (cat.has(ntype)) {
      const sg = cat.get(ntype) as Record<string, unknown>;
      const slots = buildSlotValues(node, sg);
      const inner = flattenGraph(sg, cat, slots);
      const prefix = `${nid}:`;
      for (const [k, v] of Object.entries(inner)) {
        const newKey = `${prefix}${k}`;
        const inputs: Record<string, unknown> = {};
        for (const [ik, iv] of Object.entries(v.inputs)) {
          if (Array.isArray(iv) && iv.length === 2 && typeof iv[0] === 'string' && Object.prototype.hasOwnProperty.call(inner, String(iv[0]))) {
            inputs[ik] = [`${prefix}${iv[0]}`, iv[1]];
          } else {
            inputs[ik] = iv;
          }
        }
        const rec: ApiNode = { class_type: v.class_type, inputs };
        if (v._meta) rec._meta = v._meta;
        api[newKey] = rec;
      }
      applyParentLinksToInner(api, node, sg, prefix, links);
      instanceOutputs.set(String(nid), subgraphOutputSources(sg, prefix));
      continue;
    }
    const inputs: Record<string, unknown> = {};
    for (const inp of (node.inputs as Array<Record<string, unknown>> | undefined) || []) {
      const name = inp?.name;
      const link = inp?.link;
      if (name == null || link == null || !links.has(Number(link))) continue;
      const [originId, originSlot] = links.get(Number(link))!;
      const oid = Number(originId);
      const oslot = Number(originSlot);
      if (incomingSlots && (oid === inputNodeId || oid < 0)) {
        if (incomingSlots.has(oslot)) {
          const sv = incomingSlots.get(oslot);
          if (sv && typeof sv === 'object' && sv !== null && '__instanceLink' in (sv as object)) {
            // Resolved later from the parent graph, by input name.
          } else {
            inputs[String(name)] = sv;
          }
        } else {
          const sgInp = sgInputsOf(data)[oslot];
          if (sgInp && isImageType(sgInp.type) && name != null) {
            pendingImage.push({ slot: oslot, nodeKey: String(nid), inputName: String(name), type: sgInp.type });
          }
        }
        continue;
      }
      if (originId != null && Number(originId) >= 0) {
        inputs[String(name)] = [String(originId), Number(originSlot)];
      }
    }
    for (const [name, val] of Object.entries(zipWidgets(node))) {
      if (!(name in inputs)) inputs[name] = val;
    }
    const rec = withTitle(node, { class_type: ntype, inputs });
    if (keepOptionalLoader) {
      rec._meta = { ...(rec._meta || {}), optional: true, bypassed: true };
    }
    api[String(nid)] = rec;
  }

  remapInstanceOutputs(api, instanceOutputs);

  // Inject LoadImage for unsourced IMAGE GraphInput slots (official LTX I2V/FLF2V).
  const loadersBySlot = new Map<number, string>();
  for (const p of pendingImage) {
    let loaderId = loadersBySlot.get(p.slot);
    if (!loaderId) {
      loaderId = 'load_image_slot_' + p.slot;
      api[loaderId] = {
        class_type: 'LoadImage',
        inputs: { image: 'example.png' },
        _meta: { title: p.slot === 0 ? 'First Frame' : p.slot === 1 ? 'Last Frame' : 'Image Slot ' + p.slot },
      };
      loadersBySlot.set(p.slot, loaderId);
    }
    const target = api[p.nodeKey];
    if (target) target.inputs[p.inputName] = [loaderId, 0];
  }

  return api;
}

export function uiWorkflowToApi(data: unknown, options?: { enableGroups?: string[] }): ApiGraph | null {
  if (!data || typeof data !== 'object') return null;
  let rec = data as Record<string, unknown>;
  if (rec.prompt && typeof rec.prompt === 'object') {
    return uiWorkflowToApi(rec.prompt, options);
  }
  if (options?.enableGroups?.length && Array.isArray(rec.nodes)) {
    rec = activateWorkflowGroups(rec, options.enableGroups);
  }
  const values = Object.values(rec);
  if (values.some((v) => v && typeof v === 'object' && 'class_type' in (v as object))) {
    const api: ApiGraph = {};
    for (const [k, v] of Object.entries(rec)) {
      if (v && typeof v === 'object' && 'class_type' in (v as object)) {
        api[k] = v as { class_type: string; inputs: Record<string, unknown> };
      }
    }
    return api;
  }
  if (!Array.isArray(rec.nodes)) return null;
  return flattenGraph(rec);
}
