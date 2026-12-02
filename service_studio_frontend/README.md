# Service Studio

Service Studio is a prototype for drafting, editing and reviewing government services as visual journey graphs that also create a canonical schema in the background. A draft can be written by an AI assistant from a short description and public links to GOV.UK information, or started from an existing GOV.UK form example. It is then edited on a visual canvas and checked before it goes on to the next review. The canonical schema is generated and updated when edited in the visual graph editor. In order to proceed to the review stages the schema must pass a validation check.

The forms route is the minimum viable product (MVP) with a simplified set of states used in the canonical schema and is being user tested. The service routes include experimental additions and more comprehensive canonical schema states to account for more complex steps in a journey.

The user testing of the MVP will inform design decisions in the more complex unified schema representation for service routes.

## Prerequisites

* A current version of Node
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

* `pnpm lint` runs ESLint with the TypeScript and Svelte rules in `eslint.config.js`. It also stops relative imports: files in `src/lib` are imported through `$lib`, such as `$lib/schema/workflow/validate`. The only relative import allowed is `./$types` in a route file.
* `pnpm run check` runs the type and Svelte checks.
* `pnpm test` runs Vitest: `src/lib/tests/folder-boundaries.test.ts`, described under Shared parts below, the telemetry tests in `src/lib/server/telemetry/`, and the tests for drafting and link reading in `src/lib/server/shared/`.

## Routes

### Forms

* `/` opens the start page, `/onboard`. Start a new form from here, or open a saved draft from Your drafts. Starting a new service is inactive for now. However, the routes can be reached by manually typing the local urls.
* `/onboard/form/method` asks how to draft the form: with the assistant, or from an existing GOV.UK form. Starting with a blank graph is not available yet.
* `/onboard/form/details` takes a name, a description and links, and generates a first draft.
* `/onboard/form/draft` shows the draft, with how many steps and branches it has. It also shows any errors from generation, and suggests running it again if the draft fails validation. Edit opens it in the form editor.
* `/edit-form` lists the example forms. Choose one to open it.
* `/edit-form/[slug]` is the form editor for one example form.
* `/edit-form/draft` is the form editor for the draft open in this browser tab.

After editing, a form goes through three stages: the owner review, the technical review, then sign off. The owner adds their details first, a developer then sets up the technical side, and the owner comes back to sign off. The owner and the developer would be different people working at different times. For now drafts are kept in the browser, so the whole order is tried on one computer.

* `/owner-review/form` is the owner review, in three steps with an address each, so the back button works and a step can be linked to:
  * `/owner-review/form` takes the owner's name, department and email, and optional context for the agent. These are written into the workflow manifest.
  * `/owner-review/form/review` shows the technical review, the validation checks and the citizen journey. Before the technical review it shows the review as not finished and continues to it. Afterwards the banner shows Sign off, and the page continues to sign off. The technical review counts as finished when every API call is connected and every developer step holds the time a technical review was sent. The validation checks shown are examples. The "Show example problems" tick box shows what the page would look like if a form reached the reviews with problems. A form cannot do that yet, because Send to review needs the full check to pass, and whether it should be allowed is still to be decided.
  * `/owner-review/form/sign-off` lists what must be done before publishing. Each item turns green when its part of the review is done.
* `/tech-review/form` is the technical review. A developer sets up the technical side of the form in four steps, each with its own address:
  * `/tech-review/form` sets the workflow settings: how long one run may last, and the time limit and tries every API call uses unless it sets its own. These are written into the workflow manifest.
  * `/tech-review/form/flex` lists the API call steps and whether each is connected to a Flex endpoint. `/tech-review/form/flex/[step]` finds an endpoint for one step and writes its method, service, url and body fields into the step. The endpoints are made up examples and the connect process mocked until the real Flex list is ready, and search and filters are inactive.
  * `/tech-review/form/step-values` lists the developer steps (API calls, assign steps and waits). Each opens a panel where its values are checked and changed, then marked as checked, or closed with Cancel. Which steps are checked is saved with the draft.
  * `/tech-review/form/review` sums up the review. Send for sign off writes the time it was sent into each developer step, as `tech_review_checked_at` in its metadata, and goes back to the owner review.
* `/owner-review/form/published` confirms the form is published. Publishing deletes the draft but does not send the form anywhere yet. Start a new journey goes back to the start page.

The editor and the reviews all work on the saved draft that is open in the browser tab, described under Saved drafts below. Review pages opened without one say there is nothing to review.

### Services, experimental

* `/onboard/service/method`, `/onboard/service/details` and `/onboard/service/draft` draft a service in the same way as a form.
* `/edit-service` and `/edit-service/[slug]` open an example service, and `/edit-service/draft` opens a generated one.

## Using the form editor

The canvas is on the left and a panel of ordered steps is on the right.

* **Adding shapes.** Drag a Question, Message, Decision, Start or End from the palette onto the canvas. A question or a message is added to the form straight away. A decision, start or end is drawn dotted until it is joined up, and then becomes part of the form.
* **Drawing lines.** Drag from the dot on the edge of a shape to another shape. Letting go on empty canvas adds a new question there, already joined. A second line from a step puts a decision after it.
* **Editing.** Selecting a node on the canvas or 'edit' in a numbered step in the panel, opens its card in the panel. A question or a message has its words, title, description and hint. A decision names each way out by the answer that leads to it, with where it goes. A developer state, such as the assign that saves a repeated answer, is shown but cannot be edited in this view. Its values are set in the technical review.
* **Moving and removing.** The arrows on a card in the list move a step up or down the journey, and the graph is arranged again to match. Removing takes out only what was chosen. Nothing is joined up for you, so the pieces left over show what still needs joining.
* **Where boxes sit.** The graph is arranged when it is opened, when developer states are shown or hidden, and after a move. Otherwise every box keeps its place, and a new shape stays where it was drawn.
* **Problems.** The bar under the canvas counts the errors and warnings as the form changes. Show problems lists them, with a picture of how to fix each one, and Go to highlights its box on the canvas.
* **Save draft** saves the form as it is, errors and all, so it can be opened again later.
* **Send to review** is refused while there are errors. Warnings do not stop it. A form with no errors is saved and goes on to the owner review.

## Saved drafts

A form can be saved part way through and opened again later, in the editor or in either review. Drafts are kept in the browser's local storage for now, so they stay on one computer and in one browser.

* **Saving.** In the editor a draft can be saved with errors and warnings, because a draft is a way to stop part way through or to ask for help. On the owner details and workflow settings pages, Save draft runs the same check as Continue and saves nothing until every field passes, because the reviews only open a form that matches the schema. Sending a form to review, and each change made in the technical review, also saves the draft.
* **What a draft holds.** The form, its name, the stage it was left at, its number of steps, when it was saved, where boxes were dragged to on the canvas, and how far the reviews have got: which developer steps are checked, and whether the owner has read the journey. Shapes placed on the canvas but not joined up, and context added for the agent, are not saved.
* **Opening a draft.** The start page lists every draft under Your drafts, newest first, with a tag for its stage. Choosing one opens it at the stage it was left at. The browser tab remembers which draft is open, in session storage, so the editor and the reviews all open the same one without it being picked again.
* **Moving between stages.** In the progress banner, completed stages link back to their page. Stages not reached yet are not links, so a check cannot be skipped. Going back does not save anything.
* **Publishing.** Publish deletes the draft, because a published form is no longer a draft.

The files:

* `src/lib/drafts/draft-store.ts` holds the four actions, `saveDraft`, `openDraft`, `listDrafts` and `deleteDraft`, and remembers the open draft. Each action returns a promise, as if a server answered, and matches one call to a file store such as Amazon S3: PutObject, GetObject, ListObjectsV2 and DeleteObject. When drafts move to a server, only the code inside of these four functions needs to change.
* `src/lib/drafts/describe-draft.ts` writes the stage tags and how long ago a draft was edited.
* `src/lib/form-editor/review-draft.ts` opens the draft for the reviews, with the full schema check, and saves their changes back.
* `src/lib/form-editor/components/SaveDraftButton.svelte` is the Save draft button used on every page.
* `src/lib/form-editor/form-stage-links.ts` lists where each banner stage links back to on the form pages.

## Shared parts, forms and services

Forms and services use the same schema, canvas and onboarding code, and each has its own editor and routes. Either can run without the other and therefore can be deleted after user testing or merged if more applicable further down the design iteration process.

Shared by both:

* `src/lib/schema/workflow/`, the schema and every change the editors make to a journey
* `src/lib/process-graph/` and `src/lib/graph-kit/`, the canvas, the shapes and the layout
* `src/lib/components/`, the page header, progress bar and onboarding pages
* `src/lib/server/shared/`, reading links, asking the model and wrapping its reply into a workflow
* `src/lib/drafts/`, the saved drafts, and the result of opening a draft that both editors share
* `src/lib/modules/` and `src/lib/hints/`, the question modules and the hints drawn on the canvas
* `src/lib/examples/`, the example forms and services

Forms only:

* `src/lib/form-editor/`, `src/lib/server/onboard-form/`
* `src/routes/edit-form/`, `src/routes/onboard/form/`, `src/routes/tech-review/form/`, `src/routes/owner-review/form/`

Services only:

* `src/lib/service-editor/`, `src/lib/server/onboard-service/`
* `src/routes/edit-service/`, `src/routes/onboard/service/`

A generated service draft is handed to the service editor in the browser tab's session storage, by `src/lib/service-editor/draft-store.ts`. It is not a saved draft and cannot be opened again later. Moving the service editor onto the saved drafts waits for the service routes to get the forms design.

A test, `src/lib/tests/folder-boundaries.test.ts`, keeps these apart. It fails if a form file imports from a service file, or the other way round, or if a shared file imports from either. So the services can be removed without breaking forms, and forms can be user tested while the services stay experimental.

## Validation

The journey is checked all the time while it is edited, and the problems are listed in the problems bar under the canvas, but they never stop the editing itself. A person can leave steps unjoined and come back to them, and nothing is joined up automatically. The full check has to pass only when the form leaves the editor. This gives a person who is new to the tool room to build a journey without being stopped part way through. It may change once people are more familiar with the interface.

* **The shape of a file.** The Zod schemas in `src/lib/schema/workflow/` describe every key of a workflow manifest, a process and each kind of state. `process.ts` and `workflow.ts` are the top of each.
* **Checks across a whole file.** `src/lib/schema/workflow/validate.ts` checks what one state cannot see on its own: that every route leads to a state that exists, that the start exists, that a process has an end, and that the manifest and its processes agree. `parseProcess` and `parseWorkflow` run the schema and these checks together.
* **Loading the examples.** `src/lib/examples/workflows.ts` checks every example as it is loaded. An example that fails is still listed, with its problems in place of the open button.
* **A draft from the model.** `src/lib/server/shared/generate-workflow.ts` checks the reply as a process, then wraps it and checks the whole workflow. A form is also refused if it has a state a form cannot have, such as an API call or invoke state (`src/lib/server/onboard-form/build-form.ts`). Any problems are sent back to the model once to be corrected (`src/lib/server/shared/generate-json.ts`). As more user testing occurs more states may be allowed in the forms MVP validation process. However, currently it is limited to input, output, end and choice. An existing GOV.UK form example can also contain an assign state but it is not autogenerated for now.
* **Opening a saved draft.** `src/lib/drafts/draft-store.ts` checks only that a stored draft is shaped like a draft, because a draft can be saved while the journey is unfinished. The editor opens it as it is. The reviews check its form against the full schema when they open it (`src/lib/form-editor/review-draft.ts`), and the form editor's examples are checked to be a single process (`src/lib/form-editor/schema/form-states.ts`).
* **While editing.** A step may have nothing after it, a decision may have a way out that leads nowhere, and pieces may be loose. The editor holds a journey in a looser shape for this, in `src/lib/schema/frontend/working-process.ts`. After every change, `journeyErrors` in `validate.ts` lists what must be fixed, in plain words, naming each step as the editor does, and `journeyWarnings` lists placeholder text still to replace. Placeholders that a later review fills in, such as the owner and contact, are not listed. The form editor shows both lists in the problems bar, `src/lib/form-editor/components/ProblemsDrawer.svelte`, with the words for each problem in `src/lib/schema/frontend/journey-problems.ts`.
* **Before the reviews.** Send to review is refused while `journeyErrors` lists any errors. Warnings do not stop it. `checkBeforeProceeding` in `validate.ts` runs the same check across every process of a workflow and then the full schema check. Nothing calls it yet. It is kept for the Publish step and for the service editor, where a workflow has more than one process.
* **At tech review.** Each step of the technical review checks what is typed before it is written into the form: the workflow settings in `src/lib/schema/frontend/workflow-settings.ts`, and the values of each developer step in `src/lib/form-editor/step-values/`. A body field still holding the placeholder a connected endpoint left for it stops the step being marked as checked.
* **At owner review.** `ownerDetailsProblems` in `src/lib/schema/frontend/owner-details.ts` checks the owner's details before they are written into the manifest. The names, department and email are required, and the email must be a valid address.

## Generating a draft

The details page posts a name, a description and links to the draft page's form action. On the server:

1. The page behind each link is read, if it is on GOV.UK (`src/lib/server/shared/read-links.ts`, `src/lib/server/shared/fetch-link.ts`, `src/lib/server/shared/allowed-link-domains.ts`).
2. The AI model is asked for one process, with the prompt for that route. The form prompt is `src/lib/server/onboard-form/system-prompt.ts` and the service prompt is `src/lib/server/onboard-service/system-prompt.ts`. Each ends with the JSON Schema of a process, made from the Zod schema, because Bedrock does not enforce the shape of the reply for this model. This will be updated to use Agent Core tool calls to improve this in a later version before deployment.
3. The process is wrapped into a workflow with placeholders for what the model is not asked for, such as the owner, contact and executor settings (`src/lib/server/shared/build-draft-workflow.ts`). A form keeps its name as the manifest description, and the description typed on the details page in the manifest metadata.

Choosing Edit saves the generated form as a new draft and opens it in the form editor.

## Project layout

```
src/
  lib/
    schema/workflow/   the schema, the checks, and the changes made to a journey
    process-graph/     the shared canvas, unjoined shapes, layout and lists of steps
    graph-kit/         the box, diamond and dot shapes, their sizes and the layout
    components/        shared page parts and onboarding pages
    form-editor/       the form editor, and the reviews' draft and save parts
    drafts/            the saved drafts store, the words used to list them, and the result of opening a draft
    modules/           the question modules, the palette above the canvas, and module borders
    hints/             the hints drawn beside steps on the canvas
    service-editor/    the service editor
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

* Connect the Flex connections to mock APIs, in place of `src/lib/form-editor/placeholder-endpoints.ts`, and make search and filters work.
* Check that every saved answer a step reads, such as a body value, is saved by some step in the form.
* Make Publish save the form as its two files, the manifest and the process. This will later be replaced by sending it to the workflow server. It will only be allowed when the validation check passes.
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
