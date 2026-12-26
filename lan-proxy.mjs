/**
 * LAN front door for Mini Studio.
 * Listens on 0.0.0.0:3000, forwards HTTP and Next HMR to Next on 127.0.0.1:3001,
 * and forwards ComfyUI WebSocket /ws to 127.0.0.1:8188 so browsers opening the
 * LAN URL are not blocked from talking to loopback.
 */
import http from 'node:http';
import net from 'node:net';

const PUBLIC_HOST = process.env.LAN_PROXY_HOST || '0.0.0.0';
const PUBLIC_PORT = Number(process.env.LAN_PROXY_PORT || 3000);
const NEXT_HOST = process.env.NEXT_INTERNAL_HOST || '127.0.0.1';
const NEXT_PORT = Number(process.env.NEXT_INTERNAL_PORT || 3001);
const comfyUrl = new URL(process.env.COMFYUI_HOST || 'http://127.0.0.1:8188');
const COMFY_HOST = comfyUrl.hostname;
const COMFY_PORT = Number(comfyUrl.port || 8188);
const FF_HOST = process.env.FACEFUSION_HOST || '127.0.0.1';
const FF_PORT = Number(process.env.FACEFUSION_PORT || 7860);
const FF_PREFIX = '/facefusion-ui';

function isComfyWebSocket(url = '') {
  return url.startsWith('/ws:') || url === '/ws' || url.startsWith('/ws?');
}

function isFaceFusion(url = '') {
  return url === FF_PREFIX || url.startsWith(FF_PREFIX + '/') || url.startsWith(FF_PREFIX + '?');
}

function faceFusionPath(url = '') {
  let p = url.slice(FF_PREFIX.length);
  if (!p) return '/';
  return p.startsWith('/') || p.startsWith('?') ? p : '/' + p;
}

function proxyFaceFusionHttp(req, res) {
  const headers = { ...req.headers, host: `${FF_HOST}:${FF_PORT}` };
  const up = http.request(
    {
      hostname: FF_HOST,
      port: FF_PORT,
      path: faceFusionPath(req.url),
      method: req.method,
      headers,
    },
    (incoming) => {
      res.writeHead(incoming.statusCode || 502, incoming.headers);
      incoming.pipe(res);
    }
  );
  up.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('FaceFusion 介面尚未啟動或無法連線：' + err.message);
  });
  req.pipe(up);
}

function proxyHttp(req, res) {
  if (isFaceFusion(req.url || '')) {
    proxyFaceFusionHttp(req, res);
    return;
  }
  const headers = { ...req.headers };
  const up = http.request(
    {
      hostname: NEXT_HOST,
      port: NEXT_PORT,
      path: req.url,
      method: req.method,
      headers,
    },
    (incoming) => {
      res.writeHead(incoming.statusCode || 502, incoming.headers);
      incoming.pipe(res);
    }
  );
  up.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Mini Studio proxy could not reach Next.js: ' + err.message);
  });
  req.pipe(up);
}

function proxyUpgrade(req, clientSocket, head) {
  const toComfy = isComfyWebSocket(req.url || '');
  const toFf = isFaceFusion(req.url || '');
  const hostname = toComfy ? COMFY_HOST : toFf ? FF_HOST : NEXT_HOST;
  const port = toComfy ? COMFY_PORT : toFf ? FF_PORT : NEXT_PORT;
  const destPath = toFf ? faceFusionPath(req.url || '') : req.url;
  const dest = net.connect(port, hostname, () => {
    const lines = [`${req.method} ${destPath} HTTP/1.1`];
    for (const [key, value] of Object.entries(req.headers)) {
      if (value === undefined) continue;
      const lower = key.toLowerCase();
      // ComfyUI 會拒絕來自 Mini Studio 頁面的 Origin，轉發時改成本機 ComfyUI 自己的來源。
      if (toComfy && lower === 'origin') continue;
      if (toComfy && lower === 'host') continue;
      const val = Array.isArray(value) ? value.join(', ') : value;
      lines.push(`${key}: ${val}`);
    }
    if (toComfy) {
      lines.push(`Host: ${COMFY_HOST}:${COMFY_PORT}`);
      lines.push(`Origin: http://${COMFY_HOST}:${COMFY_PORT}`);
    }
    lines.push('', '');
    dest.write(lines.join('\r\n'));
    if (head && head.length) dest.write(head);
    dest.pipe(clientSocket);
    clientSocket.pipe(dest);
  });
  const fail = () => {
    try { clientSocket.destroy(); } catch {}
    try { dest.destroy(); } catch {}
  };
  dest.on('error', fail);
  clientSocket.on('error', fail);
}

const server = http.createServer(proxyHttp);
server.on('upgrade', proxyUpgrade);
server.listen(PUBLIC_PORT, PUBLIC_HOST, () => {
  console.log(
    `LAN proxy listening on http://${PUBLIC_HOST}:${PUBLIC_PORT} -> Next ${NEXT_HOST}:${NEXT_PORT}, Comfy WS ${COMFY_HOST}:${COMFY_PORT}/ws, FaceFusion ${FF_HOST}:${FF_PORT}${FF_PREFIX}`
  );
});

