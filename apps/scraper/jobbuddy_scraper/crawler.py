"""Scrapy engine: the multi-page crawls (career pages, company sites) and the email finder's single requests.

Scrapy runs on Twisted, whose reactor can start only once per process. The worker is a long-lived threaded HTTP
server (also embedded in the phone apps), so the reactor runs for the life of the process on one daemon thread and
each crawl is handed to it with ``blockingCallFromThread``. Many crawls can run at once, each its own spider.

``crawl()`` takes the first URLs and a page callback that returns links to follow; ``scrapy_requests()`` gives a
``Fetcher`` whose single requests (a search page, an API call) Scrapy makes. The caller's parsing code stays plain
Python (BeautifulSoup), so the same parsers serve the urllib fallback used when Scrapy is not installed
(``available()`` is False) or is switched off with ``JOBBUDDY_SCRAPY=0``.
"""

import heapq
import itertools
import logging
import os
import threading
import time
import warnings
from contextlib import contextmanager
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

from .http import (MAX_BYTES, USER_AGENT, Blocked, Fetcher, HttpError, RateLimited, body_text, host_of,
                   request_headers, status_error)

log = logging.getLogger("jobbuddy_scraper.crawler")

_lock = threading.Lock()
_state = {"checked": False, "ok": False, "error": None, "reactor": None}

# Polite defaults, close to the urllib fetcher: one request at a time per site, a pause between requests.
SETTINGS = {
    "USER_AGENT": USER_AGENT,
    "ROBOTSTXT_OBEY": True,
    "ROBOTSTXT_USER_AGENT": "JobBuddy",
    "CONCURRENT_REQUESTS": 16,
    "CONCURRENT_REQUESTS_PER_DOMAIN": 1,
    "DOWNLOAD_DELAY": 1.0,
    "RANDOMIZE_DOWNLOAD_DELAY": True,
    "DOWNLOAD_TIMEOUT": 15,
    "DOWNLOAD_MAXSIZE": 6 * 1024 * 1024,  # some careers pages carry all their jobs in one 3 MB page
    "DOWNLOAD_WARNSIZE": 0,
    "RETRY_TIMES": 1,
    "RETRY_HTTP_CODES": [500, 502, 503, 504, 522, 524, 408],
    "REDIRECT_MAX_TIMES": 5,
    "COOKIES_ENABLED": False,
    "HTTPERROR_ALLOW_ALL": True,  # the spider decides what a 403 or a 429 means
    "TELNETCONSOLE_ENABLED": False,
    "MEMUSAGE_ENABLED": False,
    "LOG_ENABLED": False,
    "REQUEST_FINGERPRINTER_IMPLEMENTATION": "2.7",
    "TWISTED_REACTOR": None,  # use the reactor this module installs, whatever the platform default is
    # this check reads each callback's source code; the Android build ships compiled .pyc files only, where
    # it raises "could not get source code" and every page fails
    "WARN_ON_GENERATOR_RETURN_VALUE": False,
    "DEFAULT_REQUEST_HEADERS": {
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    },
}


def enabled_by_env():
    return os.environ.get("JOBBUDDY_SCRAPY", "1").strip().lower() not in ("0", "false", "no", "off")


def available():
    """True when Scrapy imports and its reactor thread is running (started on the first call)."""
    if not enabled_by_env():
        return False
    with _lock:
        if not _state["checked"]:
            _state["checked"] = True
            try:
                _start_reactor()
                _state["ok"] = True
                import scrapy
                log.info("Scrapy %s ready: career pages, company sites and the email finder use it", scrapy.__version__)
            except Exception as exc:  # missing package or a native library that does not load on this device
                _state["error"] = "%s: %s" % (type(exc).__name__, exc)
                log.warning("Scrapy is not available, using the built-in fetcher (%s)", _state["error"])
        return _state["ok"]


def warm_up():
    """Start Scrapy in the background when the worker starts, so the first crawl does not wait for the import."""
    if enabled_by_env():
        threading.Thread(target=available, name="scrapy-warm-up", daemon=True).start()


def use_scrapy(fetcher):
    """Crawl with Scrapy for this fetcher? Only for the real network fetcher, and only when Scrapy runs here."""
    return bool(getattr(fetcher, "real_network", False)) and available()


def status():
    """For /v1/health, without waiting: whether Scrapy is in use (None while it is still starting) and why not."""
    if not enabled_by_env():
        return {"scrapy": False, "scrapyError": "switched off (JOBBUDDY_SCRAPY=0)"}
    if not _state["checked"] or (_state["ok"] is False and _state["error"] is None):
        return {"scrapy": None}
    if _state["ok"]:
        import scrapy
        return {"scrapy": True, "scrapyVersion": scrapy.__version__}
    return {"scrapy": False, "scrapyError": _state["error"]}


class _ScrapyToWorkerLog(logging.Handler):
    """Scrapy's own warnings and errors (a spider callback that raised, a download that gave up) into the
    worker's log, one line each: the message plus the last line of the traceback."""

    # failed downloads are already counted in each crawl's summary line; these would only repeat them
    QUIET = ("scrapy.downloadermiddlewares.retry", "scrapy.downloadermiddlewares.robotstxt")

    def emit(self, record):
        try:
            message = record.getMessage()
            if record.name.startswith(self.QUIET) or message.startswith("Error downloading"):
                return
            if record.exc_info and record.exc_info[1] is not None:
                exc = record.exc_info[1]
                message += " | %s: %s" % (type(exc).__name__, str(exc)[:200])
            log.log(record.levelno, "scrapy: %s", message[:500])
        except Exception:
            pass


def _start_reactor():
    import scrapy  # noqa: F401  (fails here when the package or lxml is missing)

    # Scrapy is pinned and has no other way to choose the trusted roots (see _tls_policy_class)
    warnings.filterwarnings("ignore", message=".*DOWNLOADER_CLIENTCONTEXTFACTORY")

    scrapy_log = logging.getLogger("scrapy")
    scrapy_log.setLevel(logging.WARNING)
    scrapy_log.propagate = False
    scrapy_log.addHandler(_ScrapyToWorkerLog())
    from twisted.internet import reactor

    ready = threading.Event()
    reactor.callWhenRunning(ready.set)
    thread = threading.Thread(target=reactor.run, kwargs={"installSignalHandlers": False},
                              name="scrapy-reactor", daemon=True)
    thread.start()
    if not ready.wait(10):
        raise RuntimeError("the Twisted reactor did not start")
    _state["reactor"] = reactor


class CrawlResult:
    """What a crawl did: pages read, and the error to report when it found nothing."""

    def __init__(self):
        self.pages_ok = 0
        self.errors = []  # HttpError instances, in order
        self.rate_limited = None  # the RateLimited error that stopped the crawl, if any
        self.timed_out = False
        self.requested = 0  # requests the spider scheduled (robots.txt not counted)
        self.robots_blocked = 0
        self.close_reason = None
        self.not_html = 0  # answered, but not with a text page (a PDF, an image…)
        self.stats = {}  # Scrapy's own counters for this crawl

    def summary(self):
        """One line for the logs: what happened to every request."""
        kinds = {}
        for e in self.errors:
            kind = type(e).__name__
            if type(e) is HttpError:  # "<host>: <reason>" from Scrapy, "HTTP 404 from <host>" from the plain fetcher
                reason = str(e).split(": ", 1)[-1][:60] if ": " in str(e) else str(e).split(" from ")[0]
                kind = "HTTP %d" % e.status if e.status else (reason if reason not in ("", "None") else "network error")
            kinds[kind] = kinds.get(kind, 0) + 1
        parts = ["%d requested" % self.requested, "%d read" % self.pages_ok]
        if self.robots_blocked:
            parts.append("%d blocked by robots.txt" % self.robots_blocked)
        if kinds:
            parts.append("errors: " + ", ".join("%s x%d" % kv for kv in sorted(kinds.items(), key=lambda kv: -kv[1])))
        if self.rate_limited is not None:
            parts.append("rate-limited")
        if self.not_html:
            parts.append("%d not HTML" % self.not_html)
        if self.close_reason and self.close_reason != "finished":
            parts.append("stopped: " + self.close_reason)
        lost = self.requested - self.pages_ok - len(self.errors) - self.robots_blocked - self.not_html
        if lost > 0:
            # requests that ended with no page and no error: Scrapy's counters say where they went
            keep = ("downloader/request_count", "downloader/response_count", "dupefilter/filtered",
                    "robotstxt/forbidden", "offsite/filtered", "scheduler/dequeued", "retry/count")
            seen = {k: v for k, v in self.stats.items()
                    if k in keep or k.startswith(("downloader/response_status_count/", "downloader/exception_type_count/"))}
            parts.append("%d without a result (%s)" % (lost, ", ".join("%s=%s" % kv for kv in sorted(seen.items()))))
        return ", ".join(parts)

    @property
    def last_error(self):
        if self.rate_limited is not None:
            return self.rate_limited
        return self.errors[-1] if self.errors else None


def page_key(url):
    """One key for a page's http/https, www./bare and trailing-slash addresses, so it is read once."""
    host, path = url.split("#")[0].split("://", 1)[-1].partition("/")[::2]
    return "%s/%s" % (host.lower().removeprefix("www."), path.rstrip("/"))


def crawl(seeds, on_page, max_pages=25, budget=45, robots=True, per_site_delay=None, page_timeout=None,
          one_by_one=False):
    """Crawl from ``seeds`` and return a ``CrawlResult``.

    ``seeds``: URLs or ``(url, priority)`` pairs; a higher priority is fetched first.
    ``on_page(url, html)`` is called for every HTML page and may return links to follow, as URLs or
    ``(url, priority)`` pairs (already-seen URLs are skipped by Scrapy). It runs on the reactor thread.
    ``max_pages`` caps the pages fetched (robots.txt does not count), ``budget`` the seconds spent.
    A 429 stops the whole crawl (``rate_limited``); a 403/406 is recorded as ``Blocked``.
    ``one_by_one``: for a single site. The next page is chosen after the last one was read, so a good link found
    on a page goes before worse seeds; otherwise ``max_pages`` is given out in the order the URLs come in.
    """
    if not available():
        raise RuntimeError("Scrapy is not available")
    from twisted.internet import threads

    result = CrawlResult()
    spider_cls = _spider_class()
    settings = dict(SETTINGS)
    settings["ROBOTSTXT_OBEY"] = bool(robots)
    settings["CLOSESPIDER_TIMEOUT"] = max(1, int(budget))
    if per_site_delay is not None:
        settings["DOWNLOAD_DELAY"] = per_site_delay
    if page_timeout is not None:  # a crawl also waits this long for the last request when its budget runs out
        settings["DOWNLOAD_TIMEOUT"] = page_timeout
    reactor = _state["reactor"]

    def start():
        from scrapy.crawler import CrawlerRunner
        runner = CrawlerRunner(settings)
        return runner.crawl(spider_cls, seeds=list(seeds), on_page=on_page, max_pages=max_pages, result=result,
                            one_by_one=one_by_one)

    threads.blockingCallFromThread(reactor, start)
    return result


_tls_policy = []


def _tls_policy_class():
    """HTTPS certificate checks against the roots Python's own ``ssl`` module trusts, as the plain fetcher does.

    Scrapy brings a second OpenSSL (in ``cryptography``) that looks for roots in its build machine's folders. On
    Android there are none, so it would refuse every site; Python's ``ssl`` is given its list by Chaquopy.
    """
    if not _tls_policy:
        import ssl

        from OpenSSL import crypto
        from twisted.internet.ssl import Certificate, optionsForClientTLS, platformTrust, trustRootFromCertificates
        from twisted.web.iweb import IPolicyForHTTPS
        from zope.interface import implementer

        @implementer(IPolicyForHTTPS)
        class PythonRoots:
            def __init__(self, *args, **kwargs):
                # empty where Python reads a folder of certificates on demand: OpenSSL finds the same folder there
                roots = ssl.create_default_context().get_ca_certs(binary_form=True)
                self.trust = trustRootFromCertificates(
                    [Certificate.load(der, crypto.FILETYPE_ASN1) for der in roots]) if roots else platformTrust()

            def creatorForNetloc(self, hostname, port):
                return optionsForClientTLS(hostname.decode("ascii"), trustRoot=self.trust)

        _tls_policy.append(PythonRoots)
    return _tls_policy[0]


class ScrapyFetcher(Fetcher):
    """``Fetcher`` with Scrapy making the requests: the same calls, spacing per host and errors.

    One crawler stays open for all of them, so it can reuse connections; ``close()`` ends it. Unlike the crawls it
    checks HTTPS certificates, as the plain fetcher does: the GitHub calls carry the user's token.
    """

    def __init__(self, min_gap=1.5, timeout=15.0, **kw):
        super().__init__(min_gap=min_gap, timeout=timeout, **kw)
        self.requests = self.failures = 0
        self.last_failure = None
        self._crawler = None
        from twisted.internet import threads
        threads.blockingCallFromThread(_state["reactor"], self._open)

    def _open(self):
        from scrapy import signals
        from scrapy.crawler import CrawlerRunner
        from twisted.internet.defer import Deferred

        runner = CrawlerRunner(dict(
            SETTINGS,
            ROBOTSTXT_OBEY=False,  # the caller asks for exactly this URL; site crawls check robots.txt themselves
            DOWNLOAD_DELAY=0,  # Fetcher already spaces the requests to a host
            DOWNLOAD_TIMEOUT=self.timeout,
            DOWNLOAD_MAXSIZE=8 * MAX_BYTES,  # a longer body is cut to MAX_BYTES, but a huge one is not downloaded
            DOWNLOAD_VERIFY_CERTIFICATES=True,
            DOWNLOADER_CLIENTCONTEXTFACTORY=_tls_policy_class(),
            RETRY_ENABLED=False,
            COMPRESSION_ENABLED=False,  # body_text() undoes gzip, and an archive record must stay as it is
            DEFAULT_REQUEST_HEADERS={},
        ))
        self._crawler = runner.create_crawler(_open_spider_class())
        ready = Deferred()

        def opened():
            if not ready.called:
                ready.callback(None)

        def ended(outcome):  # it failed before it could open
            if not ready.called:
                ready.errback(outcome if hasattr(outcome, "value") else RuntimeError("the crawler did not open"))

        self._on_open = opened  # Scrapy keeps only a weak reference to it
        self._crawler.signals.connect(opened, signal=signals.engine_started)
        runner.crawl(self._crawler).addBoth(ended)
        return ready

    def close(self):
        from scrapy.utils.defer import deferred_from_coro
        from twisted.internet import threads
        threads.blockingCallFromThread(_state["reactor"], lambda: deferred_from_coro(self._crawler.stop_async()))
        log.info("single requests (Scrapy): %d made, %d failed%s", self.requests, self.failures,
                 " (last: %s)" % self.last_failure if self.last_failure else "")

    def _request(self, url, host, headers, binary=False):
        self.requests += 1
        try:
            return self._response_body(url, host, headers, binary)
        except HttpError as exc:
            self.failures += 1
            self.last_failure = exc
            raise

    def _response_body(self, url, host, headers, binary):
        import scrapy
        from scrapy.utils.defer import deferred_from_coro
        from twisted.internet import threads

        try:
            request = scrapy.Request(url, headers=request_headers(headers, binary), dont_filter=True)
            response = threads.blockingCallFromThread(
                _state["reactor"], lambda: deferred_from_coro(self._crawler.engine.download_async(request)))
        except Exception as exc:  # DNS, connection, certificate, timeout: Twisted has a class for each
            reasons = getattr(exc, "reasons", None)  # ResponseNeverReceived wraps the real ones
            reason = ", ".join(str(f.value) or type(f.value).__name__ for f in reasons) if reasons else str(exc)
            raise HttpError("Network error from %s: %s" % (host, (reason or type(exc).__name__)[:200]), None, host)
        if response.status >= 400:
            raise status_error(response.status, host)
        raw = response.body[:MAX_BYTES]
        if binary:
            return raw
        header = lambda name: (response.headers.get(name) or b"").decode("latin-1")
        return body_text(raw, header("Content-Encoding"), header("Content-Type"), host)


@contextmanager
def scrapy_requests(fetcher):
    """``fetcher`` with Scrapy making its single requests during the block; unchanged where Scrapy does not run."""
    mine = None
    if use_scrapy(fetcher):
        try:
            mine = ScrapyFetcher(min_gap=fetcher.min_gap, timeout=fetcher.timeout)
        except Exception as exc:
            log.warning("Scrapy could not open for single requests, using the built-in fetcher: %s", exc)
    try:
        yield mine or fetcher
    finally:
        if mine is not None:
            mine.close()


def read_pages(fetcher, seeds, on_page, max_pages=25, budget=45, robots=True):
    """``crawl()`` with Scrapy where it runs, else the same walk with the plain fetcher, one page at a time.

    Same arguments and ``CrawlResult``; the job-site readers use this, so they work without Scrapy too.
    The fallback honours robots.txt with the standard library's parser.
    """
    if use_scrapy(fetcher):
        return crawl(seeds, on_page, max_pages=max_pages, budget=budget, robots=robots)
    result = CrawlResult()
    deadline = time.monotonic() + budget
    queue, queued, order = [], set(), [0]
    rules = {}

    def push(entry):
        url, priority = (entry, 0) if isinstance(entry, str) else entry
        key = (url or "").split("#")[0].rstrip("/")
        if not key or key in queued or not url.startswith(("http://", "https://")):
            return
        queued.add(key)
        heapq.heappush(queue, (-priority, order[0], url))
        order[0] += 1

    def allowed(url):
        parts = urlsplit(url)
        base = "%s://%s" % (parts.scheme, parts.netloc)
        if base not in rules:
            parser = None
            try:
                parser = RobotFileParser()
                parser.parse(fetcher.get(base + "/robots.txt").splitlines())
            except HttpError:
                parser = None  # no readable robots.txt: everything is allowed
            rules[base] = parser
        return rules[base] is None or rules[base].can_fetch(SETTINGS["ROBOTSTXT_USER_AGENT"], url)

    for entry in seeds:
        push(entry)
    while queue and result.requested < max_pages:
        if time.monotonic() > deadline:
            result.timed_out, result.close_reason = True, "closespider_timeout"
            break
        url = heapq.heappop(queue)[2]
        try:
            if robots and not allowed(url):
                result.robots_blocked += 1
                continue
            result.requested += 1
            html = fetcher.get(url)
        except RateLimited as exc:
            result.rate_limited = exc
            break
        except HttpError as exc:
            result.errors.append(exc)
            continue
        result.pages_ok += 1
        try:
            follow = on_page(url, html) or []
        except Exception as exc:
            log.warning("page callback failed for %s: %s", url, exc)
            continue
        for entry in follow:
            push(entry)
    return result


_spider = []
_open_spider = []


def _open_spider_class():
    """A spider with no pages of its own that stays open until its crawler is stopped."""
    if not _open_spider:
        import scrapy
        from scrapy import signals
        from scrapy.exceptions import DontCloseSpider

        class OpenSpider(scrapy.Spider):
            name = "jobbuddy-single"

            @classmethod
            def from_crawler(cls, crawler, *args, **kwargs):
                spider = super().from_crawler(crawler, *args, **kwargs)
                crawler.signals.connect(spider.stay_open, signal=signals.spider_idle)
                return spider

            async def start(self):
                return
                yield  # makes this the async generator Scrapy expects

            def stay_open(self, spider):
                raise DontCloseSpider

        _open_spider.append(OpenSpider)
    return _open_spider[0]


def _spider_class():
    if _spider:
        return _spider[0]
    import scrapy
    from scrapy import signals
    from scrapy.exceptions import CloseSpider, IgnoreRequest
    from scrapy.http import TextResponse

    class PageSpider(scrapy.Spider):
        name = "jobbuddy"

        def __init__(self, seeds, on_page, max_pages, result, one_by_one=False, **kw):
            super().__init__(**kw)
            self.seeds, self.on_page, self.max_pages, self.result = seeds, on_page, max_pages, result
            self.requested = 0
            self.queued = {}  # page key -> its best priority so far
            self.waiting = [] if one_by_one else None  # heap of (-priority, order, url)
            self.order = itertools.count()

        @classmethod
        def from_crawler(cls, crawler, *args, **kwargs):
            spider = super().from_crawler(crawler, *args, **kwargs)
            crawler.signals.connect(spider.closed_with, signal=signals.spider_closed)
            return spider

        def closed_with(self, spider, reason):
            self.result.close_reason = reason
            try:
                self.result.stats = dict(self.crawler.stats.get_stats())
            except Exception:
                pass
            if reason == "closespider_timeout":
                self.result.timed_out = True

        def _requests(self, entries):
            """The requests to make now: all new ``entries``, or the best page still waiting (``one_by_one``)."""
            for entry in entries:
                url, priority = (entry, 0) if isinstance(entry, str) else entry
                if not url or not url.startswith(("http://", "https://")):
                    continue
                key = page_key(url)
                if self.waiting is not None:
                    # a page guessed or listed earlier moves up when a page links to it as a better one
                    if priority > self.queued.get(key, float("-inf")):
                        self.queued[key] = priority
                        heapq.heappush(self.waiting, (-priority, next(self.order), url))
                elif key not in self.queued and self.requested < self.max_pages:
                    self.queued[key] = priority
                    yield self._request(url, priority)
            while self.waiting and self.requested < self.max_pages:
                url = heapq.heappop(self.waiting)[2]
                if self.queued[page_key(url)] != float("inf"):  # not requested yet
                    self.queued[page_key(url)] = float("inf")
                    yield self._request(url, 0)
                    break

        def _request(self, url, priority):
            self.requested += 1
            self.result.requested = self.requested
            # one download slot (one request at a time, with a pause) for www.acme.com and acme.com; a dropped
            # duplicate would end a one-by-one crawl, and those are already filtered by _requests()
            return scrapy.Request(url, callback=self.parse, errback=self.failed, priority=priority,
                                  dont_filter=self.waiting is not None,
                                  meta={"download_slot": host_of(url).removeprefix("www.")})

        async def start(self):  # Scrapy >= 2.13
            for request in self.start_requests():
                yield request

        def start_requests(self):
            yield from self._requests(self.seeds)

        def parse(self, response):
            yield from self._requests(self._read(response))

        def _read(self, response):
            """Record one response; returns the links to follow."""
            status = response.status
            if status == 429:
                self.result.rate_limited = RateLimited("HTTP 429 from %s" % host_of(response.url), 429,
                                                       host_of(response.url))
                raise CloseSpider("rate_limited")
            if status in (403, 406):
                self.result.errors.append(Blocked("HTTP %d from %s (bot protection)" % (status, host_of(response.url)),
                                                  status, host_of(response.url)))
                return []
            if status >= 400:
                self.result.errors.append(HttpError("HTTP %d from %s" % (status, host_of(response.url)), status,
                                                    host_of(response.url)))
                return []
            if not isinstance(response, TextResponse):
                self.result.not_html += 1
                return []
            self.result.pages_ok += 1
            try:
                return list(self.on_page(response.url, response.text) or [])
            except Exception as exc:  # a parser bug on one page must not end the crawl
                log.warning("page callback failed for %s: %s", response.url, exc)
                return []

        def failed(self, failure):
            self._record(failure)
            yield from self._requests([])

        def _record(self, failure):
            # Scrapy drops a page with IgnoreRequest for robots.txt, but also when it unzips to more than the size limit
            dropped = failure.getErrorMessage() if failure.check(IgnoreRequest) else None
            if dropped is not None and "DOWNLOAD_MAXSIZE" not in dropped:
                self.result.robots_blocked += 1
                return
            url = getattr(failure.request, "url", "")
            if dropped is not None:
                self.result.errors.append(HttpError("%s: the page is too big to read" % (host_of(url) or url), None,
                                                    host_of(url)))
                return
            inner = getattr(failure.value, "reasons", None)  # ResponseFailed wraps the real failures
            if inner:
                reason = ", ".join(dict.fromkeys(type(f.value).__name__ for f in inner))
            else:
                reason = type(failure.value).__name__
                message = failure.getErrorMessage()
                if message and len(message) < 120 and message != reason:
                    reason = "%s (%s)" % (reason, message)
            self.result.errors.append(HttpError("%s: %s" % (host_of(url) or url, reason), None, host_of(url)))

    _spider.append(PageSpider)
    return PageSpider
