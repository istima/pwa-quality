"""Run with python3 -B -m unittest discover -s tests -p test_audit.py."""
import io
import json
import signal
import struct
import subprocess
import sys
import threading
import unittest
import zlib
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1] / "plugin/skills/pwa-quality/scripts"
sys.path.insert(0, str(SCRIPTS))
from audit import Audit, PASS, WARN, FAIL, SKIP, main


def header(side):
    # Deliberately omit pixels. The scanner may only infer dimensions.
    ihdr = b"IHDR" + struct.pack(">IIBBBBB", side, side, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n\0\0\0\r" + ihdr + struct.pack(">I", zlib.crc32(ihdr))


class Fixture(BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.hits.append((self.path, self.headers))
        status, mime, body = self.server.routes.get(self.path, (404, "text/html", b"missing"))
        self.send_response(status)
        self.send_header("Location" if status == 302 else "Content-Type", mime)
        self.send_header("Set-Cookie", "sid=never-forward")
        for name, value in self.server.extra_headers.get(self.path, {}).items():
            self.send_header(name, value)
        self.end_headers()
        try:
            self.wfile.write(body)
        except (ConnectionResetError, BrokenPipeError):
            pass

    def log_message(self, *_):
        pass


class AuditTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), Fixture)
        cls.url = "http://127.0.0.1:%s" % cls.server.server_port
        cls.thread = threading.Thread(target=cls.server.serve_forever)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.thread.join()
        cls.server.server_close()

    def setUp(self):
        self.server.hits = []
        self.server.extra_headers = {}
        self.server.routes = {
            "/": (302, "/app/", b""),
            "/app/": (200, "text/html; charset=utf-8", b"""
                <!-- <link rel=manifest href=ignored> -->
                <script>let x='<link rel=manifest href=ignored>';</script>
                <template><link rel=manifest href=ignored></template>
                <base href=/public/>
                <link href="manifest.json" REL="test MANIFEST">
                <link href="touch" rel="apple-touch-icon">"""),
            "/app/home?lang=en": (200, "text/html", b"<p>Home"),
            "/public/touch": (200, "image/png", header(180)),
            "/public/small": (200, "image/png", header(192)),
            "/public/large": (200, "image/png", header(512)),
            "/public/mask": (200, "image/png", header(512)),
        }
        self.manifest = {
            "start_url": "../app/home?lang=en", "id": "/app", "scope": "/app/",
            "name": "Home", "display": "standalone", "icons": [
                {"src": "small", "sizes": "192x192"},
                {"src": "large", "sizes": "512x512"},
                {"src": "mask", "sizes": "512x512", "purpose": "maskable"}]}
        self.publish()

    def publish(self):
        self.server.routes["/public/manifest.json"] = (
            200, "application/manifest+json", json.dumps(self.manifest).encode())

    def test_external_text_stays_out_of_agent_reports(self):
        marker = "untrusted-example-442"
        self.manifest.update(name=marker, description=marker, short_name=marker)
        self.publish()
        code, mime, html = self.server.routes["/app/"]
        self.server.routes["/app/"] = (code, mime, html + marker.encode())
        self.server.extra_headers["/app/"] = {"Content-Security-Policy": marker}
        self.scan()
        self.assertNotIn(marker, json.dumps(self.result))

    def scan(self):
        self.result = Audit().run(self.url)
        return {c["name"]: c["status"] for c in self.result["checks"]}

    def cli(self, *flags):
        run = subprocess.run([sys.executable, "-B", str(SCRIPTS / "audit.py"), self.url, "--json", *flags],
                             capture_output=True, timeout=10)
        return run.returncode, json.loads(run.stdout)

    def test_final_entry_only_and_no_header_values(self):
        self.server.extra_headers = {
            "/": {"Content-Security-Policy": "default-src 'none'"},
            "/app/": {"Content-Security-Policy-Report-Only": "script-src 'nonce-private'",
                      "X-Content-Type-Options": "NoSniff", "Strict-Transport-Security": "max-age=0"},
            "/app/home?lang=en": {"Content-Security-Policy": "default-src 'none'"},
        }
        code, report = self.cli("--strict")
        self.assertEqual(code, 0)
        self.assertEqual(report["skipped"], [])
        self.assertFalse(report["incomplete"])
        self.assertEqual(report["observations"]["entry_headers"], {
            "csp": "ABSENT", "csp_report_only": "PRESENT", "hsts": "PRESENT", "nosniff": "PRESENT"})
        for secret in ("nonce-private", "never-forward", "max-age"):
            self.assertNotIn(secret, json.dumps(report))
        self.assertEqual(len(self.server.hits), 8)

    def test_strict_only_for_skipped_static_checks(self):
        self.manifest["start_url"] = "/app/checkout"
        self.publish()
        self.assertEqual(self.cli()[0], 0)
        code, report = self.cli("--strict")
        self.assertEqual(code, 3)
        self.assertEqual(report["skipped"], ["launch"])
        self.assertTrue(report["incomplete"])
        self.assertNotIn("/app/checkout", [p for p, _ in self.server.hits])
        self.server.routes["/public/small"] = (404, "text/plain", b"missing")
        self.assertEqual(self.cli("--strict")[0], 1)

    def test_no_observations_for_skipped_entry(self):
        self.server.routes["/"] = (302, self.url.replace("127.0.0.1", "localhost") + "/other", b"")
        code, report = self.cli("--strict")
        self.assertEqual(code, 3)
        self.assertEqual(report["skipped"], ["resource"])
        self.assertEqual(set(report["observations"]["entry_headers"].values()), {SKIP})
        self.assertEqual(len(self.server.hits), 1)

    @unittest.skipUnless(hasattr(signal, "SIGALRM"), "requires SIGALRM")
    def test_deadline_outside_run_keeps_report(self):
        for at_cancel in (False, True):
            def alarm(seconds):
                if (seconds == 0) == at_cancel:
                    handler.call_args.args[1]()
            with patch("signal.signal") as handler, patch("signal.alarm", alarm), \
                    patch("sys.argv", ["audit.py", self.url, "--json", "--strict"]), \
                    patch("sys.stdout", new_callable=io.StringIO) as stdout:
                self.assertEqual(main(), 3)
                report = json.loads(stdout.getvalue())
            self.assertIn("timeout", report["skipped"])
            self.assertEqual(bool(self.server.hits), at_cancel)
            self.assertEqual(report["summary"][SKIP], 2)

    def test_real_html_relative_paths_headers_and_no_credentials(self):
        statuses = self.scan()
        self.assertEqual({k for k, v in statuses.items() if v != PASS}, {"runtime"})
        self.assertEqual(statuses["runtime"], SKIP)
        self.assertEqual(statuses["launch"], PASS)
        self.assertNotIn("lang", json.dumps(self.result))
        for _, headers in self.server.hits:
            self.assertNotIn("Cookie", headers)
            self.assertNotIn("Authorization", headers)

    def test_maskable_is_not_any(self):
        self.manifest["icons"].pop(1)
        self.publish()
        status = self.scan()
        self.assertEqual(status["any_png"], WARN)
        self.assertEqual(status["maskable"], PASS)

    def test_bad_header_and_wrong_size(self):
        self.server.routes["/public/large"] = (200, "image/png", header(192))
        self.server.routes["/public/mask"] = (200, "image/png", header(512)[:-1] + b"!")
        status = self.scan()
        self.assertEqual(status["icon_1"], FAIL)
        self.assertEqual(status["icon_2"], FAIL)
        self.assertEqual(status["maskable"], WARN)

    def test_missing_manifest_cli(self):
        self.server.routes["/"] = (200, "text/html", b"<p>No link")
        code, report = self.cli()
        self.assertEqual(code, 1)
        self.assertEqual(report["summary"]["FAIL"], 1)

    def test_non_json_and_wrong_mime(self):
        self.server.routes["/public/manifest.json"] = (200, "text/html", b"<p>SPA catch-all")
        self.assertEqual(self.scan()["manifest_mime"], WARN)
        self.assertEqual(self.result["summary"]["FAIL"], 1)

    def test_invalid_manifest_members(self):
        self.manifest.update({"display": 42, "name": [], "icons": [None], "id": None})
        self.publish()
        status = self.scan()
        self.assertEqual([status[k] for k in ("display", "name", "icon_0", "id")], [WARN, FAIL, FAIL, WARN])

    def test_invalid_origin_and_untrusted_redirect_are_not_contacted(self):
        self.manifest.update({"start_url": self.url.replace("127.0.0.1", "localhost") + "/app/other"})
        self.server.routes["/public/mask"] = (302, self.url.replace("127.0.0.1", "localhost") + "/other", b"")
        self.publish()
        status = self.scan()
        self.assertEqual([status[k] for k in ("start_url", "launch", "icon_2")], [FAIL, SKIP, SKIP])
        self.assertFalse(any("other" in path for path, _ in self.server.hits))

    def test_out_of_scope_redirect(self):
        self.server.routes["/app/home?lang=en"] = (302, "/landing", b"")
        self.server.routes["/landing"] = (200, "text/html", b"<p>Outside scope")
        self.assertEqual(self.scan()["launch"], FAIL)

    def test_auth_paths_and_parameters_are_not_followed_or_logged(self):
        for start in ("/app/%6Cogout", "/app/checkout?a=secret", "/app/?token=secret"):
            self.manifest["start_url"] = start
            self.publish()
            self.assertEqual(self.scan()["launch"], SKIP)
            self.assertNotIn("secret", json.dumps(self.result))
            self.assertNotIn(start, [p for p, _ in self.server.hits])

    def test_credentials_and_insecure_scheme_are_blocked(self):
        for raw in (self.url.replace("//", "//user:secret@"), "http://example.invalid/path?secret"):
            result = Audit().run(raw)
            self.assertNotIn("secret", json.dumps(result))
            self.assertEqual(result["summary"]["FAIL"], 1)
        self.assertFalse(self.server.hits)

    def test_redirect_loop_and_body_limit(self):
        self.server.routes["/"] = (302, "/", b"")
        self.assertEqual(self.scan()["resource"], FAIL)
        self.assertEqual(len(self.server.hits), 5)
        self.server.routes["/"] = (200, "text/html", b"x" * 2_000_001)
        self.assertEqual(self.scan()["resource"], SKIP)


if __name__ == "__main__":
    unittest.main()
