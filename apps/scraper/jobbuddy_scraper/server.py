"""HTTP server for the scraper worker. See CONTRACT.md for the API."""

import json
import logging
import os
import platform
import sys
import threading
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from socketserver import TCPServer

from . import __version__, crawler, emails, logs
from .http import Fetcher, HttpError
from .jobs import SOURCE_NAMES, SOURCES, careers
from .normalize import bare_domain

MAX_BODY = 8 * 1024 * 1024  # a whole page (/v1/jobs/parse)
STARTED_AT = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
POLLED_PATHS = ("/v1/health", "/v1/logs")  # the apps poll these every few seconds: not worth a log line
log = logging.getLogger("jobbuddy_scraper.server")


class BadRequest(Exception):
    pass



class _QuietServer(ThreadingHTTPServer):
    def server_bind(self):
        """HTTPServer also asks DNS for its own host name here, which nothing uses. In a newly installed iPhone app
        that took 35 seconds, and the app starts without the worker when it does not answer within 10."""
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address[:2]

    def handle_error(self, request, client_address):
        """A client hanging up early (a cancelled request or a health probe) is not an error worth a traceback."""
        if isinstance(sys.exc_info()[1], (ConnectionResetError, BrokenPipeError)):
            return
        super().handle_error(request, client_address)


def _str_list(value, field):
    if value is None:
        return []
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list) or not all(isinstance(v, str) for v in value):
        raise BadRequest("%s must be an array of strings" % field)
    return [v.strip() for v in value if v.strip()]


def run_jobs_search(body, fetcher):
    if not isinstance(body, dict):
        raise BadRequest("Body must be a JSON object")
    requested = body.get("sources")
    names = SOURCE_NAMES if requested is None else _str_list(requested, "sources")
    names = [n for i, n in enumerate(names) if n in SOURCES and n not in names[:i]]
    limit = body.get("limit", 50)
    if isinstance(limit, bool) or not isinstance(limit, int):
        raise BadRequest("limit must be an integer")
    params = {
        "keywords": _str_list(body.get("keywords"), "keywords"),
        "location": (body.get("location") or "").strip() if isinstance(body.get("location"), (str, type(None))) else "",
        "remote": bool(body.get("remote")),
        "limit": max(1, min(limit, 100)),
        "careerPages": _str_list(body.get("careerPages"), "careerPages"),
        "ignoreRobots": body.get("ignoreRobots") is True,
        "country": body.get("country").strip().lower() if isinstance(body.get("country"), str) else None,
    }
    names = [n for n in names if n != "careers" or params["careerPages"]]
    remote_only = set(_str_list(body.get("remoteOnly"), "remoteOnly"))

    def params_for(name):
        if name not in remote_only:
            return params
        # the site does not cover the user's country: their city means nothing there
        return dict(params, remote=True, remoteOnly=True, location="")

    def run(name):
        started = time.monotonic()
        jobs, error = [], None
        try:
            jobs = SOURCES[name].search(fetcher, params_for(name))
        except HttpError as exc:
            error = str(exc)
        except Exception as exc:  # one broken parser must not take the run down
            error = "%s failed: %s" % (name, exc)
        return {"source": name, "jobs": jobs, "error": error,
                "durationMs": int((time.monotonic() - started) * 1000)}

    # the sources read different sites: run them side by side (the fetcher keeps one request at a time per host)
    with ThreadPoolExecutor(max_workers=max(1, len(names))) as pool:
        results = list(pool.map(run, names))
    return {"results": results}


def run_jobs_parse(body, fetcher):
    if not isinstance(body, dict):
        raise BadRequest("Body must be a JSON object")
    url, html = body.get("url"), body.get("html")
    if not isinstance(url, str) or not url.startswith(("http://", "https://")) or not isinstance(html, str):
        raise BadRequest("url and html are required")
    jobs, link = careers.read_html(html, url, _str_list(body.get("keywords"), "keywords"))
    return {"jobs": jobs[:100], "next": link}


def run_emails_scrape(body, fetcher):
    if not isinstance(body, dict):
        raise BadRequest("Body must be a JSON object")
    domain = body.get("domain")
    company = body.get("company") if isinstance(body.get("company"), str) and body["company"].strip() else None
    if domain is not None and not isinstance(domain, str):
        raise BadRequest("domain must be a string")
    if not bare_domain(domain) and not company:
        raise BadRequest("domain or company is required")
    max_pages = body.get("maxPages", emails.DEFAULT_MAX_PAGES)
    if isinstance(max_pages, bool) or not isinstance(max_pages, int):
        raise BadRequest("maxPages must be an integer")
    pages = _str_list(body.get("pages"), "pages")
    searxng = body.get("searxngUrl")
    if searxng is not None and not (isinstance(searxng, str) and (not searxng or searxng.startswith(("http://", "https://")))):
        raise BadRequest("searxngUrl must be an http(s) URL")
    searxng = searxng or os.environ.get("SEARXNG_URL") or None
    names = _str_list(body.get("names"), "names")[:20]
    token = body.get("githubToken")
    if token is not None and not isinstance(token, str):
        raise BadRequest("githubToken must be a string")
    token = token or os.environ.get("GITHUB_TOKEN") or None
    # every page the finder reads goes through Scrapy where it runs: the site, web search, GitHub, Common Crawl
    with crawler.scrapy_requests(fetcher) as web:
        return emails.scrape(web, company, domain, pages, max_pages, names, searxng_url=searxng, github_token=token)


def make_handler(token, fetcher_factory):
    class Handler(BaseHTTPRequestHandler):
        server_version = "JobBuddyScraper/" + __version__
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):  # http.server's request log goes to the buffer, not the console
            if self.path.split("?")[0] in POLLED_PATHS:
                return
            log.info("%s - %s", self.address_string(), fmt % args)

        def log_error(self, fmt, *args):
            log.warning("%s - %s", self.address_string(), fmt % args)

        def _send(self, status, payload):
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def _error(self, status, code, message):
            self._send(status, {"error": {"code": code, "message": message}})

        def _authorized(self):
            return not token or self.headers.get("X-Scraper-Token") == token

        def _read_json(self):
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                raise BadRequest("Invalid Content-Length")
            if length > MAX_BODY:
                raise BadRequest("Body too large")
            raw = self.rfile.read(length) if length else b""
            if not raw:
                raise BadRequest("JSON body is required")
            try:
                return json.loads(raw.decode("utf-8"))
            except (ValueError, UnicodeDecodeError):
                raise BadRequest("Body is not valid JSON")

        def do_GET(self):
            path = self.path.split("?")[0]
            if path == "/v1/health":
                return self._send(200, {
                    "ok": True, "version": __version__, "sources": SOURCE_NAMES,
                    "emailSources": emails.SOURCE_NAMES,
                    "startedAt": STARTED_AT, "python": platform.python_version(),
                    **crawler.status(),
                })
            if not self._authorized():
                return self._error(401, "UNAUTHORIZED", "Missing or invalid X-Scraper-Token")
            if path == "/v1/logs":
                query = urllib.parse.parse_qs(urllib.parse.urlsplit(self.path).query)
                try:
                    after = int((query.get("after") or ["0"])[0])
                except ValueError:
                    return self._error(400, "BAD_REQUEST", "after must be an integer")
                return self._send(200, logs.BUFFER.since(max(0, after)))
            self._error(404, "BAD_REQUEST", "Unknown route")

        def do_DELETE(self):
            if not self._authorized():
                return self._error(401, "UNAUTHORIZED", "Missing or invalid X-Scraper-Token")
            if self.path.split("?")[0] == "/v1/logs":
                return self._send(200, logs.BUFFER.clear())
            self._error(404, "BAD_REQUEST", "Unknown route")

        def do_POST(self):
            path = self.path.split("?")[0]
            if not self._authorized():
                return self._error(401, "UNAUTHORIZED", "Missing or invalid X-Scraper-Token")
            handlers = {"/v1/jobs/search": run_jobs_search, "/v1/jobs/parse": run_jobs_parse,
                        "/v1/emails/scrape": run_emails_scrape}
            handler = handlers.get(path)
            if handler is None:
                return self._error(404, "BAD_REQUEST", "Unknown route")
            try:
                body = self._read_json()
                self._send(200, handler(body, fetcher_factory()))
            except BadRequest as exc:
                self._error(400, "BAD_REQUEST", str(exc))
            except Exception as exc:
                log.exception("%s failed", path)
                self._error(500, "INTERNAL", "Internal error: %s" % exc)

    return Handler


def make_server(port, token=None, fetcher_factory=None, host="127.0.0.1"):
    """Create (not start) the server. ``fetcher_factory`` is injectable for tests."""
    factory = fetcher_factory or Fetcher
    logs.install(token, os.environ)
    server = _QuietServer((host, port), make_handler(token or None, factory))
    server.daemon_threads = True
    log.info("scraper %s on Python %s listening on %s:%d", __version__, platform.python_version(), host, server.server_address[1])
    return server


def start(port=4100, token=None, fetcher_factory=None):
    """Start the server on a daemon thread and return it (for embedding in a mobile app).

    ``thread.server`` is the server; call ``thread.server.shutdown()`` to stop. Pass
    port 0 to pick a free port, then read ``thread.server.server_address[1]``.
    """
    server = make_server(port, token, fetcher_factory)
    crawler.warm_up()
    thread = threading.Thread(target=server.serve_forever, name="jobbuddy-scraper", daemon=True)
    thread.server = server
    thread.start()
    return thread


def main():
    port = int(os.environ.get("SCRAPER_PORT") or 4100)
    token = os.environ.get("SCRAPER_TOKEN") or None
    server = make_server(port, token)
    crawler.warm_up()
    print("JobBuddy scraper %s listening on 127.0.0.1:%d%s" % (
        __version__, server.server_address[1], " (token required)" if token else ""), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
