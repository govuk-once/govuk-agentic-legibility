# OpenTelemetry plan: Service Studio frontend → S3 and CloudWatch

This plan covers adding OpenTelemetry traces, metrics and logs to the Service Studio frontend. All telemetry is stored in an S3 bucket. The metrics the alarms need, and the error logs, also go to CloudWatch.

**Status:** Phases 1 to 3 are built. Phase 4 (Fargate, S3, CloudWatch alarms) is written in `infrastructure/cdk` and tested locally, but not deployed yet. Phase 5 is planned. See [Progress](#progress).

## Where the app starts from

- SvelteKit 2 / Svelte 5 / Vite 8. Before this work it used `adapter-auto` and had no `hooks.server.ts`, logging or telemetry.
- All server-side work happens in two form actions, `routes/onboard/{form,service}/draft/+page.server.ts`. They call `draftFromRequest` → `generateWorkflow`, which:
  1. fetches the links the person gave (`read-links.ts`, `fetch-link.ts`, with an allowlist, manual redirects and a 10s timeout)
  2. calls Claude on Amazon Bedrock through `generateJson` (streaming, with one corrective retry)
  3. checks the result against the Zod workflow schema
- `generate-json.ts` turns every Bedrock failure (bad token, throttling, network) into a schema "issue". The cause never reaches any log, so this is the first thing telemetry should fix.
- Everything else runs in the browser: drafts in `localStorage`, the editors, owner review, tech review and publishing. Server traces therefore cover only the onboarding journey, and browser telemetry is a separate decision (phase 5).

## Architecture

```
ECS Fargate task
┌──────────────────────────────────────────────────────────────────┐
│ app (SvelteKit, NodeSDK) ──OTLP/HTTP──▶ collector (otel contrib) │
└──────────────────────────────────────────────┬───────────────────┘
                     ┌──────────────────────────┼───────────────────────┐
                     ▼                          ▼                       ▼
   S3: telemetry/{traces,metrics,logs}/  CloudWatch Metrics (EMF)  CloudWatch Logs
       year=/month=/day=/hour=/           declared metrics only     error logs
       gzipped OTLP JSON, all signals     → dashboard and alarms
```

- **The app only speaks plain OTLP** to `localhost:4318`. The collector sidecar does the batching, redaction and AWS calls, so the app code stays free of AWS details. Locally, `otel/docker-compose.yml` sends traces to Jaeger instead.
- **S3 holds everything.** It's cheap to keep, and can be queried with Athena using partition projection on the Hive-style prefixes. Traces are stored only in S3: there is no X-Ray, so there's no service map or trace search in the console. Find a trace from the `trace_id` on a CloudWatch log line and look it up in S3 or Athena.
- **CloudWatch gets only what alarms need:** six metrics with fixed dimension sets, and the app's error logs. This keeps CloudWatch costs low, since it charges per metric and per GB of logs.
- **OpenTelemetry Collector Contrib, not ADOT.** The AWS Distro for OpenTelemetry collector has no S3 exporter. The contrib image has `awss3`, `awsemf` and `awscloudwatchlogs`.
- **SvelteKit's built-in tracing.** `experimental.tracing.server` and `experimental.instrumentation.server` are set in `vite.config.ts`. They give `sveltekit.handle.root`, `sveltekit.load` and `sveltekit.form_action` spans with the route id, and `src/instrumentation.server.ts` runs before any other server code.
- **`adapter-node`.** The SDK needs a long-running Node process, and adapter-node supports `instrumentation.server.ts` and sends `sveltekit:shutdown`, which is used to flush telemetry on SIGTERM. It is pinned to `^5` because `adapter-node@6` needs SvelteKit 3.

## Signals

**Resource attributes:** `service.name=service-studio-frontend`, `service.version` (git SHA from `SERVICE_VERSION`), `deployment.environment.name` (from `DEPLOYMENT_ENVIRONMENT`). On ECS, the ADOT resource detectors add the cloud and container attributes.

### Traces

| Span | Source | Key attributes |
|---|---|---|
| `sveltekit.handle.root`, `sveltekit.load`, `sveltekit.form_action` | SvelteKit (phase 1, built) | `http.route`, status |
| Outbound HTTP to Bedrock and to fetched links | `@opentelemetry/instrumentation-undici` (phase 1, built) | `server.address`, `http.response.status_code`, `url.full` with the query string redacted |
| `draft.generate` | `generateWorkflow` (phase 2, built) | `app.draft.kind` (form/service), `app.links.count`, `app.outcome` (success / invalid_after_retry / model_error), `app.generation.attempts`, `app.warnings.count`, `app.validation.issue_count` on failure. Marked as failed unless the outcome is success |
| `links.read` → `link.fetch` (one per link, in parallel) | `read-links.ts` / `fetch-link.ts` (phase 2, built) | `links.read`: `app.links.count`, `app.links.unread`. `link.fetch`: `url.domain` (only for allowed links), `app.link.redirects`, `app.link.outcome` (ok / not_allowed / redirected_off_list / too_many_redirects / http_error / timeout / network_error). Marked as failed for http_error, timeout, network_error and too_many_redirects |
| `chat {model}` (one per Bedrock attempt, `SpanKind.CLIENT`) | `callModel` in `generate-json.ts` (phase 2, built) | GenAI semantic conventions: `gen_ai.operation.name=chat`, `gen_ai.provider.name=aws.bedrock`, `gen_ai.request.model`, `gen_ai.request.max_tokens`, `gen_ai.response.id`, `gen_ai.response.finish_reasons`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`, cache token counts when present, plus `app.generation.attempt` (1 or 2). On failure: `error.type` (such as `RateLimitError`), `http.response.status_code`, `aws.request_id` |
| `generation.check` (one per reply) | `checkReply` in `generate-json.ts` (phase 2, built) | `app.generation.attempt`, `app.check.json_valid`, `app.check.outcome` (passed / failed), `app.check.issue_count`. This is separate from the `chat` span, so the time spent on the check is not counted as model time |

The tree for one draft is: `sveltekit.form_action` → `draft.generate` → `links.read` → `link.fetch` → undici HTTP span, then `chat {model}` → undici HTTP span to Bedrock, and `generation.check`, repeated for the second try.

### Metrics

Use only low-cardinality attributes. CloudWatch charges for each unique combination of dimensions, so never use draft ids, names or full URLs.

| Metric | Type | Attributes | Phase |
|---|---|---|---|
| `http.server.request.duration` | histogram, s | method, `http.route` (route id), status | 1, built |
| `http.client.request.duration` | histogram, s | `server.address`, status | 1, built (from undici) |
| `gen_ai.client.operation.duration` | histogram, s | operation, provider, model, `error.type` on failure | 2, built |
| `gen_ai.client.token.usage` | histogram, {token} | operation, provider, model, `gen_ai.token.type` (input/output) | 2, built |
| `app.draft.generations` | counter | `app.draft.kind`, `app.outcome` (success / invalid_after_retry / model_error) | 2, built |
| `app.draft.generation.retries` | counter | `app.draft.kind` | 2, built |
| `app.link.fetches` | counter | `app.link.outcome` | 2, built |
| `app.link.fetch.duration` | histogram, s | `app.link.outcome` | 2, built |

All instruments are in `src/lib/server/telemetry/instruments.ts`. The GenAI histograms use the bucket boundaries the semantic conventions recommend, because a model call can take minutes and use tens of thousands of tokens.

### Logs

- Log records go through the OTel Logs API and carry `trace_id` / `span_id`, so a CloudWatch log line leads to the full trace in S3. `logError` in `src/lib/server/telemetry/telemetry.ts` also writes to the console, so errors are still seen when telemetry is off.
- `handleError` in `src/hooks.server.ts` logs unexpected server errors and records them on the request span (phase 1, built). It does not log 404s.
- A failed Bedrock call is logged from the catch in `generate-json.ts` with its error class, HTTP status, `aws.request_id`, model and attempt (built). The issue the person sees is unchanged.

### Privacy

- Never record prompt or response content, or the service name, description or anything else a person typed. GenAI content capture stays off.
- Outgoing request spans have their query strings and fragments replaced (`src/lib/server/telemetry/redact.ts`). By default, the undici instrumentation records the whole URL and only redacts a few signing keys.
- The collector config (`otel/collector.aws.yaml`) deletes `url.query` from spans and logs as a second safeguard.

## Code layout

| Path | Purpose |
|---|---|
| `src/instrumentation.server.ts` | Starts the SDK. Loaded by SvelteKit before any other server code. |
| `src/lib/server/telemetry/config.ts` | Decides from the environment whether telemetry is on, and builds the resource attributes. |
| `src/lib/server/telemetry/sdk.ts` | Builds and starts the NodeSDK: OTLP/proto exporters for all three signals, undici instrumentation, shutdown on `sveltekit:shutdown`. |
| `src/lib/server/telemetry/telemetry.ts` | `tracer`, `withSpan`, `errorType`, `recordSpanError`, `markSpanFailed`, `logError`. |
| `src/lib/server/telemetry/instruments.ts` | Every metric, with typed `record*` functions. |
| `src/lib/server/telemetry/testing.ts` | `useTestTelemetry()`: in-memory span, metric and log exporters for tests. |
| `src/lib/server/telemetry/redact.ts` | Query-string redaction for outgoing request spans. |
| `src/hooks.server.ts` | Request duration metric and `handleError`. |
| `otel/docker-compose.yml`, `otel/collector.local.yaml` | Local collector and Jaeger. |
| `otel/collector.aws.yaml` | Collector config for AWS: S3 and CloudWatch. |
| `otel/test/` | End-to-end check of the AWS collector config against a fake S3 and CloudWatch. |
| `Dockerfile` | The frontend container image. |
| `infrastructure/cdk/` | CDK app: Fargate service, collector sidecar, telemetry bucket, CloudWatch alarms and dashboard. |
| `src/lib/telemetry/` | Browser-side helpers (phase 5 only). |

## Configuration

Telemetry is off unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set. `OTEL_SDK_DISABLED=true` turns it off even when it is. The SDK reads the process environment, not `.env`, so set these where the process is started (the ECS task definition, or the shell locally).

| Variable | Default | Notes |
|---|---|---|
| `OTEL_EXPORTER_OTLP_ENDPOINT` | unset (off) | `http://localhost:4318` for the sidecar collector |
| `OTEL_SERVICE_NAME` | `service-studio-frontend` | |
| `SERVICE_VERSION` | `dev` | Set to the git SHA at build or deploy time |
| `DEPLOYMENT_ENVIRONMENT` | `local` | e.g. `dev`, `staging`, `production` |
| `OTEL_TRACES_SAMPLER` / `OTEL_TRACES_SAMPLER_ARG` | always on | `parentbased_traceidratio` and `0.1` once traffic grows |
| `OTEL_METRIC_EXPORT_INTERVAL` | 60000 ms | |

## Progress

### Phase 1: Foundation (done)

- [x] Swap `adapter-auto` for `adapter-node@^5`
- [x] Turn on SvelteKit `experimental.tracing.server` and `experimental.instrumentation.server`
- [x] `src/instrumentation.server.ts` with NodeSDK: OTLP/proto traces, metrics and logs
- [x] undici auto-instrumentation, with query strings redacted
- [x] `hooks.server.ts`: `http.server.request.duration` metric and `handleError` logging and span errors
- [x] Telemetry flushed on `sveltekit:shutdown`
- [x] Local collector and Jaeger in `otel/`
- [x] Tests: config, redaction, `withSpan`, request metric (in-memory exporters)
- [x] Smoke-tested: the built server sent traces and metrics to a local OTLP receiver and shut down cleanly

### Phase 2: Domain spans and metrics (done)

- [x] `draft.generate` span and `app.draft.generations` / `retries` counters in `generateWorkflow`
- [x] `chat {model}` GenAI spans, with token usage and duration metrics. `ModelClient` widened to return `id`, `usage` and `stop_reason` (optional, so fakes can leave them out)
- [x] `generateJson` returns `attempts` and `outcome`, so a model failure can be told apart from a reply that never passed the check
- [x] `links.read` / `link.fetch` spans, `app.link.fetches` counter and duration. `fetch-link.ts` now gives an outcome category and redirect count, and its messages are unchanged
- [x] `generation.check` span (in place of the planned `workflow.validate`, because the check lives in `generateJson` and covers both the process and the workflow checks)
- [x] Tests with fake clients, a stubbed `fetch` and in-memory exporters: attributes, outcomes, parent/child structure, metrics, and that neither the prompt, the reply nor what the person typed is recorded
- [x] End-to-end smoke test: a real draft request with a gov.uk link and an invalid Bedrock key exported the whole span tree, metrics and the error log. The real 403 `PermissionDeniedError` appeared with its `aws.request_id`, the link's query string was redacted, and nothing the person typed was in any payload
- [ ] A test that confirms a failing exporter never breaks a request

### Phase 3: Logs

- [x] Log the Bedrock error cause (class, status, request id) in `generate-json.ts`
- [ ] Decide whether to add a structured logger (pino with `instrumentation-pino`) or keep `logError` over the OTel Logs API

### Phase 4: AWS pipeline (written, not deployed)

All of this is in `infrastructure/cdk`. See its README for settings and deployment.

- [x] `Dockerfile` for the frontend (multi-stage, pnpm, `node build` on port 3000, runs as `node`)
- [x] Bedrock access on Fargate through the task role's IAM policy, with no token or secret. The bearer token is still optional for local development, and is read from `$env/dynamic/private` instead of `$env/static/private`, so it is never baked into the build or image. Checked: a token set at build time doesn't appear in `build/`. This also means `pnpm build` and `pnpm check` no longer need a `.env`
- [x] Collector config `otel/collector.aws.yaml` for the contrib collector: every signal to S3 (`awss3`), declared metrics to CloudWatch (`awsemf` with `metric_declarations`, and a `filter` processor so undeclared metrics aren't stored as log events), logs to CloudWatch Logs. Redacts `url.query` again as a second safeguard
- [x] App sends metrics as deltas (`OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=delta`), because `awsemf` drops the first value of each cumulative counter, so a counter that only goes up once never reached CloudWatch. Found in the end-to-end test
- [x] CDK stack (`FrontendStack`):
  - **Containers:** a Fargate service with the app and a collector sidecar. The app waits for the collector to start. The collector is non-essential, so a telemetry failure doesn't take the site down
  - **Load balancer:** a public ALB (tasks stay in private subnets), dropping malformed headers, with optional HTTPS and a synth warning without it. `ORIGIN` is set from the domain or the load balancer's address
  - **Bucket:** the telemetry bucket, private, encrypted, TLS-only and kept if the stack is deleted. Objects move to Infrequent Access after 30 days and Glacier Instant Retrieval after 90, and expire after 400 days by default
  - **Permissions:** the task role can put objects under `telemetry/` only, and write to its two log groups
  - **CloudWatch:** three log groups with one month's retention; six alarms on an SNS topic, with an optional email subscription; a dashboard
  - **Network and Bedrock:** a VPC with one NAT gateway and an S3 gateway endpoint, or an existing one. The task role may call the EU inference profile, and the model only through it
- [x] 19 CDK assertion tests (`infrastructure/cdk/test`)
- [x] `otel/test/run.sh`: runs the built site and the real collector image against a fake S3 and CloudWatch, and checks that every signal reaches S3, the declared metrics and error logs reach CloudWatch, and nothing private is stored. Passing
- [ ] Deploy to the dev account (Claude Sonnet 5 must be enabled in Bedrock model access)
- [ ] Check the dashboard and alarms against real traffic, and tune the thresholds
- [ ] Athena: a Glue database and tables over `telemetry/traces` and `telemetry/logs` with partition projection, plus some saved queries (slowest drafts, failures by `error.type`, token use per day)
- [ ] Domain and ACM certificate for HTTPS on the public site
- [ ] Move link fetching to an AWS Agent Core tool, as the README recommends for a public server

### Phase 5: Browser signals (optional)

- [ ] Decide on consent: what can be sent without cookies or storage identifiers under the GOV.UK cookie policy
- [ ] Web Vitals, uncaught JS errors and journey events (draft saved, owner signed off, tech signed off, published) through a same-origin `/api/telemetry` endpoint that forwards to the collector. No AWS credentials or CORS rules are needed in the browser
- [ ] Alternative: CloudWatch RUM is less work, but its data isn't linked to the server traces

## Open decisions

1. **Hosting target.** Decided: ECS Fargate, with the collector as a sidecar in the same task.
2. **Where telemetry is stored.** Decided: S3 for every signal; CloudWatch for the alarm metrics and error logs only. No X-Ray.
3. **Sampling.** 100% while it is a prototype, then parent-based ratio sampling.
4. **Browser telemetry.** Whether to do it at all, and the consent position.

## Notes from implementation

- **OpenTelemetry JS 3.x API changes.** `SimpleSpanProcessor` and `BatchLogRecordProcessor` take an options object (`{ exporter }`), not the exporter itself. `BasicTracerProvider` is now `TracerProvider` in `@opentelemetry/sdk-trace` (which replaces `sdk-trace-base`). The `@opentelemetry/sdk-node` package no longer re-exports these.
- **No `@opentelemetry/instrumentation-http`.** adapter-node imports `node:http` as an ES module, so the http instrumentation can't patch it without an `--import` loader hook. SvelteKit's own spans cover incoming requests, and the duration metric is recorded in `hooks.server.ts` instead. One side effect: an incoming `traceparent` header isn't picked up yet. Add the loader hook if the frontend ever needs to join a trace started upstream, such as at a load balancer or in the browser.
- **Use the logs API from `@opentelemetry/api`, not `@opentelemetry/api-logs`.** In 3.x the logs API is part of `@opentelemetry/api`, and the SDK registers its logger provider there. The old `api-logs` package installs without complaint but keeps its own global, so logs written through it are silently dropped. The unit tests didn't catch this because the test helper registered on the same wrong global; the end-to-end smoke test did.
- **Anthropic SDK errors all have `name === "Error"`.** `errorType()` falls back to the class name, so `error.type` reads `RateLimitError`, `PermissionDeniedError` and so on.
- **The metrics API doesn't proxy to a provider registered later**, unlike tracing. Instruments are therefore created on first use, after `instrumentation.server.ts` has started the SDK.
- **The Bedrock token is now read when the server starts** (`$env/dynamic/private`). Before, `$env/static/private` copied it into the build, so any image would have contained it, and `pnpm build` failed without a `.env`.
- **ADOT has no S3 exporter**, so the contrib collector is used. Its image has no shell, so the sidecar can't have a container health check, and the app waits only for it to start.
- **`awsemf` drops the first value of a cumulative counter.** Metrics are sent as deltas.
