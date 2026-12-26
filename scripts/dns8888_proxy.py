"""Local HTTP CONNECT proxy. Resolves hostnames by querying 8.8.8.8 directly.
Does not change system DNS, adapter DNS, NRPT, or hosts.
"""
from __future__ import annotations

import os
import random
import socket
import struct
import sys
import threading
import time
from pathlib import Path

LISTEN_HOST = "127.0.0.1"
LISTEN_PORT = int(os.environ.get("DNS8888_PROXY_PORT", "0"))
DNS_SERVER = "8.8.8.8"
DNS_PORT = 53
LOG_PATH = Path(os.environ.get(
    "DNS8888_PROXY_LOG",
    r"C:\Users\user\mini-studio\scripts\.scrapling-dns8888.log",
))
LOG_LOCK = threading.Lock()


def log(msg: str) -> None:
    line = time.strftime("%Y-%m-%d %H:%M:%S") + " " + msg
    with LOG_LOCK:
        LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        with LOG_PATH.open("a", encoding="utf-8") as fh:
            fh.write(line + "\n")
    print(line, flush=True)


def _encode_name(name: str) -> bytes:
    out = b""
    for part in name.strip(".").split("."):
        raw = part.encode("idna")
        out += bytes([len(raw)]) + raw
    return out + b"\x00"


def _read_name(data: bytes, offset: int) -> tuple[str, int]:
    labels = []
    jumped = False
    end = offset
    hops = 0
    while True:
        if offset >= len(data):
            raise ValueError("name overflow")
        length = data[offset]
        if length == 0:
            offset += 1
            if not jumped:
                end = offset
            break
        if length & 0xC0 == 0xC0:
            if offset + 1 >= len(data):
                raise ValueError("pointer overflow")
            pointer = ((length & 0x3F) << 8) | data[offset + 1]
            if not jumped:
                end = offset + 2
            offset = pointer
            jumped = True
            hops += 1
            if hops > 20:
                raise ValueError("pointer loop")
            continue
        offset += 1
        labels.append(data[offset:offset + length].decode("ascii", "replace"))
        offset += length
    return ".".join(labels), end


def dns_query(name: str, qtype: int = 1) -> list[str]:
    tid = random.randint(0, 65535)
    packet = struct.pack(">HHHHHH", tid, 0x0100, 1, 0, 0, 0) + _encode_name(name) + struct.pack(">HH", qtype, 1)
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(5)
    try:
        sock.sendto(packet, (DNS_SERVER, DNS_PORT))
        data, addr = sock.recvfrom(4096)
    finally:
        sock.close()
    if addr[0] != DNS_SERVER:
        raise RuntimeError("DNS reply came from " + addr[0] + ", not " + DNS_SERVER)
    if len(data) < 12:
        raise RuntimeError("short DNS reply")
    rid, flags, qd, an, ns, ar = struct.unpack(">HHHHHH", data[:12])
    if rid != tid:
        raise RuntimeError("DNS transaction id mismatch")
    rcode = flags & 0xF
    offset = 12
    for _ in range(qd):
        _, offset = _read_name(data, offset)
        offset += 4
    answers: list[str] = []
    cnames: list[str] = []
    for _ in range(an):
        _, offset = _read_name(data, offset)
        rtype, rclass, ttl, rdlen = struct.unpack(">HHIH", data[offset:offset + 10])
        offset += 10
        rdata = data[offset:offset + rdlen]
        if rtype == 1 and rdlen == 4:
            answers.append(socket.inet_ntoa(rdata))
        elif rtype == 5:
            cname, _ = _read_name(data, offset)
            cnames.append(cname)
        offset += rdlen
    log(
        "DNS query name=" + name + " qtype=" + str(qtype) + " server=" + DNS_SERVER
        + " reply_from=" + addr[0] + ":" + str(addr[1])
        + " rcode=" + str(rcode) + " A=" + (",".join(answers) or "-")
        + " CNAME=" + (",".join(cnames) or "-")
    )
    if answers:
        return answers
    if cnames and qtype == 1:
        return dns_query(cnames[0], 1)
    if rcode != 0:
        raise RuntimeError("DNS rcode=" + str(rcode) + " for " + name)
    return []


def resolve_ipv4(host: str) -> str:
    try:
        socket.inet_aton(host)
        log("DNS skip literal ip=" + host)
        return host
    except OSError:
        pass
    ips = dns_query(host, 1)
    if not ips:
        raise RuntimeError("no A record from " + DNS_SERVER + " for " + host)
    return ips[0]


def _recv_headers(conn: socket.socket) -> bytes:
    data = b""
    while b"\r\n\r\n" not in data:
        chunk = conn.recv(4096)
        if not chunk:
            break
        data += chunk
        if len(data) > 65536:
            break
    return data


def _pipe(src: socket.socket, dst: socket.socket) -> None:
    try:
        while True:
            buf = src.recv(65536)
            if not buf:
                break
            dst.sendall(buf)
    except Exception:
        pass
    finally:
        try:
            dst.shutdown(socket.SHUT_WR)
        except Exception:
            pass


def handle(conn: socket.socket, peer) -> None:
    upstream = None
    try:
        conn.settimeout(30)
        head = _recv_headers(conn)
        if not head:
            return
        first = head.split(b"\r\n", 1)[0].decode("latin1", "replace")
        parts = first.split()
        if len(parts) < 2:
            conn.sendall(b"HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n")
            return
        method, target = parts[0].upper(), parts[1]
        if method == "CONNECT":
            host, _, port_s = target.rpartition(":")
            host = host.strip("[]")
            port = int(port_s or "443")
            ip = resolve_ipv4(host)
            log("CONNECT client=" + peer[0] + ":" + str(peer[1]) + " host=" + host + " port=" + str(port) + " resolved=" + ip + " via=" + DNS_SERVER)
            upstream = socket.create_connection((ip, port), timeout=20)
            conn.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
            conn.settimeout(None)
            upstream.settimeout(None)
            t = threading.Thread(target=_pipe, args=(conn, upstream), daemon=True)
            t.start()
            _pipe(upstream, conn)
            t.join(timeout=5)
            log("CONNECT done host=" + host + " resolved=" + ip)
            return
        if target.startswith("http://"):
            rest = target[len("http://"):]
            hostport, _, path = rest.partition("/")
            path = "/" + path
            if ":" in hostport:
                host, port_s = hostport.rsplit(":", 1)
                port = int(port_s)
            else:
                host, port = hostport, 80
            ip = resolve_ipv4(host)
            log("HTTP client=" + peer[0] + ":" + str(peer[1]) + " method=" + method + " host=" + host + " port=" + str(port) + " resolved=" + ip + " via=" + DNS_SERVER)
            upstream = socket.create_connection((ip, port), timeout=20)
            header_blob, _, body = head.partition(b"\r\n\r\n")
            lines = header_blob.split(b"\r\n")
            version = parts[2] if len(parts) > 2 else "HTTP/1.1"
            new_lines = [f"{method} {path} {version}".encode("latin1")]
            for line in lines[1:]:
                if line.lower().startswith(b"proxy-connection:"):
                    continue
                new_lines.append(line)
            upstream.sendall(b"\r\n".join(new_lines) + b"\r\n\r\n" + body)
            conn.settimeout(None)
            upstream.settimeout(None)
            _pipe(upstream, conn)
            log("HTTP done host=" + host + " resolved=" + ip)
            return
        conn.sendall(b"HTTP/1.1 405 Method Not Allowed\r\nConnection: close\r\n\r\n")
        log("unsupported request " + first)
    except Exception as exc:
        log("proxy error peer=" + str(peer) + ": " + type(exc).__name__ + ": " + str(exc))
        try:
            conn.sendall(b"HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n")
        except Exception:
            pass
    finally:
        try:
            conn.close()
        except Exception:
            pass
        if upstream is not None:
            try:
                upstream.close()
            except Exception:
                pass


class Dns8888Proxy:
    """In-process HTTP CONNECT proxy. Stops when this Scrapling run ends."""

    def __init__(self, log_path: Path | None = None) -> None:
        self.log_path = Path(log_path) if log_path else LOG_PATH
        self._srv: socket.socket | None = None
        self._thread: threading.Thread | None = None
        self.port = 0
        self.url = ""

    def start(self) -> str:
        global LOG_PATH
        LOG_PATH = self.log_path
        srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        srv.bind((LISTEN_HOST, 0))
        srv.listen(50)
        self._srv = srv
        self.port = int(srv.getsockname()[1])
        self.url = "http://" + LISTEN_HOST + ":" + str(self.port)
        self._thread = threading.Thread(target=self._serve, name="dns8888-proxy", daemon=True)
        self._thread.start()
        log(
            "proxy start " + LISTEN_HOST + ":" + str(self.port)
            + " dns_server=" + DNS_SERVER + " pid=" + str(os.getpid())
        )
        return self.url

    def _serve(self) -> None:
        srv = self._srv
        if srv is None:
            return
        while True:
            try:
                conn, peer = srv.accept()
            except OSError:
                break
            threading.Thread(target=handle, args=(conn, peer), daemon=True).start()

    def stop(self) -> None:
        srv = self._srv
        self._srv = None
        if srv is not None:
            try:
                srv.close()
            except Exception:
                pass
        if self._thread is not None:
            self._thread.join(timeout=2)
            self._thread = None
        log(
            "proxy stop " + LISTEN_HOST + ":" + str(self.port)
            + " dns_server=" + DNS_SERVER + " pid=" + str(os.getpid())
        )


def main() -> int:
    proxy = Dns8888Proxy()
    proxy.start()
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        pass
    finally:
        proxy.stop()
    return 0


if __name__ == "__main__":
    sys.exit(main())
