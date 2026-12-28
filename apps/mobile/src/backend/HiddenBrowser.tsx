import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { onBrowse, replyBrowse, type BrowseRequest } from '@mobile/backend/embedded';

const TIMEOUT_MS = 25_000;
const CAPTCHA_ERROR = 'Naukri asked for a captcha, so no jobs could be read this time.';

const BLOCKED_ERROR = 'The site refused the in-app browser too (bot protection).';

/** Runs before the page's own scripts: copies the body of any response whose URL contains `match` to the app. */
const capture = (match: string) => `
(function () {
  var MATCH = ${JSON.stringify(match)};
  function post(o) { window.ReactNativeWebView.postMessage(JSON.stringify(o)); }
  function seen(url, status, read) {
    if (String(url).indexOf(MATCH) < 0) return;
    if (status < 200 || status >= 300) return post({ k: 'rejected', status: status });
    read(function (text) { post({ k: 'body', body: text }); });
  }
  var f = window.fetch;
  window.fetch = function () {
    var arg = arguments[0];
    var url = typeof arg === 'string' ? arg : (arg && arg.url) || '';
    return f.apply(this, arguments).then(function (res) {
      try { var c = res.clone(); seen(url, res.status, function (cb) { c.text().then(cb); }); } catch (e) {}
      return res;
    });
  };
  var open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, url) {
    var xhr = this;
    xhr.addEventListener('load', function () {
      try { seen(url, xhr.status, function (cb) { cb(xhr.responseText); }); } catch (e) {}
    });
    return open.apply(this, arguments);
  };
})();
true;`;

/** Runs after load: reports a visible challenge page. */
const WATCH = `
setTimeout(function () {
  var t = ((document.title || '') + ' ' + ((document.body && document.body.innerText) || '').slice(0, 3000)).toLowerCase();
  if (/captcha|are you a robot|access denied|unusual activity|verify you are human/.test(t))
    window.ReactNativeWebView.postMessage(JSON.stringify({ k: 'challenge' }));
}, 6000);
true;`;

/**
 * Runs after load: sends the page once it stops changing and loading (a job list often arrives last). A challenge
 * page is never sent.
 */
const PAGE = `
(function () {
  // this script runs again when the page changes its own address; one copy is enough
  if (window.__jobbuddyPage) return;
  window.__jobbuddyPage = true;
  // real time: Android slows down the timers of a page that is not on screen
  var last = '', start = Date.now(), changed = start;
  var timer = setInterval(function () {
    var body = document.body;
    var text = ((document.title || '') + ' ' + ((body && body.innerText) || '').slice(0, 3000)).toLowerCase();
    if (/captcha|are you a robot|access denied|unusual activity|verify you are human|just a moment/.test(text)) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ k: 'challenge' }));
      return;
    }
    var now = document.documentElement.outerHTML.length + ':' + performance.getEntriesByType('resource').length;
    var at = Date.now();
    if (now !== last) changed = at;
    last = now;
    var quiet = at - start >= 4000 && at - changed >= 2500;
    // a page that never rests is taken as it is, before the app gives up on it
    if (quiet || at - start >= 12000 || performance.now() >= 19000) {
      clearInterval(timer);
      // only what a parser reads: links, text, embeds and the JobPosting data
      var page = document.documentElement.cloneNode(true);
      page.querySelectorAll('style,svg,noscript,script:not([src]):not([type="application/ld+json"])').forEach(function (e) {
        e.remove();
      });
      window.ReactNativeWebView.postMessage(JSON.stringify({ k: 'page', body: page.outerHTML.slice(0, 3000000) }));
    }
  }, 500);
})();
true;`;

/**
 * An invisible browser the server borrows: it loads one page at a time and lets the site's own scripts run. It returns
 * the first matching response (the Naukri source) or the page itself (career pages that open only in a browser).
 * It does not answer challenges: a site that asks for a captcha is reported as such. Renders nothing visible.
 */
export function HiddenBrowser() {
  const queue = useRef<BrowseRequest[]>([]);
  const [current, setCurrent] = useState<BrowseRequest | null>(null);
  const currentRef = useRef<BrowseRequest | null>(null);
  const flags = useRef({ challenge: false, rejected: 0 });

  const next = useCallback(() => {
    const req = queue.current.shift() ?? null;
    currentRef.current = req;
    flags.current = { challenge: false, rejected: 0 };
    setCurrent(req);
  }, []);

  const finish = useCallback(
    (result: { ok: true; body: string } | { ok: false; error: string }) => {
      const req = currentRef.current;
      if (!req) return;
      currentRef.current = null;
      replyBrowse(req.id, result);
      next();
    },
    [next],
  );

  useEffect(() => {
    onBrowse(req => {
      queue.current.push(req);
      if (!currentRef.current) next();
    });
    return () => onBrowse(null);
  }, [next]);

  useEffect(() => {
    if (!current) return;
    const id = current.id;
    const timer = setTimeout(() => {
      if (currentRef.current?.id !== id) return;
      const f = flags.current;
      finish({
        ok: false,
        error: !current.match
          ? f.challenge || f.rejected
            ? BLOCKED_ERROR
            : 'The page took too long to open in the in-app browser (time budget).'
          : f.challenge
            ? CAPTCHA_ERROR
            : f.rejected
              ? 'Naukri refused the search (it needs a captcha).'
              : 'Naukri did not return results in time.',
      });
    }, TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [current, finish]);

  if (!current) return null;
  // a page can still send something while the next one takes its place: it must not answer for that one
  const isMine = () => currentRef.current?.id === current.id;

  const onMessage = (e: WebViewMessageEvent) => {
    if (!isMine()) return;
    let msg: { k?: string; body?: string };
    try {
      msg = JSON.parse(e.nativeEvent.data) as typeof msg;
    } catch {
      return;
    }
    if (msg.k === 'body' && typeof msg.body === 'string' && msg.body.includes('jobDetails'))
      finish({ ok: true, body: msg.body });
    // the body of an error page (a 403) is not the page that was asked for
    else if (msg.k === 'page' && typeof msg.body === 'string' && !flags.current.rejected)
      finish({ ok: true, body: msg.body });
    else if (msg.k === 'challenge') flags.current.challenge = true;
    else if (msg.k === 'rejected') flags.current.rejected++;
  };

  return (
    <View
      pointerEvents="none"
      style={styles.host}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <WebView
        key={current.id}
        source={{ uri: current.url }}
        injectedJavaScriptBeforeContentLoaded={current.match ? capture(current.match) : undefined}
        injectedJavaScript={current.match ? WATCH : PAGE}
        onMessage={onMessage}
        onError={() => {
          if (!isMine()) return;
          finish({
            ok: false,
            error: current.match ? 'Naukri could not be reached.' : 'The site could not be reached.',
          });
        }}
        onLoadStart={() => {
          if (isMine() && !current.match) flags.current = { challenge: false, rejected: 0 };
        }}
        onHttpError={e => {
          if (!isMine()) return;
          if (!current.match) {
            // some sites check the browser first and then load the page by themselves: wait for that
            flags.current.rejected++;
            return;
          }
          if (e.nativeEvent.statusCode === 403 || e.nativeEvent.statusCode === 429)
            finish({ ok: false, error: CAPTCHA_ERROR });
        }}
        javaScriptEnabled
        domStorageEnabled
      />
    </View>
  );
}

// kept at a normal phone size but pushed off screen, so the page lays out and runs as it would on screen
const styles = StyleSheet.create({
  host: { position: 'absolute', top: 0, left: -2000, width: 390, height: 780 },
});
