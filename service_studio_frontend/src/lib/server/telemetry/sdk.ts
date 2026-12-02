import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-proto';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { UndiciInstrumentation } from '@opentelemetry/instrumentation-undici';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { readTelemetryConfig } from '$lib/server/telemetry/config';
import { redactOutgoingRequest } from '$lib/server/telemetry/redact';

/*
	Starts the OpenTelemetry SDK, which sends traces, metrics and logs over OTLP to a collector. On Fargate the collector
	is a sidecar in the same task (otel/collector.aws.yaml), which stores every signal in S3 and sends the alarm metrics
	and error logs to CloudWatch, so nothing here knows about AWS. Where the collector is, and how much is sampled, comes
	from the standard OTEL_* variables. Telemetry is off unless OTEL_EXPORTER_OTLP_ENDPOINT is set (see config.ts).

	The only automatic instrumentation is for undici, which is the fetch built into Node. It covers the calls to Amazon
	Bedrock and the links fetched for a draft, and works through diagnostics channels, so it needs no loader hook. The
	incoming requests are traced by SvelteKit itself, which is turned on in vite.config.ts.
*/

export function startTelemetry(env: Record<string, string | undefined> = process.env): NodeSDK | undefined {
	const config = readTelemetryConfig(env);
	if (!config.enabled) {
		console.info(`OpenTelemetry is off: ${config.reason}.`);
		return undefined;
	}

	const sdk = new NodeSDK({
		resource: resourceFromAttributes(config.resourceAttributes),
		traceExporter: new OTLPTraceExporter(),
		metricReaders: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() })],
		logRecordProcessors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })],
		instrumentations: [
			new UndiciInstrumentation({ requestHook: redactOutgoingRequest })
		]
	});

	sdk.start();

	// adapter-node sends this once the server has closed, so the last spans and metrics are sent before the process
	// ends. A failure to send them is only logged, because it must not stop the server shutting down.
	process.once('sveltekit:shutdown', () => {
		sdk.shutdown().catch((error: unknown) => console.error('OpenTelemetry did not shut down cleanly.', error));
	});

	return sdk;
}
