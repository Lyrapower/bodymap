"""Inject a benchmark into an isolated loopback preview of a clean build."""
import argparse
import hashlib
import json
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

here = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("app", type=Path)
parser.add_argument("--port", type=int, default=8173)
args = parser.parse_args()
dist = args.app.resolve() / "dist"


def git(*cmd):
    return subprocess.check_output(["git", *cmd], cwd=args.app, text=True).strip()


if git("status", "--porcelain", "--", "."):
    raise ValueError("build from a clean app checkout")
expected = json.loads((here/"layers.json").read_text())["runs"][0]["sha256"]
assets = {}
for name, digest in expected.items():
    data = (here.parents[1]/"app/public/model"/name).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("wrong fixture")
    assets["/model/"+name] = data
for file in (dist/"assets").iterdir():
    if file.suffix in (".js", ".css") and not file.is_symlink():
        assets["/assets/"+file.name] = file.read_bytes()
meta = dict(revision=git("rev-parse", "HEAD"),
            hashes={k: hashlib.sha256(v).hexdigest() for k, v in assets.items()})
assets["/phone.js"] = ("const meta="+json.dumps(meta)+";\n"+(here/"phone.js").read_text()).encode()
assets["/"] = (dist/"index.html").read_text().replace(
    "</body>", '<script type="module" src="/phone.js"></script></body>').encode()


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = urlsplit(self.path).path
        if self.headers.get("Host") != f"127.0.0.1:{args.port}" or path not in assets:
            return self.send_error(404)
        self.send_response(200)
        types = {".js": "text/javascript", ".css": "text/css", ".json": "application/json"}
        mime = types.get(Path(path).suffix, "application/octet-stream")
        self.send_header("Content-Type", "text/html" if path == "/" else mime)
        self.send_header("Content-Length", str(len(assets[path])))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(assets[path])


with ThreadingHTTPServer(("127.0.0.1", args.port), Handler) as server:
    print(f"http://127.0.0.1:{args.port}/?e2e", flush=True)
    server.serve_forever()
