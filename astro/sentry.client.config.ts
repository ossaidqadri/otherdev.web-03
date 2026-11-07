import * as Sentry from "@sentry/astro";

// The DSN is public by design (it only lets events in). Errors and page-load tracing only, on a marketing site
// a low trace rate is plenty. Replay stays out: it is the heaviest part of the SDK.
Sentry.init({
  dsn: "https://5896515e22d4e9457321d3689e4482d3@o4512392480161792.ingest.de.sentry.io/4512392493334609",
  environment: import.meta.env.MODE,
  integrations: [Sentry.browserTracingIntegration()],
  tracesSampleRate: 0.1,
});
