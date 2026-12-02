import { describe, expect, it } from 'vitest';
import { DEFAULT_SERVICE_NAME, readTelemetryConfig } from '$lib/server/telemetry/config';

describe('readTelemetryConfig', () => {
	it('is off when there is no endpoint, so local development and tests send nothing', () => {
		expect(readTelemetryConfig({})).toEqual({ enabled: false, reason: 'OTEL_EXPORTER_OTLP_ENDPOINT is not set' });
	});

	it('is off when OTEL_SDK_DISABLED is true, even with an endpoint', () => {
		const config = readTelemetryConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318', OTEL_SDK_DISABLED: 'TRUE' });
		expect(config.enabled).toBe(false);
	});

	it('names the service, its version and its environment when on', () => {
		const config = readTelemetryConfig({
			OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318',
			SERVICE_VERSION: 'abc123',
			DEPLOYMENT_ENVIRONMENT: 'staging'
		});
		expect(config).toEqual({
			enabled: true,
			resourceAttributes: {
				'service.name': DEFAULT_SERVICE_NAME,
				'service.version': 'abc123',
				'deployment.environment.name': 'staging'
			}
		});
	});

	it('leaves the service name to the SDK when OTEL_SERVICE_NAME is set', () => {
		const config = readTelemetryConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318', OTEL_SERVICE_NAME: 'other' });
		expect(config.enabled && config.resourceAttributes['service.name']).toBeUndefined();
	});

	it('defaults the version and environment for a local run', () => {
		const config = readTelemetryConfig({ OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318' });
		expect(config.enabled && config.resourceAttributes).toMatchObject({ 'service.version': 'dev', 'deployment.environment.name': 'local' });
	});
});
