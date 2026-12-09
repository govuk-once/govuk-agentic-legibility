# Service Studio frontend infrastructure

A CDK app that runs the Service Studio frontend publicly on ECS Fargate, with its telemetry stored in S3 and its alarms in CloudWatch. It is its own project, with its own dependencies, so install and run it from this folder.

## What it makes

- **Fargate service** behind a public Application Load Balancer, with the tasks in private subnets and no public addresses. The service is built from the `Dockerfile` at the root of `service_studio_frontend`. Each task has two containers:
  - `app`: the SvelteKit server on port 3000
  - `collector`: the OpenTelemetry Collector Contrib (`COLLECTOR_IMAGE` in `lib/frontend-stack.ts`), running `otel/collector.aws.yaml`
- **Telemetry bucket.** Every trace, metric and log is stored as gzipped OTLP JSON under `telemetry/<signal>/year=/month=/day=/hour=/`. The bucket is private, encrypted and TLS-only. Objects move to Infrequent Access after 30 days and Glacier Instant Retrieval after 90, and are deleted after `telemetryRetentionDays`. The bucket is kept if the stack is deleted.
- **CloudWatch:**
  - **Metrics:** only the metrics the alarms and dashboard use, in the `ServiceStudio/Frontend` namespace.
  - **Log groups**, each kept for a month: `/service-studio/<env>/frontend/app` holds the app's error logs, and `/service-studio/<env>/frontend/containers` holds the containers' output.
  - **Dashboard and alarms:**

  | Alarm | Goes off when |
  |---|---|
  | ModelErrors | 3 or more calls to Bedrock fail in 15 minutes |
  | InvalidDrafts | 3 or more drafts fail the schema check after the retry in an hour |
  | ServerErrors | 5 or more 500 responses in 5 minutes |
  | SlowModel | Model calls average over 2 minutes for 30 minutes |
  | LinkFetchFailures | 5 or more links time out or fail to connect in 15 minutes |
  | DailyTokenSpend | Output tokens in a day go over `dailyOutputTokenThreshold` |

  Alarms go to an SNS topic, with an email subscription if `alarmEmail` is set.
- **VPC** with one NAT gateway and an S3 gateway endpoint, unless `vpcId` is given.
- **Bedrock access through IAM, with no secret.** The task role may call the `modelId` EU inference profile, and the Claude model in any region but only through that profile. The app signs requests with the role's credentials.

## Settings

Give these with `-c name=value`.

| Setting | Default | |
|---|---|---|
| `environmentName` | `dev` | Part of the stack name and resource names, and recorded as `deployment.environment.name` |
| `serviceVersion` | `dev` | Recorded as `service.version`. Use the git commit |
| `modelId` | `eu.anthropic.claude-sonnet-5` | The inference profile the task role may call. Must match `BEDROCK_MODEL_ID` in `src/lib/server/shared/client.ts` |
| `vpcId` | new VPC | Use an existing VPC |
| `domainName`, `certificateArn` | HTTP on the load balancer's address | Both together turn on HTTPS, and `ORIGIN` becomes `https://<domainName>`. Point the domain at the load balancer yourself |
| `telemetryRetentionDays` | `400` | Days telemetry is kept in S3 |
| `dailyOutputTokenThreshold` | `2000000` | |
| `alarmEmail` | none | |

**Use HTTPS for the public site.** Without `domainName` and `certificateArn`, the site is served over plain HTTP on the load balancer's address, and `cdk synth` warns about it.

**Link fetching on a public server.** The server fetches web pages on people's behalf. It only fetches gov.uk pages and checks every redirect (`src/lib/server/shared/fetch-link.ts`), but the main README still recommends moving this to an AWS Agent Core tool before hosting publicly. Treat that as a follow-up risk now that the site is public: the task role can call Bedrock, so anything that tricked the server into reading the ECS credentials endpoint would get those rights.

## Deploy

You need AWS credentials for the account, Docker (to build the image), and the account bootstrapped for CDK. Claude Sonnet 5 must be enabled in Bedrock model access for the account.

```sh
pnpm install
pnpm cdk bootstrap                       # once per account and region
pnpm cdk deploy -c environmentName=dev -c serviceVersion=$(git rev-parse --short HEAD)
```

The `Url` output is the site's address. For a domain, point it at the load balancer and deploy with `-c domainName=... -c certificateArn=...`.

## Checks

```sh
pnpm build    # type check
pnpm test     # assertions on the synthesised template
pnpm synth
```

Without HTTPS settings, `cdk synth` warns that the public site uses plain HTTP. It also prints four `CloudFormation-Validate::E1029` warnings about `${env:...}` in the collector's environment. Those are the collector's own placeholders, not CloudFormation parameters, so they can be ignored.

To check the collector config end to end without AWS, run `pnpm build && otel/test/run.sh` from `service_studio_frontend`. It runs the built site and the real collector image against a fake S3 and CloudWatch, then checks what arrived: every signal in S3, the declared metrics and error logs in CloudWatch, and nothing private stored.

## Reading telemetry from S3

```sh
aws s3 ls s3://<TelemetryBucketName output>/telemetry/traces/year=2026/month=12/day=02/ --recursive
aws s3 cp s3://<bucket>/<key> - | gunzip | jq '.resourceSpans[].scopeSpans[].spans[] | {name, traceId, attributes}'
```

Athena tables over the bucket are not set up yet. See phase 4 in `docs/open-telemetry-plan.md`.
