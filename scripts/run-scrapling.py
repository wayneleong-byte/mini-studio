"""Run the installed Scrapling fetchers and print a JSON result."""
from __future__ import annotations

import argparse
import json
import os
import re
import socket
import ssl
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path
from urllib.parse import urljoin, urlparse


SCRIPT_DIR = Path(__file__).resolve().parent
BASE_BUNDLE = SCRIPT_DIR / ".ca-bundle.pem"
RUN_LOG = SCRIPT_DIR / ".scrapling-runs.log"
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
DNS_PROXY_URL = ""
DNS8888_LOG = SCRIPT_DIR / ".scrapling-dns8888.log"


def _log(msg: str) -> None:
    line = time.strftime("%Y-%m-%d %H:%M:%S") + " " + msg
    try:
        with RUN_LOG.open("a", encoding="utf-8") as fh:
            fh.write(line + "\n")
    except Exception:
        pass
    print(line, file=sys.stderr, flush=True)


def _pem_from_der(der: bytes) -> bytes:
    return ssl.DER_cert_to_PEM_cert(der).encode("ascii")


def _windows_store_pems() -> list[bytes]:
    pems: list[bytes] = []
    if not (sys.platform == "win32" and hasattr(ssl, "enum_certificates")):
        return pems
    # AuthRoot is Microsoft's third-party root store; t285 only used ROOT+CA.
    for store in ("ROOT", "CA", "AuthRoot"):
        try:
            for cert, _encoding, _trust in ssl.enum_certificates(store):
                try:
                    pems.append(_pem_from_der(cert))
                except Exception:
                    continue
        except Exception:
            continue
    return pems


def _build_ca_bundle() -> str:
    """certifi + Windows ROOT/CA/AuthRoot, so curl_cffi has a complete trust store."""
    pem_parts: list[bytes] = []
    try:
        import certifi
        pem_parts.append(Path(certifi.where()).read_bytes())
    except Exception:
        pass
    pem_parts.extend(_windows_store_pems())
    if not pem_parts:
        return ""
    BASE_BUNDLE.write_bytes(b"\n".join(pem_parts) + b"\n")
    return str(BASE_BUNDLE)


def _install_ca_env() -> str:
    bundle = _build_ca_bundle()
    if bundle and os.path.exists(bundle):
        for key in ("SSL_CERT_FILE", "CURL_CA_BUNDLE", "REQUESTS_CA_BUNDLE"):
            os.environ[key] = bundle
    return bundle


def _is_issuer_error(exc: BaseException) -> bool:
    msg = str(exc).lower()
    return (
        "unable to get local issuer certificate" in msg
        or "curl: (60)" in msg
        or "ssl certificate openssl verify" in msg
    )


def _peer_leaf_der(url: str) -> bytes | None:
    parsed = urlparse(url)
    host = parsed.hostname
    if not host or (parsed.scheme or "https") != "https":
        return None
    port = parsed.port or 443
    ctx = ssl._create_unverified_context()
    with socket.create_connection((host, port), timeout=15) as sock:
        with ctx.wrap_socket(sock, server_hostname=host) as ssock:
            return ssock.getpeercert(binary_form=True)


def _aia_urls(der: bytes) -> list[str]:
    urls: list[str] = []
    leaf_path = ""
    try:
        fd, leaf_path = tempfile.mkstemp(suffix=".cer")
        os.close(fd)
        Path(leaf_path).write_bytes(der)
        proc = subprocess.run(
            ["certutil", "-dump", leaf_path],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=20,
            creationflags=NO_WINDOW,
        )
        blob = (proc.stdout or "") + "\n" + (proc.stderr or "")
        in_ca_issuers = False
        for line in blob.splitlines():
            if "1.3.6.1.5.5.7.48.2" in line:
                in_ca_issuers = True
            if in_ca_issuers:
                m = re.search(r"URL=(https?://\S+)", line)
                if m:
                    urls.append(m.group(1).rstrip(")]},;"))
                    in_ca_issuers = False
    except Exception:
        pass
    finally:
        if leaf_path:
            try:
                os.remove(leaf_path)
            except OSError:
                pass
    if not urls:
        for match in re.findall(rb"https?://[^\s\x00-\x1f]+", der):
            try:
                urls.append(match.decode("ascii"))
            except Exception:
                continue
    cleaned = []
    for u in urls:
        if u.lower().endswith(".crl"):
            continue
        if u not in cleaned:
            cleaned.append(u)
    return cleaned


def _load_certs_from_bytes(data: bytes) -> list[bytes]:
    if b"BEGIN CERTIFICATE" in data:
        return [data if data.endswith(b"\n") else data + b"\n"]
    try:
        return [_pem_from_der(data)]
    except Exception:
        return []


def _download_certs(url: str) -> list[bytes]:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "SuperStudio-Scrapling-CA/1.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = resp.read()
        return _load_certs_from_bytes(data)
    except Exception as exc:
        _log(f"AIA download failed {url}: {exc}")
        return []


def _windows_verify_leaf(der: bytes) -> bool:
    """Use Windows (certutil + AIA) to check the leaf chains to a trusted root."""
    if sys.platform != "win32":
        return False
    path = ""
    try:
        fd, path = tempfile.mkstemp(suffix=".cer")
        os.close(fd)
        Path(path).write_bytes(der)
        proc = subprocess.run(
            ["certutil", "-verify", "-urlfetch", path],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=30,
            creationflags=NO_WINDOW,
        )
        text = (proc.stdout or "") + "\n" + (proc.stderr or "")
        # Every chain element must be dwErrorStatus=0. A trusted root can be 0
        # while an expired/untrusted leaf is not; matching any 0 is too loose.
        statuses = re.findall(r"dwErrorStatus=([0-9A-Fa-fx]+)", text)
        if statuses:
            return all(s.lower() in ("0", "0x0") for s in statuses)
        if proc.returncode == 0 and "FAILED" not in text.upper() and "0x800" not in text:
            return True
        return False
    except Exception as exc:
        _log(f"certutil verify failed: {exc}")
        return False
    finally:
        if path:
            try:
                os.remove(path)
            except OSError:
                pass


def _bundle_with_intermediates(base_bundle: str, extras: list[bytes], host: str) -> str:
    dest = SCRIPT_DIR / f".ca-bundle-{re.sub(r'[^A-Za-z0-9.-]+', '_', host)[:80]}.pem"
    parts = [Path(base_bundle).read_bytes()]
    parts.extend(extras)
    dest.write_bytes(b"\n".join(parts) + b"\n")
    return str(dest)


def _complete_bundle_for_url(url: str, base_bundle: str) -> str | None:
    """If Windows can build a trusted chain, add AIA intermediates for OpenSSL/curl_cffi."""
    if not base_bundle:
        return None
    try:
        leaf = _peer_leaf_der(url)
    except Exception as exc:
        _log(f"leaf fetch failed: {exc}")
        return None
    if not leaf:
        return None
    if not _windows_verify_leaf(leaf):
        _log("Windows trust store could not verify the server certificate; not loosening TLS.")
        return None
    extras: list[bytes] = []
    for aia in _aia_urls(leaf):
        extras.extend(_download_certs(aia))
    if not extras:
        _log("Windows verified the chain but no AIA certs were downloaded.")
        return None
    host = urlparse(url).hostname or "host"
    path = _bundle_with_intermediates(base_bundle, extras, host)
    _log(f"added {len(extras)} AIA cert(s) for {host} -> {path}")
    return path


def _default_image_root() -> Path:
    # 優先：SCRAPLING_IMAGE_ROOT；其次：COMFYUI_INPUT_DIR/scrapling；
    # 否則：LOCALAPPDATA（或 ~/AppData/Local）/Comfy-Desktop/ComfyUI-Shared/input/scrapling
    env_root = os.environ.get("SCRAPLING_IMAGE_ROOT", "").strip()
    if env_root:
        return Path(env_root)
    input_dir = os.environ.get("COMFYUI_INPUT_DIR", "").strip()
    if input_dir:
        return Path(input_dir) / "scrapling"
    base = os.environ.get("LOCALAPPDATA", "").strip() or str(Path.home() / "AppData" / "Local")
    return Path(base) / "Comfy-Desktop" / "ComfyUI-Shared" / "input" / "scrapling"


IMAGE_ROOT = _default_image_root()
MAX_IMAGES = 80
MIN_IMAGE_BYTES = 1024

_SRCSET_ATTRS = ("srcset",)
_LAZY_ATTRS = ("src", "data-src", "data-original", "data-lazy-src", "data-actualsrc")
_META_KEYS = (
    ("property", "og:image"),
    ("property", "og:image:url"),
    ("name", "twitter:image"),
    ("name", "twitter:image:src"),
)


def _is_image_magic(data: bytes) -> str | None:
    if len(data) < 12:
        return None
    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return ".gif"
    if data[:2] == b"BM":
        return ".bmp"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"
    if data[:4] == b"\x00\x00\x01\x00":
        return ".ico"
    if data[4:12] in (b"ftypavif", b"ftypavis"):
        return ".avif"
    if data[:4] in (b"II*\x00", b"MM\x00*"):
        return ".tiff"
    head = data[:256].lstrip().lower()
    if head.startswith(b"<svg") or (head.startswith(b"<?xml") and b"<svg" in data[:1024].lower()):
        return ".svg"
    return None


def _image_size(data: bytes, ext: str | None) -> tuple[int, int] | None:
    try:
        if ext == ".png" and len(data) >= 24:
            return int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")
        if ext == ".gif" and len(data) >= 10:
            return int.from_bytes(data[6:8], "little"), int.from_bytes(data[8:10], "little")
        if ext == ".bmp" and len(data) >= 26 and data[14] == 40:
            return int.from_bytes(data[18:22], "little", signed=True), abs(
                int.from_bytes(data[22:26], "little", signed=True)
            )
        if ext == ".ico" and len(data) >= 8:
            w, h = data[6], data[7]
            return (w or 256), (h or 256)
        if ext == ".webp" and data[:4] == b"RIFF" and len(data) >= 30:
            if data[12:16] == b"VP8X" and len(data) >= 30:
                w = 1 + int.from_bytes(data[24:27], "little")
                h = 1 + int.from_bytes(data[27:30], "little")
                return w, h
            if data[12:16] == b"VP8 " and len(data) >= 30:
                return (
                    int.from_bytes(data[26:28], "little") & 0x3FFF,
                    int.from_bytes(data[28:30], "little") & 0x3FFF,
                )
            if data[12:16] == b"VP8L" and len(data) >= 25:
                bits = int.from_bytes(data[21:25], "little")
                return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    except Exception:
        return None
    return None


def _best_srcset(srcset: str) -> str:
    best = ""
    best_score = -1
    for part in srcset.split(","):
        bits = part.strip().split()
        if not bits:
            continue
        url = bits[0]
        score = 1
        if len(bits) >= 2:
            desc = bits[-1].lower()
            try:
                if desc.endswith("w"):
                    score = int(float(desc[:-1]))
                elif desc.endswith("x"):
                    score = int(float(desc[:-1]) * 10_000)
            except ValueError:
                score = 1
        if score >= best_score:
            best_score, best = score, url
    return best


def _abs_url(page_url: str, raw: str) -> str | None:
    raw = (raw or "").strip().strip("\"'").split()[0] if raw else ""
    if not raw:
        return None
    lower = raw.lower()
    if lower.startswith("data:") or lower.startswith("javascript:") or lower.startswith("about:"):
        return None
    if raw.startswith("//"):
        scheme = urlparse(page_url).scheme or "https"
        raw = f"{scheme}:{raw}"
    resolved = urljoin(page_url, raw)
    if not resolved.lower().startswith(("http://", "https://")):
        return None
    return resolved


def _add_url(found: list[str], seen: set[str], page_url: str, raw: str | None) -> None:
    if not raw:
        return
    abs_url = _abs_url(page_url, raw)
    if not abs_url or abs_url in seen:
        return
    seen.add(abs_url)
    found.append(abs_url)


def _elem_attr(el, name: str) -> str:
    try:
        if hasattr(el, "attrib") and el.attrib is not None:
            val = el.attrib.get(name)
            if val:
                return str(val)
        getter = getattr(el, "get", None) or getattr(el, "attrib_get", None)
        if callable(getter):
            val = getter(name)
            if val:
                return str(val)
        attrs = getattr(el, "attrs", None)
        if isinstance(attrs, dict) and attrs.get(name):
            return str(attrs.get(name))
    except Exception:
        return ""
    return ""


def _elem_html(el) -> str:
    for attr in ("html", "body", "inner_html", "outer_html"):
        val = getattr(el, attr, None)
        if callable(val):
            try:
                val = val()
            except Exception:
                val = None
        if val:
            if isinstance(val, bytes):
                return val.decode("utf-8", "replace")
            return str(val)
    return str(el or "")


def _extract_from_html(html: str, page_url: str, found: list[str], seen: set[str]) -> None:
    from html.parser import HTMLParser

    class ImageParser(HTMLParser):
        def handle_starttag(self, tag, attrs):
            if len(found) >= MAX_IMAGES:
                return
            ad = {k.lower(): (v or "") for k, v in attrs}
            tag = tag.lower()
            if tag == "img":
                if ad.get("srcset"):
                    _add_url(found, seen, page_url, _best_srcset(ad["srcset"]))
                for key in _LAZY_ATTRS:
                    _add_url(found, seen, page_url, ad.get(key))
            elif tag == "source":
                if ad.get("srcset"):
                    _add_url(found, seen, page_url, _best_srcset(ad["srcset"]))
                _add_url(found, seen, page_url, ad.get("src"))
            elif tag == "meta":
                key = (ad.get("property") or ad.get("name") or "").lower()
                if key in {"og:image", "og:image:url", "twitter:image", "twitter:image:src"}:
                    _add_url(found, seen, page_url, ad.get("content"))

    try:
        ImageParser().feed(html or "")
    except Exception:
        pass


def _page_html(page) -> str:
    for attr in ("html", "body"):
        val = getattr(page, attr, None)
        if val is None:
            continue
        if isinstance(val, bytes):
            return val.decode("utf-8", "replace")
        if isinstance(val, str) and ("<" in val or attr == "html"):
            return val
    return str(page or "")


def _collect_image_urls(page, page_url: str, selector: str, selector_type: str) -> list[str]:
    found: list[str] = []
    seen: set[str] = set()
    html_chunks: list[str] = []
    if selector:
        try:
            items = page.xpath(selector) if selector_type == "xpath" else page.css(selector)
        except Exception as exc:
            _log(f"selector for images failed: {exc}")
            items = []
        if items is None:
            items = []
        if not isinstance(items, list):
            items = [items]
        for item in items:
            if item is None:
                continue
            html_chunks.append(_elem_html(item))
            try:
                if hasattr(item, "css"):
                    for img in item.css("img") or []:
                        if _elem_attr(img, "srcset"):
                            _add_url(found, seen, page_url, _best_srcset(_elem_attr(img, "srcset")))
                        for key in _LAZY_ATTRS:
                            _add_url(found, seen, page_url, _elem_attr(img, key))
            except Exception:
                pass
    else:
        html_chunks.append(_page_html(page))
    for chunk in html_chunks:
        _extract_from_html(chunk, page_url, found, seen)
        if len(found) >= MAX_IMAGES:
            break
    return found[:MAX_IMAGES]


def _ext_from_type(content_type: str, magic_ext: str | None, url: str) -> str:
    if magic_ext:
        return magic_ext
    ct = (content_type or "").split(";")[0].strip().lower()
    mapping = {
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/png": ".png",
        "image/gif": ".gif",
        "image/webp": ".webp",
        "image/bmp": ".bmp",
        "image/x-icon": ".ico",
        "image/vnd.microsoft.icon": ".ico",
        "image/svg+xml": ".svg",
        "image/avif": ".avif",
        "image/tiff": ".tiff",
    }
    if ct in mapping:
        return mapping[ct]
    path_ext = os.path.splitext(urlparse(url).path)[1].lower()
    if path_ext in {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".ico", ".svg", ".avif", ".tif", ".tiff"}:
        return ".jpeg" if path_ext == ".jpeg" else path_ext
    return ".bin"


def _safe_filename(url: str, ext: str, used: set[str]) -> str:
    stem = os.path.basename(urlparse(url).path) or "image"
    stem, url_ext = os.path.splitext(stem)
    stem = re.sub(r"[^A-Za-z0-9._-]+", "_", stem).strip("._") or "image"
    stem = stem[:80]
    if not ext:
        ext = url_ext.lower() if url_ext else ".bin"
    if ext == ".jpeg":
        ext = ".jpg"
    name = f"{stem}{ext}"
    i = 2
    while name.lower() in used:
        name = f"{stem}_{i}{ext}"
        i += 1
    used.add(name.lower())
    return name


def _response_headers(page) -> dict:
    raw = getattr(page, "headers", None) or {}
    try:
        return {str(k).lower(): str(v) for k, v in dict(raw).items()}
    except Exception:
        return {}


def _response_body(page) -> bytes:
    body = getattr(page, "body", None)
    if isinstance(body, bytes):
        return body
    if isinstance(body, str):
        return body.encode("utf-8", "replace")
    content = getattr(page, "content", None)
    if isinstance(content, bytes):
        return content
    return b""


def _download_one(session, url: str, page_url: str, verify, bundle: str, insecure: bool):
    kwargs = {"headers": {"Referer": page_url}, "timeout": 30}
    if verify is False:
        kwargs["verify"] = False
    elif isinstance(verify, str) and verify:
        kwargs["verify"] = verify
    try:
        page = session.get(url, **kwargs)
    except Exception as exc:
        if not insecure and isinstance(verify, str) and _is_issuer_error(exc):
            extra = _complete_bundle_for_url(url, bundle)
            if extra:
                for key in ("SSL_CERT_FILE", "CURL_CA_BUNDLE", "REQUESTS_CA_BUNDLE"):
                    os.environ[key] = extra
                kwargs["verify"] = extra
                page = session.get(url, **kwargs)
            else:
                raise
        else:
            raise
    return page


def _out_dir(page_url: str) -> Path:
    host = re.sub(r"[^A-Za-z0-9.-]+", "_", (urlparse(page_url).hostname or "page"))[:80].strip("._") or "page"
    stamp = time.strftime("%Y%m%d-%H%M%S")
    dest = IMAGE_ROOT / f"{host}-{stamp}"
    dest.mkdir(parents=True, exist_ok=True)
    return dest


def _download_images(page, page_url: str, selector: str, selector_type: str, verify, bundle: str, insecure: bool) -> dict:
    from scrapling.fetchers import FetcherSession

    urls = _collect_image_urls(page, page_url, selector, selector_type)
    dest = _out_dir(page_url)
    files: list[dict] = []
    errors: list[dict] = []
    used: set[str] = set()
    session_kwargs = {"timeout": 30, "retries": 2, "retry_delay": 1}
    if DNS_PROXY_URL:
        session_kwargs["proxy"] = DNS_PROXY_URL
    if verify is False:
        session_kwargs["verify"] = False
    elif isinstance(verify, str) and verify:
        session_kwargs["verify"] = verify
    with FetcherSession(**session_kwargs) as session:
        for img_url in urls:
            try:
                resp = _download_one(session, img_url, page_url, verify, bundle, insecure)
                data = _response_body(resp)
                headers = _response_headers(resp)
                content_type = headers.get("content-type", "")
                magic_ext = _is_image_magic(data)
                is_image = bool(magic_ext) or content_type.lower().startswith("image/")
                if not is_image:
                    errors.append({"url": img_url, "error": f"非圖像（Content-Type={content_type or 'unknown'}）"})
                    continue
                if len(data) < MIN_IMAGE_BYTES:
                    errors.append({"url": img_url, "error": f"太小（{len(data)} bytes），已略過追蹤點／圖示"})
                    continue
                ext = _ext_from_type(content_type, magic_ext, img_url)
                size = _image_size(data, ext)
                if size == (1, 1):
                    errors.append({"url": img_url, "error": "1×1 追蹤點，已略過"})
                    continue
                name = _safe_filename(img_url, ext, used)
                (dest / name).write_bytes(data)
                files.append({"name": name, "url": img_url, "bytes": len(data)})
                _log(f"saved {name} ({len(data)} bytes) from {img_url}")
            except Exception as exc:
                errors.append({"url": img_url, "error": str(exc)})
                _log(f"image fail {img_url}: {exc}")
    return {
        "found": len(urls),
        "saved": len(files),
        "dir": str(dest),
        "files": files,
        "errors": errors,
    }



def _missing_selector_message(selector: str, selector_type: str) -> str:
    raw = (selector or "").strip()
    name = ""
    if selector_type == "xpath":
        m = re.search(r"(?:^|/)([A-Za-z][\w-]*)\s*(?:\[[^\]]*\])?\s*$", raw)
        if m and raw in ("//" + m.group(1), "/" + m.group(1), m.group(1)):
            name = m.group(1)
    else:
        m = re.fullmatch(r"[A-Za-z][\w-]*", raw)
        if m:
            name = m.group(0)
    if name:
        return "本身沒有 " + name
    return "本身沒有符合「" + raw + "」的內容"


def _page_markdown(page) -> str:
    vendor = SCRIPT_DIR / "scrapling-vendor"
    if vendor.is_dir():
        vendor_s = str(vendor)
        if vendor_s not in sys.path:
            sys.path.insert(0, vendor_s)
    md = getattr(page, "markdown", None)
    if callable(md):
        out = md()
        if not isinstance(out, str):
            out = str(out)
        return out
    to_md = getattr(page, "to_markdown", None)
    if callable(to_md):
        out = to_md()
        return out if isinstance(out, str) else str(out)
    if hasattr(page, "get_all_text"):
        return page.get_all_text()
    return str(page)


def _call_fetcher(cls_name: str, Fetcher, StealthyFetcher, url: str, method: str, verify, disable_resources: bool = True, proxy: str = ""):
    if cls_name == "stealthy":
        # disable_resources drops image requests; leave it off when we will harvest img URLs from the DOM.
        kwargs = {"headless": True, "disable_resources": disable_resources}
        if proxy:
            kwargs["proxy"] = proxy
        if hasattr(StealthyFetcher, "fetch"):
            return StealthyFetcher.fetch(url, **kwargs)
        if hasattr(StealthyFetcher, "get"):
            return StealthyFetcher.get(url)
        raise AttributeError("StealthyFetcher 沒有 fetch/get，請檢查本機 Scrapling 版本")
    kwargs = {}
    if proxy:
        kwargs["proxy"] = proxy
    if verify is False:
        kwargs["verify"] = False
    elif isinstance(verify, str) and verify:
        kwargs["verify"] = verify
    if method == "post":
        if not hasattr(Fetcher, "post"):
            raise AttributeError("Fetcher 沒有 post")
        return Fetcher.post(url, **kwargs)
    if hasattr(Fetcher, "get"):
        return Fetcher.get(url, **kwargs)
    if hasattr(Fetcher, "fetch"):
        return Fetcher.fetch(url, **kwargs)
    raise AttributeError("Fetcher 沒有 get/fetch")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", required=True)
    parser.add_argument("--fetcher", choices=("fetcher", "stealthy"), default="fetcher")
    parser.add_argument("--method", choices=("get", "post"), default="get")
    parser.add_argument("--selector", default="")
    parser.add_argument("--selector-type", choices=("css", "xpath"), default="css")
    parser.add_argument("--format", choices=("text", "html", "markdown"), default="text")
    parser.add_argument(
        "--insecure",
        action="store_true",
        help="Disable TLS verification (opt-in only; default still verifies).",
    )
    parser.add_argument(
        "--download-images",
        action="store_true",
        help="Download images found in the page (or the selected subtree) to the Comfy input folder.",
    )
    args = parser.parse_args()

    global DNS_PROXY_URL
    proxy_server = None
    try:
        from dns8888_proxy import Dns8888Proxy
        proxy_server = Dns8888Proxy(DNS8888_LOG)
        DNS_PROXY_URL = proxy_server.start()
        _log("dns8888 proxy=" + DNS_PROXY_URL + " resolver=8.8.8.8")
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"無法啟動 8.8.8.8 臨時代理：{exc}"}, ensure_ascii=False))
        return 1

    try:
        return _run_scrapling(args, proxy_server)
    finally:
        if proxy_server is not None:
            try:
                proxy_server.stop()
            except Exception as exc:
                _log("dns8888 proxy stop failed: " + str(exc))
        DNS_PROXY_URL = ""
        _log("dns8888 restored pid=" + str(os.getpid()))


def _run_scrapling(args, proxy_server) -> int:
    bundle = _install_ca_env()
    verify: bool | str
    if args.insecure:
        verify = False
    elif bundle:
        verify = bundle
    else:
        verify = True
    cert_count = 0
    if bundle and Path(bundle).exists():
        cert_count = Path(bundle).read_bytes().count(b"BEGIN CERTIFICATE")
    _log(
        f"start url={args.url} fetcher={args.fetcher} insecure={args.insecure} "
        f"download_images={args.download_images} bundle={bundle or '-'} certs={cert_count}"
    )

    try:
        from scrapling.fetchers import Fetcher, StealthyFetcher
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"無法匯入 Scrapling：{exc}"}, ensure_ascii=False))
        return 1

    try:
        page = _call_fetcher(
            args.fetcher, Fetcher, StealthyFetcher, args.url, args.method, verify,
            disable_resources=not args.download_images,
            proxy=DNS_PROXY_URL,
        )
    except Exception as exc:
        retried = False
        if (
            args.fetcher == "fetcher"
            and not args.insecure
            and isinstance(verify, str)
            and _is_issuer_error(exc)
        ):
            extra = _complete_bundle_for_url(args.url, bundle)
            if extra:
                for key in ("SSL_CERT_FILE", "CURL_CA_BUNDLE", "REQUESTS_CA_BUNDLE"):
                    os.environ[key] = extra
                try:
                    page = _call_fetcher(
                        args.fetcher, Fetcher, StealthyFetcher, args.url, args.method, extra,
                        proxy=DNS_PROXY_URL,
                    )
                    retried = True
                    _log(f"retry after AIA bundle succeeded for {args.url}")
                except Exception as exc2:
                    print(json.dumps({"ok": False, "error": f"擷取失敗：{exc2}"}, ensure_ascii=False))
                    _log(f"retry failed: {exc2}")
                    return 1
        if not retried:
            print(json.dumps({"ok": False, "error": f"擷取失敗：{exc}"}, ensure_ascii=False))
            _log(f"fail: {exc}")
            return 1

    selected = None
    selector_missing = False
    try:
        if args.selector:
            if args.selector_type == "xpath":
                found = page.xpath(args.selector)
            else:
                found = page.css(args.selector)
            items = found if isinstance(found, list) else [found]
            matched = [item for item in items if item is not None]
            texts = []
            for item in matched:
                if hasattr(item, "get_all_text"):
                    texts.append(item.get_all_text())
                elif hasattr(item, "text"):
                    texts.append(str(item.text))
                else:
                    texts.append(str(item))
            if not matched:
                selector_missing = True
                selected = _missing_selector_message(args.selector, args.selector_type)
            else:
                selected = "\n".join(t.strip() for t in texts if t and str(t).strip())
        if args.format == "html":
            body = getattr(page, "body", None) or getattr(page, "html", None) or str(page)
            output = selected if selected is not None else str(body)
        elif args.format == "markdown":
            if selected is not None:
                output = selected
            else:
                output = _page_markdown(page)
        else:
            output = selected if selected is not None else (
                page.get_all_text() if hasattr(page, "get_all_text") else str(page)
            )
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"解析失敗：{exc}"}, ensure_ascii=False))
        return 1

    result = {"ok": True, "url": args.url, "text": output}
    if args.download_images:
        try:
            result.update(_download_images(
                page, args.url, args.selector, args.selector_type, verify, bundle, args.insecure,
            ))
            _log(f"images found={result.get('found')} saved={result.get('saved')} dir={result.get('dir')}")
        except Exception as exc:
            result["found"] = 0
            result["saved"] = 0
            result["dir"] = ""
            result["files"] = []
            result["errors"] = [{"url": args.url, "error": f"圖像下載失敗：{exc}"}]
            _log(f"download images failed: {exc}")
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
