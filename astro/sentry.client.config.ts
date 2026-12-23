import * as Sentry from "@sentry/astro";

// The DSN is public by design (it only lets events in). Errors, page-load traces and browser reports (crashes,
// deprecations, interventions). Replay stays out: it is the heaviest part of the SDK and records what visitors do.
Sentry.init({
  dsn: "https://5896515e22d4e9457321d3689e4482d3@o4512392480161792.ingest.de.sentry.io/4512392493334609",
  environment: import.meta.env.MODE,
  // Dev reloads and local experiments would only add noise; verify with a build and `astro preview`.
  enabled: import.meta.env.PROD,
  integrations: [Sentry.browserTracingIntegration(), Sentry.reportingObserverIntegration()],
  tracesSampleRate: 0.1,
  // Messages get their own title instead of the "<anonymous>" frame they were sent from.
  attachStacktrace: false,
  // Our own scripts only: drops errors from GTM's fallback scripts, extensions and injected code.
  allowUrls: [location.origin],
  // No cookies or query strings in reports.
  dataCollection: { userInfo: false, cookies: false, urlQueryParams: false, httpBodies: [] },
});

// A broken image, video or script does not throw, so the SDK never hears about it. Capture-phase listener
// because `error` on elements does not bubble. One issue per asset, once per page.
const ours = [location.origin, "https://media.otherdev.com"];
const seen = new Set<string>();
addEventListener(
  "error",
  (e) => {
    const el = e.target;
    if (!(el instanceof HTMLImageElement || el instanceof HTMLScriptElement || el instanceof HTMLLinkElement || el instanceof HTMLSourceElement || el instanceof HTMLMediaElement)) return;
    // A <source> fires `error` when its media query doesn't match or a later source takes over; only the last one failing means nothing played.
    if (el instanceof HTMLSourceElement && el.nextElementSibling instanceof HTMLSourceElement) return;
    const raw = el instanceof HTMLLinkElement ? el.href : el instanceof HTMLScriptElement ? el.src : ("currentSrc" in el && el.currentSrc) || el.src;
    if (!raw || !ours.some((o) => raw.startsWith(o)) || seen.has(raw)) return;
    seen.add(raw);
    const url = raw.split("?")[0] ?? raw;
    Sentry.captureMessage(`Failed to load <${el.localName}> ${url}`, { level: "warning", fingerprint: ["resource", url], tags: { resource: el.localName } });
  },
  true,
);
