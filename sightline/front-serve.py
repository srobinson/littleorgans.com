# Written by tm/frontend (claude-opus-5-5).
# A static server for the fork root that logs what it sends: one JSON line per request with the
# path, status, header bytes and body bytes actually written. It is the server log the loader's
# 100 percent total is checked against (evidence/round-2/loader-accuracy.md).
#
#   python3 sightline/front-serve.py 8773 /tmp/front-r2/serve.jsonl
import functools
import http.server
import json
import pathlib
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent


class Counted:
    """The response stream, counting what passes: headers until the blank line, then body."""

    def __init__(self, raw):
        self.raw, self.head, self.body, self.in_body = raw, 0, 0, False

    def write(self, data):
        n = self.raw.write(data)
        n = len(data) if n is None else n
        if self.in_body:
            self.body += n
        else:
            self.head += n
        return n

    def flush(self):
        self.raw.flush()


class Handler(http.server.SimpleHTTPRequestHandler):
    log_path = None

    def setup(self):
        super().setup()
        self.wfile = Counted(self.wfile)

    def end_headers(self):
        super().end_headers()
        self.wfile.in_body = True

    def handle_one_request(self):
        self.wfile.head = self.wfile.body = 0
        self.wfile.in_body = False
        self._status = None
        start = time.time()
        super().handle_one_request()
        if not self.raw_requestline:
            return
        line = dict(t=round(start, 4), end=round(time.time(), 4), method=self.command, path=self.path,
                    status=getattr(self, "_status", None), head=self.wfile.head, body=self.wfile.body)
        with open(self.log_path, "a") as f:
            f.write(json.dumps(line) + "\n")

    def send_response(self, code, message=None):
        self._status = code
        super().send_response(code, message)

    def log_message(self, *args):
        pass


def main():
    port, log = int(sys.argv[1]), sys.argv[2]
    Handler.log_path = log
    handler = functools.partial(Handler, directory=str(ROOT))
    http.server.ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()


if __name__ == "__main__":
    main()
