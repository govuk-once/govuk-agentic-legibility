# durable-frontend

SvelteKit UI for four interaction styles over the same Temporal-executed
workflow contract: `/web` (form-driven), `/chat` (natural-language),
`/agentic` (autonomous, profile-driven), `/voice` (speech in/out).

## Architecture

Workflow execution happens in the **Workflow Execution Engine** (FastAPI over
Temporal, docs at `<EXECUTION_ENGINE_URL>/docs`), which runs the FSM
interpreter and exposes the run lifecycle (`/api/workflows`,
`/api/executions`). Workflow definitions come from the separate **Workflow
Server** (`WORKFLOW_SERVER_URL`), which the engine itself loads definitions
from.

The browser never calls either service directly. It talks to this app's own
same-origin `/api/engine/...` routes, which front whichever executor is
active (`src/lib/server/executor/`):

| `/api/engine/...` | Engine / Workflow Server call |
|---|---|
| `GET workflows` | Workflow Server `GET /api/v1/workflows`, all pages, latest version of each (cached 60s) |
| `GET workflows/[id]` | Workflow Server `GET /api/v1/workflows/{n}` (versions) then `/{n}/{latest}`, with process refs assembled from `/api/v1/processes/{id}/{version}`. `[id]` may be the numeric id, the slug (`govuk.forms.554`), `<id>@<version>`, or a run id. |
| `POST runs` | Engine `POST /api/workflows` with the Workflow Server's numeric `workflow_id`, or the raw `definition` if there isn't one |
| `GET runs` | Engine `GET /api/executions?status_filter=Running` |
| `GET runs/[id]` / `POST runs/[id]/input` / `POST runs/[id]/cancel` | Engine `GET /api/workflows/{id}` / `.../input` / `.../cancel` |
| `GET runs/[id]/events` (SSE) | Polls engine `GET /api/workflows/{id}` and streams the diffs (`executor/events.ts`), since the engine doesn't push events |
| `GET workflows/search?q=&limit=` | Workflow search server's MCP tool (`query`, `limit`) at `WORKFLOW_SEARCH_URL/mcp`, or a local text match until that's set |
| `GET profiles` | Local evaluation fixtures under `DURABLE_POC_ROOT` |

Responses keep durable_poc's shapes (`RunStateDTO`, with `workflow_id` holding
the engine's `execution_id`), and statuses are normalised to upper-snake
(`RUNNING`, `COMPLETED`, `CANCELED`, `TIMED_OUT`, …) by `$lib/runs/status`.

Everything LLM-related, by contrast, lives **in this app**, not in
`durable_poc`, as same-origin SvelteKit routes under `src/routes/api/`:

- `/api/chat` — the `/chat` route's tool-calling agent loop (replaces
  `durable_poc/agent/api/routes/chat_ws.py`'s WebSocket).
- `/api/agentic/[workflowId]/autonomy` and `.../autonomy/resume` — the
  `/agentic` route's autonomous stepper (replaces
  `durable_poc/agent/api/routes/agentic.py`).
- `/api/web/[workflowId]/prefill` and `.../context` — `/web`'s opt-in LLM
  pre-fill suggestions.
- `/api/voice/transcribe` and `/api/voice/speak` — server-side AWS
  Transcribe Streaming / Polly for `/voice`.

The agent loop itself (`src/lib/server/agent/`) calls Bedrock by default, or
OpenRouter if `OPENROUTER_API_KEY` is set, and drives the workflow forward by
calling the executor in-process (`getExecutor()` in
`src/lib/server/executor`), so Temporal stays authoritative and this app never
mutates run state directly. This
split means **this app's own `.env`** needs the AWS/Bedrock/OpenRouter
credentials, not `durable_poc`'s — see [Environment variables](#environment-variables).

## Finding workflows

The Workflow Server lists hundreds of workflows whose ids (`govuk.forms.554`)
carry no meaning, so the frontends find them through the **workflow search
server**, an MCP server (Streamable HTTP, `<WORKFLOW_SEARCH_URL>/mcp`) whose
search tool takes `query: str, limit: int` and returns
`[{workflow_id, version, id, description}]` (`src/lib/server/workflow-search/`).

- **Agent:** `/chat` and `/voice` get a `search_workflows` tool, and the system prompt tells the agent to use it before `start_workflow`. On `/agentic` and `/agent-original` the user types a goal, and the agent searches and picks a workflow before the run starts (`POST /api/agentic/select-workflow`, `agent/select-workflow.ts`). It can only pick a workflow its searches returned. Its reason and the other matches are shown so the user can overrule it.
- **Manual:** `/web`, `/mvi` and `/mvi02` show a search box backed by `GET /api/engine/workflows/search`.

The server doesn't exist yet. Until `WORKFLOW_SEARCH_URL` is set (and always
in mock mode), a local text match over the workflow list stands in. The tool
name is discovered from `tools/list` (the tool taking `query`), unless
`WORKFLOW_SEARCH_TOOL` sets it.

## Running locally

By default this app talks to the deployed Workflow Execution Engine, so the
only thing to run is the frontend itself:

```bash
just alt-frontends-install   # first time only
just alt-frontends-dev
```

Equivalent without `just`: `pnpm install` then `pnpm dev` from this
directory.

Set `EXECUTION_ENGINE_URL` and `WORKFLOW_SERVER_URL` (see `.env.example`);
both are required unless running with `EXECUTOR=mock`.

## Working without the executor (mock mode)

To work on the UI without the engine or Workflow Server, or offline:

```bash
pnpm dev:mock
```
or using Just:
```
just alt-frontends-dev-mock
```

This sets `EXECUTOR=mock`, which makes the `/api/engine` routes and the
server-side agent tools call an in-process stand-in executor
(`src/lib/server/executor/mock.ts`) instead of the engine. Pages, `client.ts`
and `sse.ts` work the same either way.

What it does (`src/lib/server/mock-executor/`):

- **Workflows** are the real `*_schema.json` definitions, read from
  `DURABLE_POC_ROOT`, so edits there show up on the next request.
- **Runs** are executed by an in-memory TypeScript port of
  `src/interpreter.py` (same predicates, validation messages, tokens and
  transcript `[ENGINE LOG]` lines), and the SSE feed mirrors
  `agent/api/events.py:watch_run`.
- **Downstream services** (DWP, HMRC, DVLA, Post Office) return canned
  happy-path responses from `services.ts`. Edit a stub there to exercise an
  error branch; anything unstubbed returns 503 and follows the call's `catch`.
- **Resumable runs**: each `evaluation/scenarios/*/*/checkpoint.json` is
  restored as a mid-journey run on startup (stable ids, so they survive
  restarts), giving the run pickers something to show.

Differences from the real executor: `wait` states are skipped, notification
channels other than `transcript` are ignored, input timeouts longer than ~24
days never fire, and runs are lost when the dev server restarts. LLM routes
(`/chat`, `/agentic`, `/web` prefill, `/voice`) still need Bedrock/OpenRouter
or AWS credentials.

## Environment variables

Copy `.env.example` to `.env` and fill in what each route you're using needs.
All of these are server-side; none are exposed to the browser.

| Variable | Default | Used by |
|---|---|---|
| `EXECUTION_ENGINE_URL` | required (unless `EXECUTOR=mock`) | Run lifecycle, via `/api/engine` and the agent tools. |
| `WORKFLOW_SERVER_URL` | required (unless `EXECUTOR=mock`) | Workflow definitions (pickers, graph view, agent `get_workflow_definition`). |
| `DURABLE_POC_ROOT` | `../durable_poc` | `/agentic`'s profile-fixture loader, reads `evaluation/scenarios/<fixture>/conversation.json` straight off disk. Mock mode also reads workflow definitions and checkpoints from here. |
| `WORKFLOW_SEARCH_URL` | unset | Workflow search MCP server (`/mcp` is appended). Unset → local text-match stand-in. |
| `WORKFLOW_SEARCH_TOOL` | discovered | Search tool name, if discovery picks the wrong one. |
| `EXECUTOR` | `engine` | Set to `mock` for the in-process stand-in executor. `pnpm dev:mock` sets this for you. (`DURABLE_MOCK=1` still works.) |
| `BEDROCK_MODEL_ID` | `anthropic.claude-sonnet-5` | `/chat`, `/agentic`, `/web` prefill — the default LLM path (via AWS Bedrock). |
| `AWS_REGION` | `us-east-1` | Bedrock, and `/voice`'s Transcribe/Polly calls (shared AWS credential provider chain). |
| `OPENROUTER_API_KEY` | unset | Dev-only override: when set, routes `/chat`/`/agentic`/`/web` LLM turns through OpenRouter instead of Bedrock. Never set in production. |
| `OPENROUTER_MODEL_ID` | `anthropic/claude-sonnet-5` | Paired with `OPENROUTER_API_KEY`. |
| `TRANSCRIBE_LANGUAGE_CODE` | `en-GB` | `/voice`'s speech-to-text. |
| `POLLY_VOICE_ID` | `Amy` | `/voice`'s text-to-speech. |

`/voice` and Bedrock both need real AWS credentials available to the process
(the default AWS SDK credential provider chain — env vars, `~/.aws/credentials`,
an instance role, etc.) in addition to the vars above.

## Project layout

- `src/routes/{web,chat,agentic,voice}` — the four front doors' pages.
- `src/routes/api/` — this app's own backend: the chat/agentic agent loops,
  `/web` prefill, and `/voice` STT/TTS proxies (see Architecture above).
- `src/lib/api/client.ts` — browser client for `/api/engine` and this app's
  other `api/` routes.
- `src/lib/server/executor/` — the executor adapter: `engine.ts` (Workflow
  Execution Engine), `workflow-server.ts` (definitions), `mock.ts` (stand-in),
  `events.ts` (polling-to-SSE), `engine-mappers.ts` (engine → app shapes).
- `src/lib/api/sse.ts` — `EventSource` wrapper for watching a run's live
  transcript/trace events.
- `src/lib/server/agent/` — the LLM tool-calling loop shared by `/chat` and
  `/agentic` (`run-turn.ts` dispatches to `run-loop-bedrock.ts` or
  `run-loop-openrouter.ts`; `tool-defs.ts`/`tools.ts`/`agentic-tools.ts`
  define what the model can call).
- `src/lib/components/forms/` — one component per JSON-schema `kind`
  (`StringField`, `BooleanField`, `SelectOneField`, `SelectManyField`,
  `FileRefField`), dispatched by `KindField.svelte`; this is what every
  front door renders a human-input prompt as.
- `src/lib/graph/` — dagre-based layout and Svelte nodes for `/agentic`'s
  live workflow visualisation (ported from `service_studio_frontend`).
- `src/lib/audio/pcm-recorder.ts` — browser-side mic capture for `/voice`,
  using an `AudioWorklet` to produce 16kHz mono PCM16 (not `MediaRecorder`,
  since its container formats aren't ones Transcribe Streaming accepts).
- `static/gov.css`, `static/govuk-extras.css` — GOV.UK Frontend plus local
  additions, including the `ss-*` utility classes matching
  `service_studio_frontend`'s design language (cards, panels, the blue CTA).

## Other commands

```bash
just alt-frontends-check   # svelte-check, 0 errors expected
just alt-frontends-build   # production build (adapter-node)
```

Without `just`: `pnpm check`, `pnpm build`, `pnpm preview`. `pnpm test` runs
the executor adapter's unit tests (vitest).


## Deployment to AWS
See `./infrastructure` directory for the [README](infrastructure/cdk/README.md) containing instructions for deploying the alternative frontends app to AWS.

