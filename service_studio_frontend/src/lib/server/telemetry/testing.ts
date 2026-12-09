import { context, logs, metrics, trace, type Attributes } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { InMemoryLogRecordExporter, LoggerProvider, SimpleLogRecordProcessor } from '@opentelemetry/sdk-logs';
import { AggregationTemporality, InMemoryMetricExporter, MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';

/*
	For tests only. Registers providers that keep spans, metrics and logs in memory, so a test can check what the code
	recorded. Vitest runs each test file in its own module context, so each file that calls this gets its own. Call it
	once at the top of a test file, reset it between tests and shut it down after them all.
*/

export function useTestTelemetry() {
	const spans = new InMemorySpanExporter();
	// Delta, so each read gives only what was recorded since the last one, and one test's counts never reach the next.
	const metricExporter = new InMemoryMetricExporter(AggregationTemporality.DELTA);
	const logRecords = new InMemoryLogRecordExporter();

	// A long interval, so metrics are only read when a test asks for them.
	const reader = new PeriodicExportingMetricReader({ exporter: metricExporter, exportIntervalMillis: 600_000 });
	const meterProvider = new MeterProvider({ readers: [reader] });
	const tracerProvider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: spans })] });
	const loggerProvider = new LoggerProvider({ processors: [new SimpleLogRecordProcessor({ exporter: logRecords })] });

	// The same context manager the Node SDK uses, so a span started inside another is its child, as in production.
	const contextManager = new AsyncLocalStorageContextManager().enable();
	context.setGlobalContextManager(contextManager);
	trace.setGlobalTracerProvider(tracerProvider);
	metrics.setGlobalMeterProvider(meterProvider);
	logs.setGlobalLoggerProvider(loggerProvider);

	return {
		spans,
		logRecords,

		/** The finished span with this name. Fails the test when there is not exactly one. */
		span(name: string) {
			const found = spans.getFinishedSpans().filter((span) => span.name === name);
			if (found.length !== 1) throw new Error(`Expected one span named ${name}, found ${found.length}`);
			return found[0];
		},

		/** The data points of one metric, read now, as attributes and value. A histogram's value is its count. */
		async metric(name: string): Promise<{ attributes: Attributes; value: number }[]> {
			await reader.forceFlush();
			const metric = metricExporter
				.getMetrics()
				.at(-1)
				?.scopeMetrics.flatMap((scope) => scope.metrics)
				.find((found) => found.descriptor.name === name);
			return (metric?.dataPoints ?? []).map((point) => ({
				attributes: point.attributes,
				value: typeof point.value === 'number' ? point.value : (point.value as { count: number }).count
			}));
		},

		/** Forgets everything recorded so far, including metrics not yet read. */
		async reset() {
			await reader.forceFlush();
			spans.reset();
			logRecords.reset();
			metricExporter.reset();
		},

		async shutdown() {
			await Promise.all([meterProvider.shutdown(), tracerProvider.shutdown(), loggerProvider.shutdown()]);
			contextManager.disable();
			trace.disable();
			metrics.disable();
			logs.disable();
			context.disable();
		}
	};
}
