import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Annotations, CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ecrAssets from 'aws-cdk-lib/aws-ecr-assets';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as ecsPatterns from 'aws-cdk-lib/aws-ecs-patterns';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import { Construct } from 'constructs';
import { TelemetryAlarms } from './telemetry-alarms.js';
import { TelemetryBucket } from './telemetry-bucket.js';

/*
	The Service Studio frontend on ECS Fargate, with its telemetry. Each task runs two containers:

	  app        the SvelteKit server, built from the Dockerfile at the root of service_studio_frontend
	  collector  the OpenTelemetry Collector, which takes OTLP from the app on localhost:4318 and stores traces,
	             metrics and logs in the telemetry bucket, and the declared metrics and the error logs in CloudWatch

	See docs/open-telemetry-plan.md, and otel/collector.aws.yaml for the collector config.
*/

// The contrib image is used rather than the AWS Distro for OpenTelemetry, because ADOT has no S3 exporter.
// otel/test/run.sh reads this line to test the config against the same version.
export const COLLECTOR_IMAGE = 'otel/opentelemetry-collector-contrib:0.130.0';

const FRONTEND_ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const COLLECTOR_CONFIG = readFileSync(new URL('../../../otel/collector.aws.yaml', import.meta.url), 'utf8');

const APP_PORT = 3000;

export interface FrontendStackProps extends StackProps {
	// Names this deployment, such as dev or staging. Used in resource names and as deployment.environment.name.
	environmentName: string;
	// The version recorded on all telemetry, such as the git commit.
	serviceVersion: string;
	// The Bedrock inference profile the site asks, such as eu.anthropic.claude-sonnet-5. The task role is allowed to
	// call it, and the model alarms and dashboard read its metrics. Must match BEDROCK_MODEL_ID in client.ts.
	modelId: string;
	// An existing VPC to use. Without one, a VPC is made with one NAT gateway.
	vpcId?: string;
	// A domain name and an ACM certificate for it, for HTTPS. Without them the public load balancer serves plain HTTP
	// on its own address, which synth warns about.
	domainName?: string;
	certificateArn?: string;
	// Days telemetry is kept in S3, and in the CloudWatch log groups.
	telemetryRetentionDays: number;
	cloudWatchLogRetention: logs.RetentionDays;
	dailyOutputTokenThreshold: number;
	alarmEmail?: string;
}

export class FrontendStack extends Stack {
	constructor(scope: Construct, id: string, props: FrontendStackProps) {
		super(scope, id, props);
		const prefix = `/service-studio/${props.environmentName}/frontend`;

		const vpc = props.vpcId
			? ec2.Vpc.fromLookup(this, 'Vpc', { vpcId: props.vpcId })
			: new ec2.Vpc(this, 'Vpc', {
					maxAzs: 2,
					natGateways: 1,
					// Telemetry to S3 goes through this, not the NAT gateway, which charges for every byte.
					gatewayEndpoints: { S3: { service: ec2.GatewayVpcEndpointAwsService.S3 } }
				});

		// Where telemetry goes.
		const { bucket } = new TelemetryBucket(this, 'Telemetry', { retentionDays: props.telemetryRetentionDays });
		const logGroup = (logGroupId: string, name: string) =>
			new logs.LogGroup(this, logGroupId, {
				logGroupName: `${prefix}/${name}`,
				retention: props.cloudWatchLogRetention,
				removalPolicy: RemovalPolicy.DESTROY
			});
		const appLogs = logGroup('AppLogs', 'app');
		const metricLogs = logGroup('MetricLogs', 'metrics');
		const containerLogs = logGroup('ContainerLogs', 'containers');

		const cluster = new ecs.Cluster(this, 'Cluster', { vpc, containerInsightsV2: ecs.ContainerInsights.DISABLED });
		const taskDefinition = new ecs.FargateTaskDefinition(this, 'Task', {
			cpu: 512,
			memoryLimitMiB: 1024,
			runtimePlatform: { cpuArchitecture: ecs.CpuArchitecture.X86_64, operatingSystemFamily: ecs.OperatingSystemFamily.LINUX }
		});

		// The collector config uses the collector's own ${env:NAME} placeholders. cdk synth warns that they look like
		// CloudFormation parameters outside Fn::Sub (E1029). They are read by the collector, not CloudFormation, so the
		// four warnings can be ignored.

		const collector = taskDefinition.addContainer('collector', {
			image: ecs.ContainerImage.fromRegistry(COLLECTOR_IMAGE),
			command: ['--config=env:COLLECTOR_CONFIG'],
			memoryReservationMiB: 128,
			memoryLimitMiB: 256,
			// The site keeps running if the collector stops. Telemetry is lost until the task is replaced, which the
			// container logs show, but the site is not taken down by it.
			essential: false,
			environment: {
				COLLECTOR_CONFIG,
				AWS_REGION: this.region,
				TELEMETRY_BUCKET: bucket.bucketName,
				METRICS_LOG_GROUP: metricLogs.logGroupName,
				APP_LOG_GROUP: appLogs.logGroupName
			},
			logging: ecs.LogDrivers.awsLogs({ logGroup: containerLogs, streamPrefix: 'collector' })
		});

		const app = taskDefinition.addContainer('app', {
			image: ecs.ContainerImage.fromAsset(FRONTEND_ROOT, { platform: ecrAssets.Platform.LINUX_AMD64 }),
			portMappings: [{ containerPort: APP_PORT }],
			essential: true,
			environment: {
				PORT: String(APP_PORT),
				AWS_REGION: this.region,
				OTEL_EXPORTER_OTLP_ENDPOINT: 'http://localhost:4318',
				// awsemf drops the first value of a cumulative counter, so metrics are sent as deltas.
				OTEL_EXPORTER_OTLP_METRICS_TEMPORALITY_PREFERENCE: 'delta',
				SERVICE_VERSION: props.serviceVersion,
				DEPLOYMENT_ENVIRONMENT: props.environmentName
			},
			logging: ecs.LogDrivers.awsLogs({ logGroup: containerLogs, streamPrefix: 'app' })
		});
		// The collector image has no shell, so it cannot have a health check to wait for. Starting it first is enough:
		// the SDK retries, and anything sent in the first moments is at worst dropped.
		app.addContainerDependencies({ container: collector, condition: ecs.ContainerDependencyCondition.START });

		// The app calls Claude through the EU cross-region inference profile, which sends each request on to the model in
		// one of several EU regions. So the role may call the profile, and the model in any region, but the model only
		// through this profile. No token is given to the app: the SDK signs requests with the task role's credentials.
		const inferenceProfileArn = `arn:aws:bedrock:${this.region}:${this.account}:inference-profile/${props.modelId}`;
		const foundationModelId = props.modelId.replace(/^(eu|us|apac|global)\./, '');
		taskDefinition.taskRole.addToPrincipalPolicy(
			new iam.PolicyStatement({
				actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
				resources: [inferenceProfileArn]
			})
		);
		taskDefinition.taskRole.addToPrincipalPolicy(
			new iam.PolicyStatement({
				actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
				resources: [`arn:aws:bedrock:*::foundation-model/${foundationModelId}`],
				conditions: { StringEquals: { 'bedrock:InferenceProfileArn': inferenceProfileArn } }
			})
		);

		// What the collector may do: write telemetry objects, and write to its two log groups. awsemf also checks
		// that its log group and stream exist.
		bucket.grantPut(taskDefinition.taskRole, 'telemetry/*');
		for (const group of [appLogs, metricLogs]) {
			taskDefinition.taskRole.addToPrincipalPolicy(
				new iam.PolicyStatement({
					actions: ['logs:CreateLogStream', 'logs:PutLogEvents', 'logs:DescribeLogStreams'],
					resources: [group.logGroupArn, `${group.logGroupArn}:log-stream:*`]
				})
			);
		}
		taskDefinition.taskRole.addToPrincipalPolicy(new iam.PolicyStatement({ actions: ['logs:DescribeLogGroups'], resources: ['*'] }));

		const https = Boolean(props.domainName && props.certificateArn);
		const service = new ecsPatterns.ApplicationLoadBalancedFargateService(this, 'Service', {
			cluster,
			taskDefinition,
			desiredCount: 1,
			// The site is public. The load balancer is in the public subnets and the tasks stay in the private ones.
			publicLoadBalancer: true,
			minHealthyPercent: 100,
			circuitBreaker: { rollback: true },
			...(https
				? {
						protocol: elbv2.ApplicationProtocol.HTTPS,
						redirectHTTP: true,
						certificate: acm.Certificate.fromCertificateArn(this, 'Certificate', props.certificateArn!),
						domainName: undefined
					}
				: {})
		});
		service.targetGroup.configureHealthCheck({ path: '/onboard', healthyHttpCodes: '200', interval: Duration.seconds(30) });
		service.targetGroup.setAttribute('deregistration_delay.timeout_seconds', '30');
		// Requests with malformed headers are dropped at the load balancer instead of reaching the server.
		service.loadBalancer.setAttribute('routing.http.drop_invalid_header_fields.enabled', 'true');
		if (!https) {
			Annotations.of(this).addWarningV2(
				'service-studio:no-https',
				'The public site is served over plain HTTP. Give domainName and certificateArn to serve it over HTTPS.'
			);
		}

		// SvelteKit refuses form posts from any other origin, so it must know the address people use.
		const origin = https ? `https://${props.domainName}` : `http://${service.loadBalancer.loadBalancerDnsName}`;
		app.addEnvironment('ORIGIN', origin);

		const alarms = new TelemetryAlarms(this, 'Alarms', {
			modelId: props.modelId,
			dailyOutputTokenThreshold: props.dailyOutputTokenThreshold,
			alarmEmail: props.alarmEmail
		});

		new CfnOutput(this, 'Url', { value: origin });
		new CfnOutput(this, 'TelemetryBucketName', { value: bucket.bucketName });
		new CfnOutput(this, 'AppLogGroup', { value: appLogs.logGroupName });
		new CfnOutput(this, 'AlarmTopic', { value: alarms.topic.topicArn });
		new CfnOutput(this, 'Dashboard', {
			value: `https://${this.region}.console.aws.amazon.com/cloudwatch/home?region=${this.region}#dashboards/dashboard/${alarms.dashboard.dashboardName}`
		});
	}
}
