#!/usr/bin/env bash
# Checks the AWS collector config end to end without an AWS account: the built site sends telemetry to the real
# collector image running otel/collector.aws.yaml, which sends it to a fake S3 and CloudWatch, and check.py looks at
# what arrived. It needs Docker, Node, Python 3 with PyYAML, and ports 3999, 4318, 4566 and 13133 free.
#
#   pnpm build && otel/test/run.sh
#
# The draft request uses a fake Bedrock token, so the call to the model fails with a 403, which is logged. That is
# expected, and is what puts an error log in CloudWatch.
set -euo pipefail

cd "$(dirname "$0")/../.."
COLLECTOR_IMAGE=$(grep -oE 'otel/opentelemetry-collector-contrib:[0-9.]+' infrastructure/cdk/lib/frontend-stack.ts)
WORK=$(mktemp -d)
trap 'docker stop -t 5 ss-otel-collector >/dev/null 2>&1 || true; kill $(jobs -p) 2>/dev/null || true; rm -rf "$WORK"' EXIT

python3 otel/test/test-config.py otel/collector.aws.yaml "$WORK/collector.yaml"
node otel/test/fake-aws.mjs "$WORK/aws" > "$WORK/fake-aws.log" 2>&1 &

docker run -d --rm --name ss-otel-collector --network host \
	-e AWS_ACCESS_KEY_ID=test -e AWS_SECRET_ACCESS_KEY=test -e AWS_REGION=eu-west-2 \
	-e TELEMETRY_BUCKET=telemetry-bucket -e METRICS_LOG_GROUP=/test/metrics -e APP_LOG_GROUP=/test/app \
	-e COLLECTOR_CONFIG="$(cat "$WORK/collector.yaml")" \
	"$COLLECTOR_IMAGE" --config=env:COLLECTOR_CONFIG > /dev/null
until curl -sf localhost:13133 > /dev/null; do sleep 0.5; done

# The same telemetry settings the stack gives the site on Fargate, with shorter export intervals.
PORT=3999 ORIGIN=http://localhost:3999 AWS_BEARER_TOKEN_BEDROCK=test AWS_REGION=eu-west-2 \
	OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE=delta \
	OTEL_METRIC_EXPORT_INTERVAL=1000 OTEL_BSP_SCHEDULE_DELAY=200 OTEL_BLRP_SCHEDULE_DELAY=200 \
	node build > "$WORK/app.log" 2>&1 &
APP=$!
until curl -s -o /dev/null localhost:3999/; do sleep 0.3; done

curl -s -m 60 -o /dev/null -w 'Draft request: %{http_code}\n' \
	-H 'Origin: http://localhost:3999' -H 'x-sveltekit-action: true' \
	--data-urlencode 'name=PRIVATE-NAME' --data-urlencode 'description=PRIVATE-DESCRIPTION' \
	--data-urlencode 'links=https://www.gov.uk/maternity-allowance?ref=PRIVATE-QUERY' \
	localhost:3999/onboard/form/draft

sleep 3
kill -TERM "$APP"
wait "$APP" || true
sleep 5
docker stop -t 5 ss-otel-collector > /dev/null

python3 otel/test/check.py "$WORK/aws"
