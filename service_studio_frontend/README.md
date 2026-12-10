# Service Studio

Service Studio is a prototype for drafting, editing and reviewing government services as visual journey graphs that also create a canonical schema in the background. A draft can be written by an AI assistant from a short description and public links to GOV.UK information, or started from an existing GOV.UK form example. It is then edited on a visual canvas and checked before it goes on to the next review. The canonical schema is generated and updated when edited in the visual graph editor. In order to proceed to the review stages the schema must pass a validation check.

The forms route is the minimum viable product (MVP) with a simplified set of states used in the canonical schema and is being user tested. The service routes include experimental additions and more comprehensive canonical schema states to account for more complex steps in a journey.

The user testing of the MVP will inform design decisions in the more complex unified schema representation for service routes.

## Prerequisites

* Node, at the version in `.nvmrc`
* pnpm
* Access to Claude on Amazon Bedrock, only needed to generate a draft with the assistant: either AWS credentials (a profile or `aws sso login`) or a Bedrock API key. Bedrock keys made in the AWS console often expire after a few hours, so a new key may be needed for each session.
* Docker, only to build the container, see telemetry locally or deploy.

The main libraries, which `pnpm install` adds:

* `zod` writes the schema of a workflow, and every validation check of a file against the schema runs through it.
* `@xyflow/svelte` (Svelte Flow) is the canvas. It draws the boxes and lines, and handles panning, zooming, dragging and drawing lines.
* `@dagrejs/dagre` works out where each box sits when the graph is arranged.
* `@anthropic-ai/bedrock-sdk` and `@anthropic-ai/sdk` call Claude on Amazon Bedrock to write a draft. In a next iteration the draft generation will be updated to use AWS Agent Core and this may change.

## Install

```sh
pnpm install
```

Copy `.env.example` to `.env` before running the app:

```sh
cp .env.example .env
```

Both variables are read when the server starts.

* `AWS_BEARER_TOKEN_BEDROCK` is optional. When it is set, drafts are generated with that Bedrock key. When it is empty, the server signs in to Bedrock with your usual AWS credentials instead, such as an AWS profile or `aws sso login`. Without either, the examples and saved drafts still work, but drafts can't be generated.
* `AWS_REGION` is required. It is the Bedrock region, and `.env.example` sets it to `eu-west-2`.

When hosted on Fargate there is no key: the task's IAM role is allowed to call the model.

`WORKFLOW_SERVER_URL` is read when the app runs, not when it is built, so the app starts without it. It is the base address of the workflow server, and Publish needs it: the owner review page posts the form to this app's `/api/publish`, which sends each process to `PUT /api/v1/processes/{process_id}/{version}` and then the manifest to `PUT /api/v1/workflows/{workflow_id}/{version}`, each as a multipart file upload in a part called `file`. The address stays on the server and is never sent to the browser. Put the real address in `.env`, which git ignores, and never in `.env.example`.

## Run

```sh
pnpm run dev
```

Open the local address shown in the terminal.

## Checks

```sh
pnpm lint
pnpm run check
pnpm test
```

* `pnpm format` lays the code out in one style with Prettier, using the settings in `.prettierrc`. Run it before committing.
* `pnpm lint` checks that the code has been formatted, then runs ESLint with the TypeScript and Svelte rules in `eslint.config.js`. It also stops relative imports: files in `src/lib` are imported through `$lib`, such as `$lib/schema/workflow/validate`. The only relative import allowed is `./$types` in a route file.
* `pnpm run check` runs the type and Svelte checks.
* `pnpm test` runs Vitest: `src/lib/tests/folder-boundaries.test.ts`, described under Shared parts below, the telemetry tests in `src/lib/server/telemetry/`, and the tests for drafting and link reading in `src/lib/server/shared/`.

## Routes

### Starting

* `/` opens the start page, `/onboard`. Start a new form or a new service from here, or open a saved draft from Your drafts.
* `/onboard/form/method` asks how to draft the form: with the assistant, or from an existing GOV.UK form. Starting with a blank graph is not available yet.
* `/onboard/form/details` takes a name, a description and links, and generates a first draft.
* `/onboard/form/draft` shows the draft, with how many steps and branches it has. It also shows any errors from generation, and suggests running it again if the draft fails validation. Edit opens it in the editor.
* `/onboard/form/examples` lists the example forms. Choose one to open it in the editor.
* `/onboard/service/method`, `/onboard/service/details`, `/onboard/service/draft` and `/onboard/service/examples` do the same for a service. Drafting a service is experimental.

### Editing and reviewing

Forms and services share these pages.

* `/edit` is the editor for the draft open in this browser tab.
* `/edit/[slug]` is the editor for one example. The slug is the name of the example's folder, so a form and a service cannot share one.

After editing, a form or service goes to its owner to review and sign off. The technical side is set up before that, in the developer view of the editor. The owner and the developer would be different people working at different times. For now drafts are kept in the browser, so the whole order is tried on one computer.

* `/edit?view=developer` opens the editor in its developer view.
* `/owner-review` is the owner review, on one page. It shows how many states were added, changed and removed since the example the form started from, whether the workflow settings changed, and the version it will be published as. It takes the owner's name, department, team and email, and optional context for the agent, which are written into the workflow manifest. Sign off and publish is on the same page.
* `/owner-review/published` confirms the form or service is published. Publishing sends the workflow to the workflow server and deletes the draft. Start a new journey goes back to the start page.

The editor and the owner review both work on the saved draft that is open in the browser tab, described under Saved drafts below. The owner review says there is nothing to review when no draft is open, or when the draft has not been sent to review.

## Using the editor

The canvas is on the left, with a rail of numbered steps on the right. Selecting a step opens its card between them.

* **Adding shapes.** Drag a Question, Message, Decision, Start or End from the palette onto the canvas. A question or a message is added to the form straight away. A decision, start or end is drawn dotted until it is joined up, and then becomes part of the form.
* **Drawing lines.** Drag from the dot on the edge of a shape to another shape. Letting go on empty canvas adds a new question there, already joined. A second line from a step puts a decision after it.
* **Editing.** Selecting a node on the canvas, or its number in the rail, opens its card. A question or a message has its words and title. A decision names each way out by the answer that leads to it, with where it goes. A developer state, such as the assign that saves a repeated answer, is shown but cannot be edited in this view. Its values are set in the developer view.
* **Developer view.** A developer sets the workflow settings here, connects API calls to Flex endpoints, and sets the values of API calls, assigns and waits. The endpoints are made up examples until the real Flex list is ready.
* **Moving and removing.** The arrows beside a selected step move it up or down the journey, and the graph is arranged again to match. Removing takes out only what was chosen. Nothing is joined up for you, so the pieces left over show what still needs joining.
* **Where boxes sit.** The graph is arranged when it is opened, after a move, and when Tidy graph is ticked. While Tidy graph stays ticked it is also arranged after every change. Otherwise every box keeps its place, and a new shape stays where it was drawn.
* **Problems.** The bar under the canvas counts the errors and warnings as the form changes. Show problems lists them, with a picture of how to fix each one, and Go to highlights its box on the canvas.
* **Save draft** saves the form as it is, errors and all, so it can be opened again later.
* **Send to review** is refused while there are errors or warnings. A form with neither is saved and goes on to the owner review.

## Saved drafts

A form can be saved part way through and opened again later, in the editor or in the owner review. Drafts are kept in the browser's local storage for now, so they stay on one computer and in one browser.

* **Saving.** In the editor a draft can be saved with errors and warnings, because a draft is a way to stop part way through or to ask for help. In the owner review, Save draft runs the same check as Sign off and publish, and saves nothing until every field passes. Sending a form to review also saves the draft.
* **What a draft holds.** The form, its name, the stage it was left at, its number of steps, when it was saved, where boxes were dragged to on the canvas, and the example it was started from, if any. Shapes placed on the canvas but not joined up, and context added for the agent on a step, are not saved.
* **Opening a draft.** The start page lists every draft under Your drafts, newest first, with a tag for its stage. Choosing one opens it at the stage it was left at. The browser tab remembers which draft is open, in session storage, so the editor and the owner review open the same one without it being picked again.
* **Moving between stages.** In the progress banner, completed stages link back to their page. Stages not reached yet are not links, so a check cannot be skipped. Going back does not save anything. Owner details already typed are still there when a person returns to the owner review with the browser's back button.
* **Publishing.** Publish sets the state in the manifest to `live` and posts the workflow to `/api/publish`, which sends each process and then the manifest to the workflow server. Once the workflow server has taken it, the draft is deleted, because a published form is no longer a draft. If publishing fails, the draft is kept and the reason is shown. The browser side is in `src/lib/publishing/publish-workflow.ts`, and the server side is in `src/routes/api/publish/+server.ts` and `src/lib/server/shared/workflow-server.ts`.

The files:

* `src/lib/drafts/draft-store.ts` holds the four actions, `saveDraft`, `openDraft`, `listDrafts` and `deleteDraft`, and remembers the open draft. Each action returns a promise, as if a server answered, and matches one call to a file store such as Amazon S3: PutObject, GetObject, ListObjectsV2 and DeleteObject. When drafts move to a server, only the code inside of these four functions needs to change.
* `src/lib/drafts/describe-draft.ts` writes the stage tags and how long ago a draft was edited.
* `src/lib/editor/review-draft.ts` opens the draft for the owner review, with the full schema check, and saves its changes back.
* `src/lib/components/editor/SaveDraftButton.svelte` is the Save draft button used on every page.
* `src/lib/editor/stage-links.ts` lists where each banner stage links back to.

## Shared parts, forms and services

Forms and services use the same schema, editor and owner review. Each has its own onboarding pages and prompt.

Shared by both:

* `src/lib/editor/`, the checks and rules of the editor, and opening and saving a draft in the owner review
* `src/routes/edit/` and `src/routes/owner-review/`, the pages of the editor and the owner review
* `src/lib/schema/workflow/`, the schema and every change the editors make to a journey
* `src/lib/process-graph/` and `src/lib/graph-kit/`, turning a process into a graph, the sizes of its shapes and the layout
* `src/lib/components/`, every Svelte component that is not a page
* `src/lib/server/shared/`, reading links, asking the model and wrapping its reply into a workflow
* `src/lib/drafts/`, the saved drafts, and why a draft could not be opened
* `src/lib/modules/` and `src/lib/hints/`, the question modules and the hints placed on the canvas
* `src/lib/examples/`, the example forms and services
* `src/lib/publishing/`, what changed in a workflow, the version it is published as, and publishing it

Forms only:

* `src/lib/server/onboard-form/`, `src/routes/onboard/form/`

Services only:

* `src/lib/server/onboard-service/`, `src/routes/onboard/service/`

A test, `src/lib/tests/folder-boundaries.test.ts`, fails if a shared file imports from the form or service onboarding, or if one of the two imports from the other. So either can be removed without breaking the rest.

## Validation

The journey is checked all the time while it is edited, and the problems are listed in the problems bar under the canvas, but they never stop the editing itself. A person can leave steps unjoined and come back to them, and nothing is joined up automatically. The full check has to pass only when the form leaves the editor. This gives a person who is new to the tool room to build a journey without being stopped part way through. It may change once people are more familiar with the interface.

* **The shape of a file.** The Zod schemas in `src/lib/schema/workflow/` describe every key of a workflow manifest, a process and each kind of state. `process.ts` and `workflow.ts` are the top of each.
* **Checks across a whole file.** `src/lib/schema/workflow/validate.ts` checks what one state cannot see on its own: that every route leads to a state that exists, that the start exists, that a process has an end, and that the manifest and its processes agree. `parseProcess` and `parseWorkflow` run the schema and these checks together.
* **Loading the examples.** `src/lib/examples/workflows.ts` checks every example as it is loaded. An example that fails is still listed, with its problems in place of the open button.
* **A draft from the model.** `src/lib/server/shared/generate-workflow.ts` checks the reply as a process, then wraps it and checks the whole workflow. A form is also refused if it has a state a form cannot have, such as an API call or invoke state (`src/lib/server/onboard-form/build-form.ts`). Any problems are sent back to the model once to be corrected (`src/lib/server/shared/generate-json.ts`). As more user testing occurs more states may be allowed in the forms MVP validation process. However, currently it is limited to input, output, end and choice. An existing GOV.UK form example can also contain an assign state but it is not autogenerated for now.
* **Opening a saved draft.** `src/lib/drafts/draft-store.ts` checks only that a stored draft is shaped like a draft, because a draft can be saved while the journey is unfinished. The editor opens it as it is. The owner review checks it against the full schema when it opens (`src/lib/editor/review-draft.ts`).
* **While editing.** A step may have nothing after it, a decision may have a way out that leads nowhere, and pieces may be loose. The editor holds a journey in a looser shape for this, in `src/lib/schema/frontend/working-process.ts`. After every change, `journeyErrors` in `validate.ts` lists what must be fixed, in plain words, naming each step as the editor does, and `journeyWarnings` lists placeholder text still to replace. Placeholders that a later review fills in, such as the owner and contact, are not listed. The editor shows both lists in the problems bar, `src/lib/components/editor/ProblemsDrawer.svelte`, with the words for each problem in `src/lib/schema/frontend/journey-problems.ts`.
* **Before the owner review.** Send to review is refused while there are any errors or warnings, from the checks above and from the checks on developer steps in `src/lib/editor/developer-checks.ts`. Every process of the workflow is checked. The owner review then runs the full schema check when it opens the draft.
* **In the developer view.** What is typed is checked before it is written into the draft: the workflow settings in `src/lib/schema/frontend/workflow-settings.ts`, and the values of each developer step in `src/lib/editor/step-values/`. An API call with no endpoint, or a body field still waiting for a value, is a warning.
* **At owner review.** `ownerDetailsProblems` in `src/lib/schema/frontend/owner-details.ts` checks the owner's details before they are written into the manifest. The names, department, team and email are required, and the email must be a valid address.

## Generating a draft

The details page posts a name, a description and links to the draft page's form action. On the server:

1. The page behind each link is read, if it is on GOV.UK (`src/lib/server/shared/read-links.ts`, `src/lib/server/shared/fetch-link.ts`, `src/lib/server/shared/allowed-link-domains.ts`).
2. The AI model is asked for one process, with the prompt for that route. The form prompt is `src/lib/server/onboard-form/system-prompt.ts` and the service prompt is `src/lib/server/onboard-service/system-prompt.ts`. Each ends with the JSON Schema of a process, made from the Zod schema, because Bedrock does not enforce the shape of the reply for this model. This will be updated to use Agent Core tool calls to improve this in a later version before deployment.
3. The process is wrapped into a workflow with placeholders for what the model is not asked for, such as the owner, contact and executor settings (`src/lib/server/shared/build-draft-workflow.ts`). A form keeps its name as the manifest description, and the description typed on the details page in the manifest metadata.

Choosing Edit saves the generated form or service as a new draft and opens it in the editor (`src/lib/editor/new-draft.ts`).

## Project layout

```
src/
  lib/
    schema/workflow/   the schema, the checks, and the changes made to a journey
    process-graph/     turning a process into a graph, unjoined shapes and lists of steps
    graph-kit/         the sizes of the shapes and the layout
    components/        the Svelte components, in folders:
      editor/          the editor page, its workspace, side panel, problems bar and buttons
      edit-cards/      the cards a step or a decision is edited in
      developer/       the developer view and its panels
      graph/           the canvas, and the shapes and hints drawn on it
      modules/         the palette above the canvas, module borders, icons and notes
      onboarding/      the pages for starting a form or service
      review/          the parts of the owner review
      layout/          the page header, the progress banner and the page for a draft that cannot open
    editor/            the checks and rules of the editor, and the owner review's draft
    drafts/            the saved drafts store, the words used to list them, and why one could not be opened
    publishing/        what changed in a workflow, the version it is published as, and publishing it
    modules/           the question modules, what the palette lists, and where module borders go
    hints/             the hints shown beside steps on the canvas, and where they go
    server/            onboarding on the server: shared, form and service
    server/telemetry/  OpenTelemetry setup, helpers, metrics and test helpers
    examples/          the example forms and services, as JSON files
    tests/             the folder boundaries test
  routes/              the pages, as listed above
  hooks.server.ts      request duration and unexpected error logging
  instrumentation.server.ts  starts OpenTelemetry before other server code
static/                gov.css and govuk-extras.css
otel/                  collector configs (local and AWS), a local Jaeger stack, and an end-to-end collector test
infrastructure/cdk/    the AWS CDK app that deploys the site to ECS Fargate, a separate pnpm project
docs/                  the OpenTelemetry plan
Dockerfile             the production image
agent-resources/       briefs, notes and chat exports used while building, not needed to run the app
```

## Next steps

* Connect the Flex connections to mock APIs, in place of `src/lib/editor/placeholder-endpoints.ts`, and make search and filters work.
* Check that every saved answer a step reads, such as a body value, is saved by some step in the form.
* Only allow Publish when the validation check passes.
* Move saved drafts to a server, with Amazon S3 behind it. Only the inside of the four actions in `src/lib/drafts/draft-store.ts` should need to change.
* Move link reading to an AWS Agent Core tool, as described under Fetching links on the server.
* Give the public site a domain and certificate so it is served over HTTPS (see `infrastructure/cdk/README.md`).
* Telemetry follow-ups, such as Athena tables over the S3 bucket, are listed in `docs/open-telemetry-plan.md`.


## Telemetry

The server sends traces, metrics and logs with OpenTelemetry. In AWS a collector running beside the site stores them all in S3, and sends the metrics the alarms need and the error logs to CloudWatch. The full plan, and what is built so far, is in `docs/open-telemetry-plan.md`.

Nothing is sent unless `OTEL_EXPORTER_OTLP_ENDPOINT` is set. The SDK reads the process environment and not `.env`, so set it in the shell. To see telemetry locally:

```sh
docker compose -f otel/docker-compose.yml up
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 pnpm run dev
```

Traces show in Jaeger at http://localhost:16686. The collector prints metrics and logs.

* `src/instrumentation.server.ts` starts the SDK. SvelteKit loads it before any other server code.
* `src/lib/server/telemetry/` holds the SDK setup, the span and log helpers (`telemetry.ts`), every metric (`instruments.ts`), the redaction of query strings from outgoing requests, and `useTestTelemetry` for tests.
* Each draft asked for at onboarding is one `draft.generate` span, holding a `link.fetch` span for each link, a `chat` span for each call to the model with the tokens it used, and a `generation.check` span for each reply. A failed call to Bedrock is logged with its cause and AWS request id.
* `src/hooks.server.ts` records the duration of every request and logs unexpected errors.
* Optional variables: `OTEL_SERVICE_NAME` (default `service-studio-frontend`), `SERVICE_VERSION` (default `dev`), `DEPLOYMENT_ENVIRONMENT` (default `local`), and any standard `OTEL_*` variable, such as `OTEL_TRACES_SAMPLER`.

Never put what a person typed, the prompt or the model's reply in a span, metric or log.

## Run in a container

The `Dockerfile` builds the site for ECS Fargate. Nothing secret is built into the image, so give the settings when the container starts. On Fargate the task role gives access to Bedrock. Locally, pass a key:

```sh
docker build -t service-studio-frontend .
docker run -p 3000:3000 -e ORIGIN=http://localhost:3000 -e AWS_REGION=eu-west-2 -e AWS_BEARER_TOKEN_BEDROCK=... service-studio-frontend
```

`ORIGIN` must be the address people use to reach the site, or SvelteKit refuses form posts. In AWS the collector runs beside the site in the same task, with the config in `otel/collector.aws.yaml`. `infrastructure/cdk` deploys both. See its README.

## Fetching links on the server

At onboarding, when a draft is generated, the server reads the page behind each link before it asks the model. It only does this from an approved list of URLs. However, code that fetches web pages on a server can be misused to reach places it should not, even with the list of allowed sites, the check on every redirect and the time limit in place. `infrastructure/cdk` now deploys the site publicly, so this is an open risk: the server's task role can call Bedrock, and anything that tricked the server into reading the ECS credentials address would get those rights. The link reading will move to an AWS Agent Core tool call or a similar AWS feature, which are more secure and reduce these vulnerabilities. Until then, keep the public deployment to testing.

The link reading is in these files:

* `src/lib/server/shared/fetch-link.ts` is the only place the server fetches a web page, in `fetchLinkText`. It checks every redirect and stops after a time limit. This is the call to replace with an agent tool call.
* `src/lib/server/shared/allowed-link-domains.ts` holds the list of allowed sites and `isAllowedLink`, which checks a link against it.
* `src/lib/server/shared/read-links.ts` reads each link through `fetchLinkText` in `readLinks`, and gathers the text for the prompt.
* `src/lib/server/shared/generate-workflow.ts` calls `readLinks` before it asks the model. Both form and service onboarding go through it, so this is where an agent call would plug in.

## Authors and Support

This project was made by Alex and Jen at Considerate Digital. If you need support please [contact us](https://considerate.digital).
