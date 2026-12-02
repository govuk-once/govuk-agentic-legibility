import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions';

/*
	Decides from the environment whether telemetry is sent, and what the service is called in it. It reads a plain
	record and not process.env, so it can be tested. The standard OTEL_* variables, such as OTEL_EXPORTER_OTLP_ENDPOINT
	and OTEL_TRACES_SAMPLER, are also read by the SDK itself, so only the ones this decision needs are read here.
*/

export const DEFAULT_SERVICE_NAME = 'service-studio-frontend';

type Environment = Record<string, string | undefined>;

export type TelemetryConfig =
	| { enabled: false; reason: string }
	| { enabled: true; resourceAttributes: Record<string, string> };

/**
 * Telemetry is on only when there is somewhere to send it, so local development and the tests send nothing unless
 * an endpoint is set. OTEL_SDK_DISABLED turns it off even when one is set, as the OpenTelemetry spec says it should.
 */
export function readTelemetryConfig(env: Environment): TelemetryConfig {
	if (env.OTEL_SDK_DISABLED?.toLowerCase() === 'true') return { enabled: false, reason: 'OTEL_SDK_DISABLED is true' };
	if (!env.OTEL_EXPORTER_OTLP_ENDPOINT) return { enabled: false, reason: 'OTEL_EXPORTER_OTLP_ENDPOINT is not set' };

	const resourceAttributes: Record<string, string> = {
		[ATTR_SERVICE_VERSION]: env.SERVICE_VERSION || 'dev',
		// Not yet in the stable semantic conventions package, so it is written out.
		'deployment.environment.name': env.DEPLOYMENT_ENVIRONMENT || 'local'
	};

	// OTEL_SERVICE_NAME is read by the SDK and wins, so the default is only given when it is not set.
	if (!env.OTEL_SERVICE_NAME) resourceAttributes[ATTR_SERVICE_NAME] = DEFAULT_SERVICE_NAME;

	return { enabled: true, resourceAttributes };
}
