"""Run the local preview without stale scripts after edits."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


class PreviewHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        path = urlsplit(self.path).path
        if path.endswith(("/", ".html", ".js", ".css")):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    root = Path(__file__).resolve().parent / "dist"
    handler = partial(PreviewHandler, directory=str(root))
    with ThreadingHTTPServer(("127.0.0.1", 4317), handler) as server:
        print("猫有空  http://127.0.0.1:4317/", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
