import { startTelemetry } from '$lib/server/telemetry/sdk';

// SvelteKit loads this file before any other server code, so the SDK is running before anything it instruments is
// imported. It is turned on by experimental.instrumentation.server in vite.config.ts. Nothing is sent unless
// OTEL_EXPORTER_OTLP_ENDPOINT is set. See docs/open-telemetry-plan.md.
startTelemetry();
