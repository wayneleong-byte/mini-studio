import type { GenerationParams } from '@/types/workflow';
import type { WorkflowNode } from '@/types/comfyui';

function resolveSeed(seed: number): number {
  return Number.isFinite(seed) && seed >= 0 ? Math.floor(seed) : Math.floor(Math.random() * 1_000_000_000);
}

const PROMPT_KEYS = new Set(['prompt', 'text', 'positive', 'value']);
const WIDTH_KEYS = new Set(['width']);
const HEIGHT_KEYS = new Set(['height']);
const SEED_KEYS = new Set(['seed', 'noise_seed']);
const DURATION_KEYS = new Set(['duration', 'length', 'num_frames', 'frame_count', 'frames', 'frames_number']);
const FPS_KEYS = new Set(['fps', 'frame_rate', 'framerate']);
const IMAGE_INPUT_KEYS = new Set(['input', 'image', 'first_frame', 'last_frame', 'images']);
const IMAGE_CONSUMER_RE = /ResizeImageMaskNode|LTXVPreprocess|LTXVImgToVideo/i;
const OUTPUT_NODE_RE =
  /^(SaveImage|SaveVideo|SaveAnimatedWEBP|SaveAnimatedPNG|PreviewAny|PreviewImage|PreviewAudio|CreateVideo|SaveAudio|SaveAudioMP3|SaveAudioOpus|VHS_VideoCombine|VHS_SaveVideo)$/i;

function isConn(v: unknown): boolean {
  return Array.isArray(v) && v.length === 2 && (typeof v[0] === 'string' || typeof v[0] === 'number');
}

function snap32(n: number): number {
  return Math.min(4096, Math.max(32, Math.round(n / 32) * 32));
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Expand Comfy %date:...% tokens and strip characters illegal in Windows filenames. */
export function sanitizeFilenamePrefix(prefix: string): string {
  const now = new Date();
  const stamp =
    String(now.getFullYear()) +
    pad2(now.getMonth() + 1) +
    pad2(now.getDate()) +
    pad2(now.getHours()) +
    pad2(now.getMinutes()) +
    pad2(now.getSeconds());
  let out = prefix.replace(/%date:[^%]*%/gi, stamp);
  out = out.replace(/[:*?"<>|]/g, '-');
  out = out.replace(/%/g, '');
  out = out.replace(/-+/g, '-').replace(/^-|-$/g, '');
  return out || 'SuperStudio';
}


function connId(v: unknown): string | null {
  return isConn(v) ? String((v as [unknown, unknown])[0]) : null;
}

function resolveConstantBool(
  workflow: Record<string, WorkflowNode>,
  value: unknown,
  seen: Set<string> = new Set(),
): boolean | null {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    if (s === 'true' || s === '1') return true;
    if (s === 'false' || s === '0') return false;
  }
  if (!isConn(value)) return null;
  const id = String((value as [unknown, unknown])[0]);
  if (!id || seen.has(id) || !workflow[id]) return null;
  seen.add(id);
  const node = workflow[id];
  const ct = node.class_type || '';
  if (/PrimitiveBoolean/i.test(ct) || ct === 'ComfyBoolNode') {
    return resolveConstantBool(workflow, node.inputs?.value, seen);
  }
  if (ct === 'Reroute') {
    const first = Object.values(node.inputs || {})[0];
    return resolveConstantBool(workflow, first, seen);
  }
  return null;
}

/**
 * When ComfySwitchNode.switch is a constant boolean, rewire consumers to the
 * active branch and drop the switch. Then prune nodes not feeding any output.
 * Removes optional prompt-enhancer CLIPLoader nodes (e.g. gemma4_e2b) that stay
 * in the exported graph even when the enhancer toggle is false.
 */
export function resolveConstantSwitchesAndPrune(
  workflow: Record<string, WorkflowNode>,
): Record<string, WorkflowNode> {
  const result: Record<string, WorkflowNode> = JSON.parse(JSON.stringify(workflow));

  const switchIds = Object.entries(result)
    .filter(([, n]) => n.class_type === 'ComfySwitchNode')
    .map(([id]) => id);

  for (const sid of switchIds) {
    const node = result[sid];
    if (!node) continue;
    const flag = resolveConstantBool(result, node.inputs?.switch);
    if (flag == null) continue;
    const active = flag ? node.inputs?.on_true : node.inputs?.on_false;
    if (active === undefined) continue;
    for (const other of Object.values(result)) {
      if (!other?.inputs) continue;
      for (const [k, v] of Object.entries(other.inputs)) {
        if (isConn(v) && String((v as [unknown, unknown])[0]) === sid) {
          other.inputs[k] = active as never;
        }
      }
    }
    delete result[sid];
  }

  const referenced = new Set<string>();
  const stack: string[] = [];
  for (const [id, node] of Object.entries(result)) {
    if (OUTPUT_NODE_RE.test(node.class_type || '')) stack.push(id);
  }
  if (!stack.length) return result;

  while (stack.length) {
    const id = stack.pop()!;
    if (referenced.has(id)) continue;
    referenced.add(id);
    const node = result[id];
    if (!node?.inputs) continue;
    for (const v of Object.values(node.inputs)) {
      const cid = connId(v);
      if (cid && result[cid] && !referenced.has(cid)) stack.push(cid);
    }
  }

  for (const id of Object.keys(result)) {
    if (!referenced.has(id)) delete result[id];
  }
  return result;
}

function nodeNeedsImageInput(node: WorkflowNode): boolean {
  const ct = node.class_type || '';
  if (!IMAGE_CONSUMER_RE.test(ct)) return false;
  const inputs = node.inputs || {};
  for (const [k, v] of Object.entries(inputs)) {
    if (IMAGE_INPUT_KEYS.has(k.toLowerCase()) && isConn(v)) return false;
    if (IMAGE_INPUT_KEYS.has(k.toLowerCase()) && v != null && v !== '') return false;
  }
  return true;
}

function imageInputKeyFor(node: WorkflowNode): string {
  const inputs = node.inputs || {};
  for (const [k, v] of Object.entries(inputs)) {
    if (IMAGE_INPUT_KEYS.has(k.toLowerCase()) && (v == null || v === '')) return k;
  }
  if (/ResizeImageMaskNode/i.test(node.class_type || '')) return 'input';
  if (/LTXVImgToVideo/i.test(node.class_type || '')) return 'image';
  if (/LTXVPreprocess/i.test(node.class_type || '')) return 'image';
  return 'input';
}


/**
 * Parameterize an official / local API-format graph with Mini Studio form values.
 * Conservative: only overwrite scalar inputs that look like prompt/size/seed/duration/fps,
 * and LoadImage file names when first/last/ref images are provided.
 * Also maps form values onto Primitive* nodes that feed width/height/duration/fps/seed,
 * and injects LoadImage → ResizeImageMaskNode.input (and similar) when an image is supplied
 * but no loader exists.
 * Also resolves constant ComfySwitchNode branches so optional enhancer CLIP nodes
 * are dropped when the enhancer toggle is off.
 */
export function applyBlueprintParams(
  workflow: Record<string, WorkflowNode>,
  params: GenerationParams,
): Record<string, WorkflowNode> {
  let result: Record<string, WorkflowNode> = JSON.parse(JSON.stringify(workflow));
  const width = snap32(params.width);
  const height = snap32(params.height);
  const seed = resolveSeed(params.seed);
  const duration = params.duration ?? 5;
  const fps = params.fps ?? 24;
  const frames = Math.max(1, Math.round(duration * fps));

  const setPrimitive = (id: string, value: unknown) => {
    const p = result[id];
    if (!p) return;
    const inputs = p.inputs || {};
    inputs.value = value;
    p.inputs = inputs;
  };

  const roleOfKey = (lk: string): 'width' | 'height' | 'seed' | 'duration' | 'frames' | 'fps' | null => {
    if (WIDTH_KEYS.has(lk) || lk === 'resize_type.width') return 'width';
    if (HEIGHT_KEYS.has(lk) || lk === 'resize_type.height') return 'height';
    if (SEED_KEYS.has(lk)) return 'seed';
    if (lk === 'duration') return 'duration';
    if (DURATION_KEYS.has(lk)) return 'frames';
    if (FPS_KEYS.has(lk)) return 'fps';
    return null;
  };

  // Official LTX graphs often put width/height/duration/fps on PrimitiveInt nodes
  // that only feed ComfyMathExpression (e.g. a/2 or a*b+1), so the consumer key is values.a.
  const tagPrimitive = (id: string | null, role: string, seen: Set<string>) => {
    if (!id || !result[id] || seen.has(id)) return;
    seen.add(id);
    const node = result[id];
    const ct = node.class_type || '';
    if (/Primitive/i.test(ct)) {
      if (role === 'width') setPrimitive(id, width);
      else if (role === 'height') setPrimitive(id, height);
      else if (role === 'seed') setPrimitive(id, seed);
      else if (role === 'duration') setPrimitive(id, duration);
      else if (role === 'frames') setPrimitive(id, frames);
      else if (role === 'fps') setPrimitive(id, fps);
      return;
    }
    if (ct === 'Reroute') {
      const first = Object.values(node.inputs || {})[0];
      tagPrimitive(connId(first), role, seen);
      return;
    }
    if (ct === 'ComfyMathExpression') {
      const expr = String(node.inputs?.expression || '').replace(/\s+/g, '');
      if (role === 'frames' && /a\*b/.test(expr)) {
        tagPrimitive(connId(node.inputs?.['values.a'] ?? node.inputs?.a), 'duration', seen);
        tagPrimitive(connId(node.inputs?.['values.b'] ?? node.inputs?.b), 'fps', seen);
        return;
      }
      for (const [k, v] of Object.entries(node.inputs || {})) {
        if (k === 'expression') continue;
        const cid = connId(v);
        if (cid) tagPrimitive(cid, role, seen);
      }
    }
  };

  for (const node of Object.values(result)) {
    for (const [key, value] of Object.entries(node.inputs || {})) {
      const cid = connId(value);
      if (!cid) continue;
      const lk = key.toLowerCase();
      const role = roleOfKey(lk);
      if (role) tagPrimitive(cid, role, new Set());
    }
  }

  for (const [id, node] of Object.entries(result)) {
    const inputs = node.inputs || {};
    const ct = node.class_type || '';

    for (const [key, value] of Object.entries(inputs)) {
      const lk = key.toLowerCase();
      if (isConn(value)) continue;
      if (PROMPT_KEYS.has(lk) && typeof value === 'string' && params.prompt) {
        // Don't clobber upsampler templates like "Aspect ratio: ... Request: {a}"
        if (value.includes('{a}') || value.includes('Aspect ratio:')) continue;
        if (ct === 'StringFormat') continue;
        if (/system\s*prompt|系统提示/i.test(String(node._meta?.title || ''))) continue;
        inputs[key] = params.prompt;
      } else if (WIDTH_KEYS.has(lk) && typeof value === 'number') {
        inputs[key] = width;
      } else if (HEIGHT_KEYS.has(lk) && typeof value === 'number') {
        inputs[key] = height;
      } else if (SEED_KEYS.has(lk) && typeof value === 'number') {
        inputs[key] = seed;
      } else if (DURATION_KEYS.has(lk) && typeof value === 'number') {
        // Official LTX graphs often use frame counts, not seconds.
        if (lk === 'duration') inputs[key] = duration;
        else inputs[key] = frames;
      } else if (FPS_KEYS.has(lk) && typeof value === 'number') {
        inputs[key] = fps;
      }
    }

    if (ct === 'ResolutionSelector') {
      if ('megapixels' in inputs && typeof inputs.megapixels === 'number') {
        inputs.megapixels = Math.max(0.1, Math.round(((width * height) / 1_000_000) * 10) / 10);
      }
    }

    if (typeof inputs.filename_prefix === 'string') {
      inputs.filename_prefix = sanitizeFilenamePrefix(inputs.filename_prefix);
    }

    // Official T2I keeps the demo prompt on ComfySwitchNode.on_false with switch=false,
    // so the user prompt written to TextGenerate never reaches the encoder.
    if (ct === 'ComfySwitchNode' && params.prompt) {
      for (const key of ['on_false', 'on_true'] as const) {
        const v = inputs[key];
        if (typeof v === 'string' && v.trim() && !isConn(v)) {
          inputs[key] = params.prompt;
        }
      }
    }

    if (ct === 'PrimitiveStringMultiline' && typeof inputs.value === 'string' && params.prompt) {
      if (!/system\s*prompt|系统提示/i.test(String(node._meta?.title || ''))) {
        inputs.value = params.prompt;
      }
    }

    result[id] = { ...node, inputs };
  }

  const first = params.firstFrameName || params.imageName || params.refImages?.[0];
  const last = params.lastFrameName;
  const refs = (params.refImages ?? []).filter((n): n is string => typeof n === 'string' && n.trim().length > 0);

  const loaderRank = (id: string, node: WorkflowNode): number => {
    const title = String(node._meta?.title || '').toLowerCase();
    if (/image[ _-]?1|edited|character|first/.test(title)) return 0;
    if (/image[ _-]?2|reference|last/.test(title)) return 1;
    const slot = /^load_image_slot_(\d+)$/.exec(id);
    if (slot) return Number(slot[1]);
    return 20 + (Number.parseInt(id, 10) || 0);
  };

  const listLoaders = () =>
    Object.entries(result)
      .filter(([, n]) => n.class_type === 'LoadImage' && typeof n.inputs?.image === 'string')
      .sort((a, b) => loaderRank(a[0], a[1]) - loaderRank(b[0], b[1]) || a[0].localeCompare(b[0], undefined, { numeric: true }));

  let loaders = listLoaders();
  const missingImageTargets = Object.entries(result).filter(([, n]) => nodeNeedsImageInput(n));

  if ((first || last) && missingImageTargets.length) {
    if (loaders.length === 0) {
      const id0 = 'load_image_00';
      result[id0] = {
        class_type: 'LoadImage',
        inputs: { image: first || last || 'example.png' },
        _meta: { title: 'First Frame' },
      } as WorkflowNode;
      if (last && first) {
        result['load_image_01'] = {
          class_type: 'LoadImage',
          inputs: { image: last },
          _meta: { title: 'Last Frame' },
        } as WorkflowNode;
      }
    }
    loaders = listLoaders();
  }

  if (refs.length && loaders.length) {
    refs.forEach((name, i) => {
      if (loaders[i]) loaders[i][1].inputs.image = name;
    });
  } else {
    if (first && loaders[0]) {
      loaders[0][1].inputs.image = first;
    }
    if (last && loaders.length >= 2) {
      loaders[loaders.length - 1][1].inputs.image = last;
    } else if (last && loaders[0] && !first) {
      loaders[0][1].inputs.image = last;
    }
  }

  // Wire image consumers that still lack an image connection (including missing keys).
  const consumers = Object.entries(result)
    .filter(([, n]) => nodeNeedsImageInput(n))
    .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));

  if (loaders.length && consumers.length) {
    consumers.forEach(([, node], i) => {
      const loader =
        consumers.length >= 2 && loaders.length >= 2
          ? loaders[Math.min(i, loaders.length - 1)]
          : loaders[0];
      if (!loader) return;
      const key = imageInputKeyFor(node);
      node.inputs = node.inputs || {};
      node.inputs[key] = [loader[0], 0];
    });
  }

  // Bypass frontend-only Reroute nodes (LTX-2.3 official graphs).
  result = resolveRerouteNodes(result);

  // Official LTX blueprints end at CreateVideo with no SaveVideo consumer.
  // CreateVideo is not an OUTPUT_NODE, so ComfyUI API rejects the prompt
  // ("Prompt has no outputs") or never persists a file. Attach SaveVideo.
  result = ensureSaveVideoForCreateVideo(result);
  // LTX PreviewAny only previews enhancer text; drop it when SaveVideo exists.
  result = stripTextOnlyPreviewAny(result);

  // User kept only distilled-fp8 on disk; remap missing 2.3 dev checkpoint.
  result = mapOnDiskCheckpoints(result, {
    'ltx-2.3-22b-dev-fp8.safetensors': 'ltx-2.3-22b-distilled-fp8.safetensors',
  });

  // Drop inactive constant-switch branches (optional prompt enhancer CLIP, etc.).
  result = resolveConstantSwitchesAndPrune(result);

  return result;
}

/** Ensure each CreateVideo feeds a SaveVideo so the API prompt has a real output. */
/** Bypass frontend-only Reroute nodes left in API graphs. */
function resolveRerouteNodes(
  workflow: Record<string, WorkflowNode>,
): Record<string, WorkflowNode> {
  const result: Record<string, WorkflowNode> = JSON.parse(JSON.stringify(workflow));
  const rerouteIds = Object.entries(result)
    .filter(([, n]) => n.class_type === 'Reroute')
    .map(([id]) => id);
  for (const rid of rerouteIds) {
    const node = result[rid];
    if (!node) continue;
    const first = Object.values(node.inputs || {})[0];
    for (const other of Object.values(result)) {
      if (!other?.inputs) continue;
      for (const [k, v] of Object.entries(other.inputs)) {
        if (isConn(v) && String((v as [unknown, unknown])[0]) === rid) {
          other.inputs[k] = (first === undefined ? v : first) as never;
        }
      }
    }
    delete result[rid];
  }
  return result;
}


function stripTextOnlyPreviewAny(
  workflow: Record<string, WorkflowNode>,
): Record<string, WorkflowNode> {
  const hasSaveVideo = Object.values(workflow).some((n) => n.class_type === 'SaveVideo');
  if (!hasSaveVideo) return workflow;
  const result: Record<string, WorkflowNode> = JSON.parse(JSON.stringify(workflow));
  for (const [id, node] of Object.entries(result)) {
    if (node.class_type === 'PreviewAny') delete result[id];
  }
  return result;
}
function ensureSaveVideoForCreateVideo(
  workflow: Record<string, WorkflowNode>,
): Record<string, WorkflowNode> {
  const result: Record<string, WorkflowNode> = JSON.parse(JSON.stringify(workflow));
  const createIds = Object.entries(result)
    .filter(([, n]) => n.class_type === 'CreateVideo')
    .map(([id]) => id);
  if (!createIds.length) return result;

  const savedSources = new Set<string>();
  for (const node of Object.values(result)) {
    if (node.class_type !== 'SaveVideo') continue;
    const vid = node.inputs?.video;
    if (Array.isArray(vid) && vid.length >= 1) savedSources.add(String(vid[0]));
  }

  let i = 0;
  for (const cid of createIds) {
    if (savedSources.has(cid)) continue;
    const sid = 'save_video_auto_' + i++;
    result[sid] = {
      class_type: 'SaveVideo',
      inputs: {
        video: [cid, 0],
        filename_prefix: sanitizeFilenamePrefix('SuperStudio-LTX'),
        format: 'auto',
      },
      _meta: { title: 'Save Video (Studio)' },
    } as WorkflowNode;
  }
  return result;
}


/** Map official blueprint weight names onto the files actually present on this machine. */
export function mapOnDiskCheckpoints(
  workflow: Record<string, WorkflowNode>,
  replacements: Record<string, string>,
): Record<string, WorkflowNode> {
  const result: Record<string, WorkflowNode> = JSON.parse(JSON.stringify(workflow));
  for (const node of Object.values(result)) {
    for (const [k, v] of Object.entries(node.inputs || {})) {
      if (typeof v === 'string' && replacements[v]) {
        node.inputs[k] = replacements[v];
      }
    }
  }
  return result;
}
