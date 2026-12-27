#!/usr/bin/env python3
"""Signed-out PWA portability checks for an operator-approved public entry URL.

python3 audit.py URL [--json] [--strict]
Exit 0 no FAIL, 1 failed check, 2 usage, 3 incomplete static checks in strict mode.
Python 3.9+. Same-origin GET only, HTTPS or local HTTP. Never expose as a
server for untrusted URLs. Only public paths: filters are not an auth boundary.
No cookies, script execution or external resources. A PASS is per check only.
"""
import argparse
import http.client
import json
import re
import signal
import struct
import sys
import time
import zlib
from html.parser import HTMLParser
from urllib.parse import parse_qsl, unquote, urljoin, urlsplit

PASS, WARN, FAIL, SKIP = "PASS", "WARN", "FAIL", "NOT_RUN"
HTML = ("text/html", "application/xhtml+xml")
ENTRY_HEADERS = {
    "csp": "Content-Security-Policy", "csp_report_only": "Content-Security-Policy-Report-Only",
    "hsts": "Strict-Transport-Security", "nosniff": "X-Content-Type-Options",
}
SENSITIVE = re.compile(
    r"/(api|admin|auth|oauth2?|login|logout|sign[-_]?out|checkout|payment|pay|"
    r"reset|verify|activate|callback|invite|delete|unsubscribe|transfer|token)(?:[/;.]|$)", re.I
)


class Blocked(Exception):
    """A request intentionally not performed."""


class Broken(Exception):
    """A server response that violates a required check."""


class Deadline(Exception):
    """Stop the entire audit, including any remaining checks."""


def resolve(base, ref):
    if not isinstance(ref, str) or not ref.strip() or "\\" in ref:
        raise Broken("missing or invalid URL")
    try:
        url = urlsplit(urljoin(base, ref.strip()))
        if url.scheme not in ("http", "https") or not url.hostname or url.port == 0:
            raise Broken("unsupported URL")
        if url.username is not None or url.password is not None:
            raise Broken("credentials forbidden")
        return url
    except ValueError:
        raise Broken("invalid URL") from None


def origin(url):
    return url.scheme, url.hostname, url.port or (443 if url.scheme == "https" else 80)


class Client:
    def __init__(self, root):
        self.origin = origin(root)
        self.deadline = time.monotonic() + 45
        self.remaining = 24

    def get(self, url, limit=2_000_000, *, entry_headers=None):
        for _ in range(5):
            if origin(url) != self.origin:
                raise Blocked("cross-origin request skipped")
            if SENSITIVE.search(unquote(url.path)) or any(
                k.lower() not in {"lang", "locale", "v", "version", "source", "utm_source", "utm_medium"}
                for k, _ in parse_qsl(url.query, keep_blank_values=True)
            ):
                raise Blocked("review path or parameters before navigating")
            seconds = self.deadline - time.monotonic()
            if seconds <= 0 or self.remaining <= 0:
                raise Blocked("request budget exhausted")
            self.remaining -= 1
            conn = (http.client.HTTPSConnection if url.scheme == "https" else http.client.HTTPConnection)
            client = conn(url.hostname, url.port, timeout=min(8, seconds))
            try:
                target = url.path or "/"
                if url.query:
                    target += "?" + url.query
                client.request("GET", target, headers={"User-Agent": "PWA-Quality/1", "Connection": "close"})
                with client.getresponse() as response:
                    if response.status in (301, 302, 303, 307, 308):
                        url = resolve(url.geturl(), response.getheader("Location"))
                        continue
                    if entry_headers is not None:
                        for key, name in ENTRY_HEADERS.items():
                            value = response.getheader(name, "").strip()
                            present = value.lower() == "nosniff" if key == "nosniff" else bool(value)
                            entry_headers[key] = "PRESENT" if present else "ABSENT"
                    if response.status != 200:
                        raise Broken("HTTP %d" % response.status)
                    if response.getheader("Content-Encoding", "identity").lower() != "identity":
                        raise Blocked("unexpected content encoding")
                    data = response.read(limit + 1)
                    if len(data) > limit:
                        raise Blocked("resource larger than audit limit")
                    return url, response.headers.get_content_type(), data
            except (OSError, ValueError, http.client.HTTPException) as exc:
                raise Broken(type(exc).__name__) from None
            finally:
                client.close()
        raise Broken("redirect limit")


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.base = None
        self.manifests = []
        self.apple = []
        self.inert = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("template", "noscript"):
            self.inert += 1
        if self.inert:
            return
        a = dict(attrs)
        if tag == "base" and self.base is None and "href" in a:
            self.base = a["href"]
        if tag == "link":
            rel = (a.get("rel") or "").lower().split()
            if "manifest" in rel:
                self.manifests.append(a.get("href"))
            if "apple-touch-icon" in rel or "apple-touch-icon-precomposed" in rel:
                self.apple.append(a.get("href"))

    def handle_endtag(self, tag):
        if tag in ("template", "noscript") and self.inert:
            self.inert -= 1


def png(data):
    if (len(data) < 33 or data[:16] != b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR"
            or zlib.crc32(data[12:29]) != int.from_bytes(data[29:33], "big")):
        return None
    return struct.unpack(">II", data[16:24])


def string(value):
    return value.strip() if isinstance(value, str) else ""


class Audit:
    def __init__(self):
        self.checks = []
        self.origin = None
        self.entry_headers = dict.fromkeys(ENTRY_HEADERS, SKIP)

    def add(self, name, status, detail):
        self.checks.append(dict(name=name, status=status, detail=detail))

    def check(self, name, ok, detail, otherwise=FAIL):
        self.add(name, PASS if ok else otherwise, detail)

    def icon(self, base, ref, name, expected):
        try:
            _, mime, data = self.client.get(resolve(base, ref))
            dims = png(data)
            if dims is None:
                self.add(name, WARN if mime.startswith("image/") and mime != "image/png" else FAIL,
                         "no valid PNG header; review alternate formats in browser")
                return None
            size = "%dx%d" % dims
            self.check(name, size in expected and mime == "image/png",
                       "IHDR " + size + ", expected declared PNG dimensions",
                       WARN if name == "apple" or size in expected else FAIL)
            return dims[0] if dims[0] == dims[1] and size in expected else None
        except (Blocked, Broken) as exc:
            self.add(name, SKIP if isinstance(exc, Blocked) else FAIL, str(exc))
            return None

    def manifest(self, url, entry):
        if origin(url) != self.client.origin:
            raise Blocked("external manifest requires separate review")
        manifest, mime, body = self.client.get(url, 256_000)
        self.check("manifest_mime", mime == "application/manifest+json",
                   "prefer application/manifest+json", WARN)
        try:
            m = json.loads(body.decode("utf-8-sig"), parse_constant=lambda x: int(x))
        except (ValueError, RecursionError):
            raise Broken("invalid manifest JSON") from None
        if not isinstance(m, dict):
            raise Broken("manifest must be an object")
        self.add("manifest_json", PASS, "JSON object")
        self.check("name", bool(string(m.get("name")) or string(m.get("short_name"))),
                   "name or short_name")
        self.check("display", m.get("display") in ("standalone", "minimal-ui", "fullscreen"),
                   "app display mode", WARN)
        if m.get("prefer_related_applications") is True:
            self.add("prefer_related_applications", WARN, "native app may take precedence")
        if string(m.get("id")):
            # Relative manifest IDs resolve against the origin, not the manifest path.
            ident = resolve(self.origin + "/", m["id"])
            self.check("id", origin(ident) == self.client.origin, "explicit same-origin identity")
            if ident.query or ident.fragment:
                self.add("id_stability", WARN, "review parameter stability; fragment is ignored")
        else:
            self.add("id", WARN, "implicit identity can change with launch URL")
        start = resolve(manifest.geturl(), m.get("start_url"))
        self.check("start_url", origin(start) == self.client.origin, "same-origin launch")
        scope = resolve(manifest.geturl(), m["scope"]) if string(m.get("scope")) else resolve(start.geturl(), "./")
        self.check("scope", bool(string(m.get("scope"))), "explicit scope", WARN)
        if scope.path and not scope.path.endswith("/"):
            self.add("scope_prefix", WARN, "prefix may include similarly named paths")
        def covered(target):
            return origin(target) == origin(scope) == self.client.origin and (target.path or "/").startswith(scope.path or "/")
        self.check("launch_scope", covered(start), "start inside scope")
        self.check("entry_scope", covered(entry), "entry inside scope", WARN)
        if covered(start):
            try:
                final, mime, html = self.client.get(start)
                self.check("launch", mime in HTML and bool(html.strip()) and covered(final),
                           "nonempty in-scope HTML after redirects")
            except (Blocked, Broken) as exc:
                self.add("launch", SKIP if isinstance(exc, Blocked) else FAIL, str(exc))
        else:
            self.add("launch", SKIP, "out of scope")
        icons = m.get("icons")
        if not isinstance(icons, list) or not icons:
            self.add("icons", FAIL, "missing icons array")
            return
        found = set()
        maskable = False
        for i, icon in enumerate(icons[:12]):
            if not isinstance(icon, dict):
                self.add("icon_%d" % i, FAIL, "invalid icon")
                continue
            purposes = string(icon.get("purpose", "any")).lower().split()
            sizes = string(icon.get("sizes")).lower().split()
            side = self.icon(manifest.geturl(), icon.get("src"), "icon_%d" % i, sizes)
            if side and "any" in purposes:
                found.add(side)
            if side and "maskable" in purposes and side >= 512:
                maskable = True
        if len(icons) > 12:
            self.add("extra_icons", SKIP, "only first 12 inspected")
        self.check("any_png", {192, 512} <= found, "portable 192 and 512 any-purpose PNGs", WARN)
        self.check("maskable", maskable, "512 or larger maskable PNG; inspect safe zone manually", WARN)

    def run(self, raw):
        try:
            root = resolve("", raw)
            if root.scheme != "https" and root.hostname not in ("localhost", "127.0.0.1", "::1"):
                raise Broken("HTTPS or loopback required")
            self.origin = root.scheme + "://" + root.netloc
            self.client = Client(root)
            entry, mime, data = self.client.get(root, entry_headers=self.entry_headers)
            if mime not in HTML or not data.strip():
                raise Broken("expected nonempty HTML")
            self.add("entry", PASS, "HTTP 200 HTML on HTTPS or loopback")
            links = Links()
            links.feed(data.decode("utf-8-sig", errors="replace"))
            links.close()
            base = resolve(entry.geturl(), links.base).geturl() if links.base else entry.geturl()
            if links.apple:
                self.icon(base, links.apple[0], "apple", ["180x180"])
            else:
                self.add("apple", WARN, "no explicit Apple touch icon")
            if not links.manifests:
                self.add("manifest_link", FAIL, "no manifest in static HTML")
                self.add("manifest_checks", SKIP, "no declared URL")
            else:
                self.check("manifest_link", len(links.manifests) == 1, "one manifest; first used", WARN)
                self.manifest(resolve(base, links.manifests[0]), entry)
        except (Broken, Blocked) as exc:
            self.add("resource", SKIP if isinstance(exc, Blocked) else FAIL, str(exc))
        except (ValueError, RecursionError, AssertionError):
            self.add("parse", FAIL, "malformed input")
        return self.report()

    def report(self):
        skipped = [c["name"] for c in self.checks if c["status"] == SKIP]
        checks = self.checks + [dict(name="runtime", status=SKIP, detail=(
            "verify decoded icons, install, worker, offline, identity and updates on target devices"))]
        counts = {s: sum(c["status"] == s for c in checks) for s in (PASS, WARN, FAIL, SKIP)}
        return dict(origin=self.origin, checks=checks, summary=counts,
                    incomplete=bool(skipped), skipped=skipped, observations=dict(entry_headers=self.entry_headers),
                    scope="PASS applies to one static check only. Entry headers record presence only. "
                          "Security and runtime require separate review.")


def timed_run(audit, url):
    if not hasattr(signal, "SIGALRM"):
        return audit.run(url)

    def stop(*_):
        raise Deadline

    previous = signal.signal(signal.SIGALRM, stop)
    try:
        try:
            signal.alarm(50)
            return audit.run(url)
        finally:
            signal.alarm(0)
    finally:
        signal.signal(signal.SIGALRM, previous)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("url")
    parser.add_argument("--json", action="store_true")
    parser.add_argument("--strict", action="store_true",
                        help="exit 3 for skipped static checks when none failed (runtime is always manual)")
    args = parser.parse_args()
    audit = Audit()
    try:
        result = timed_run(audit, args.url)
    except Deadline:
        audit.add("timeout", SKIP, "time limit reached")
        result = audit.report()
    if args.json:
        print(json.dumps(result))
    else:
        print(result["scope"])
        print("Entry headers:", result["observations"]["entry_headers"])
        for row in result["checks"]:
            print("{status:8} {name}: {detail}".format(**row))
        print(result["summary"])
        if result["incomplete"]:
            print("Incomplete static checks:", ", ".join(result["skipped"]))
    if result["summary"][FAIL]:
        return 1
    return 3 if args.strict and result["incomplete"] else 0


if __name__ == "__main__":
    sys.exit(main())
