import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as logs from 'aws-cdk-lib/aws-logs';
import { beforeAll, describe, expect, it } from 'vitest';
import { COLLECTOR_IMAGE, FrontendStack, type FrontendStackProps } from '../lib/frontend-stack.js';

const baseProps: FrontendStackProps = {
	env: { account: '123456789012', region: 'eu-west-2' },
	environmentName: 'test',
	serviceVersion: 'abc123',
	modelId: 'eu.anthropic.claude-sonnet-5',
	telemetryRetentionDays: 400,
	cloudWatchLogRetention: logs.RetentionDays.ONE_MONTH,
	dailyOutputTokenThreshold: 2_000_000
};

function synthStack(props: Partial<FrontendStackProps> = {}) {
	return new FrontendStack(new App(), 'Test', { ...baseProps, ...props });
}

function synth(props: Partial<FrontendStackProps> = {}) {
	return Template.fromStack(synthStack(props));
}

type Container = { Name: string; Environment?: { Name: string; Value: unknown }[]; Secrets?: { Name: string }[]; [key: string]: unknown };

function containers(template: Template): Record<string, Container> {
	const [task] = Object.values(template.findResources('AWS::ECS::TaskDefinition'));
	const list = task.Properties.ContainerDefinitions as Container[];
	return Object.fromEntries(list.map((container) => [container.Name, container]));
}

const env = (container: Container) => Object.fromEntries((container.Environment ?? []).map((entry) => [entry.Name, entry.Value]));

describe('FrontendStack', () => {
	let template: Template;
	beforeAll(() => {
		template = synth();
	});

	describe('telemetry bucket', () => {
		it('is private, encrypted, TLS only and kept when the stack is deleted', () => {
			template.hasResource('AWS::S3::Bucket', {
				DeletionPolicy: 'Retain',
				Properties: Match.objectLike({
					PublicAccessBlockConfiguration: { BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true },
					BucketEncryption: { ServerSideEncryptionConfiguration: [{ ServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }] }
				})
			});
			template.hasResourceProperties('AWS::S3::BucketPolicy', {
				PolicyDocument: { Statement: Match.arrayWith([Match.objectLike({ Effect: 'Deny', Condition: { Bool: { 'aws:SecureTransport': 'false' } } })]) }
			});
		});

		it('moves telemetry to cheaper storage as it ages and deletes it after the retention period', () => {
			template.hasResourceProperties('AWS::S3::Bucket', {
				LifecycleConfiguration: {
					Rules: [
						Match.objectLike({
							Prefix: 'telemetry/',
							ExpirationInDays: 400,
							Transitions: [
								{ StorageClass: 'STANDARD_IA', TransitionInDays: 30 },
								{ StorageClass: 'GLACIER_IR', TransitionInDays: 90 }
							]
						})
					]
				}
			});
		});

		it('skips transitions that would come after a short retention period', () => {
			synth({ telemetryRetentionDays: 14 }).hasResourceProperties('AWS::S3::Bucket', {
				LifecycleConfiguration: { Rules: [Match.objectLike({ ExpirationInDays: 14, Transitions: Match.absent() })] }
			});
		});
	});

	describe('task', () => {
		it('runs the collector beside the app, with the config from otel/collector.aws.yaml', () => {
			const { collector } = containers(template);
			expect(collector.Image).toBe(COLLECTOR_IMAGE);
			expect(collector.Command).toEqual(['--config=env:COLLECTOR_CONFIG']);
			expect(collector.Essential).toBe(false);
			expect(env(collector).COLLECTOR_CONFIG).toContain('awss3/traces');
			expect(Object.keys(env(collector))).toEqual(
				expect.arrayContaining(['TELEMETRY_BUCKET', 'METRICS_LOG_GROUP', 'APP_LOG_GROUP', 'AWS_REGION'])
			);
		});

		it('points the app at the collector, with delta metrics and the service version', () => {
			const { app } = containers(template);
			expect(env(app)).toMatchObject({
				OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318',
				OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: 'delta',
				SERVICE_VERSION: 'abc123',
				DEPLOYMENT_ENVIRONMENT: 'test',
				PORT: '3000'
			});
			expect(env(app).ORIGIN).toBeDefined();
			expect(app.DependsOn).toEqual([{ ContainerName: 'collector', Condition: 'START' }]);
		});

		it('gives the app no Bedrock token or other secret, because it signs in with the task role', () => {
			const { app } = containers(template);
			expect(app.Secrets).toBeUndefined();
			expect(env(app).AWS_BEARER_TOKEN_BEDROCK).toBeUndefined();
			template.resourceCountIs('AWS::SecretsManager::Secret', 0);
		});
	});

	describe('permissions', () => {
		it('lets the task call the EU inference profile, and the model only through that profile', () => {
			const profile = 'arn:aws:bedrock:eu-west-2:123456789012:inference-profile/eu.anthropic.claude-sonnet-5';
			const actions = ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'];
			template.hasResourceProperties('AWS::IAM::Policy', {
				PolicyDocument: {
					Statement: Match.arrayWith([
						Match.objectLike({ Action: actions, Resource: profile }),
						Match.objectLike({
							Action: actions,
							Resource: 'arn:aws:bedrock:*::foundation-model/anthropic.claude-sonnet-5',
							Condition: { StringEquals: { 'bedrock:InferenceProfileArn': profile } }
						})
					])
				}
			});
		});

		it('never allows every Bedrock model or action', () => {
			const policies = JSON.stringify(template.findResources('AWS::IAM::Policy'));
			expect(policies).not.toContain('"bedrock:*"');
			expect(policies).not.toContain('foundation-model/*');
		});

		it('lets the task write telemetry objects only under telemetry/', () => {
			const policies = JSON.stringify(template.findResources('AWS::IAM::Policy'));
			expect(policies).toContain('/telemetry/*');
			expect(policies).not.toMatch(/"s3:(GetObject|DeleteObject\b|\*)"/);
		});

		it('lets the task write to its two log groups', () => {
			template.hasResourceProperties('AWS::IAM::Policy', {
				PolicyDocument: {
					Statement: Match.arrayWith([
						Match.objectLike({ Action: Match.arrayWith(['logs:CreateLogStream', 'logs:PutLogEvents', 'logs:DescribeLogStreams']) })
					])
				}
			});
		});
	});

	describe('load balancer', () => {
		it('is public, and drops requests with malformed headers', () => {
			template.hasResourceProperties('AWS::ElasticLoadBalancingV2::LoadBalancer', {
				Scheme: 'internet-facing',
				LoadBalancerAttributes: Match.arrayWith([{ Key: 'routing.http.drop_invalid_header_fields.enabled', Value: 'true' }])
			});
		});

		it('keeps the tasks in private subnets with no public address', () => {
			template.hasResourceProperties('AWS::ECS::Service', {
				NetworkConfiguration: { AwsvpcConfiguration: Match.objectLike({ AssignPublicIp: 'DISABLED' }) }
			});
		});

		it('warns when the public site has no HTTPS', () => {
			const warnings = (props: Partial<FrontendStackProps>) =>
				synthStack(props).node.metadata.filter((entry) => entry.type === 'aws:cdk:warning' && String(entry.data).includes('plain HTTP'));
			expect(warnings({})).toHaveLength(1);
			expect(warnings({ domainName: 'studio.example.gov.uk', certificateArn: 'arn:aws:acm:eu-west-2:123456789012:certificate/abc' })).toHaveLength(0);
		});

		it('serves HTTPS on the domain, and sets ORIGIN to it, when given a certificate', () => {
			const https = synth({ domainName: 'studio.example.gov.uk', certificateArn: 'arn:aws:acm:eu-west-2:123456789012:certificate/abc' });
			https.hasResourceProperties('AWS::ElasticLoadBalancingV2::Listener', { Protocol: 'HTTPS', Port: 443 });
			expect(env(containers(https).app).ORIGIN).toBe('https://studio.example.gov.uk');
		});

		it('checks health on a page that answers 200', () => {
			template.hasResourceProperties('AWS::ElasticLoadBalancingV2::TargetGroup', { HealthCheckPath: '/onboard', Matcher: { HttpCode: '200' } });
		});
	});

	describe('CloudWatch', () => {
		it('keeps the app, metrics and container logs for the retention period', () => {
			for (const name of ['app', 'metrics', 'containers']) {
				template.hasResourceProperties('AWS::Logs::LogGroup', { LogGroupName: `/service-studio/test/frontend/${name}`, RetentionInDays: 30 });
			}
		});

		it('has the six alarms, each sending to the alarm topic', () => {
			const alarms = Object.values(template.findResources('AWS::CloudWatch::Alarm'));
			expect(alarms).toHaveLength(6);
			for (const alarm of alarms) expect(alarm.Properties.AlarmActions).toHaveLength(1);
		});

		it('only subscribes an email address when one is given', () => {
			template.resourceCountIs('AWS::SNS::Subscription', 0);
			synth({ alarmEmail: 'team@example.gov.uk' }).hasResourceProperties('AWS::SNS::Subscription', { Protocol: 'email', Endpoint: 'team@example.gov.uk' });
		});

		it('alarms on metrics with the dimension sets the collector declares', () => {
			const config = env(containers(template).collector).COLLECTOR_CONFIG as string;
			template.hasResourceProperties('AWS::CloudWatch::Alarm', {
				Namespace: 'ServiceStudio/Frontend',
				MetricName: 'app.draft.generations',
				Dimensions: [{ Name: 'app.outcome', Value: 'model_error' }]
			});
			expect(config).toContain("[['app.draft.kind', 'app.outcome'], ['app.outcome']]");
			expect(config).toContain("[['gen_ai.request.model', 'gen_ai.token.type']]");
			expect(config).toContain("[['http.route'], ['http.response.status_code']]");
		});
	});
});
