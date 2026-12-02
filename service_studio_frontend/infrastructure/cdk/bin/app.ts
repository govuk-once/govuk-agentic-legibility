import { App, Tags } from 'aws-cdk-lib';
import * as logs from 'aws-cdk-lib/aws-logs';
import { FrontendStack } from '../lib/frontend-stack.js';

/*
	Settings come from CDK context, given with -c on the command line or in cdk.json, for example:

	  pnpm cdk deploy -c environmentName=dev -c serviceVersion=$(git rev-parse --short HEAD) -c alarmEmail=team@example.gov.uk

	See README.md in this folder for every setting.
*/

const app = new App();
const context = (key: string): string | undefined => app.node.tryGetContext(key) || undefined;

const environmentName = context('environmentName') ?? 'dev';

new FrontendStack(app, `ServiceStudioFrontend-${environmentName}`, {
	env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION ?? 'eu-west-2' },
	environmentName,
	serviceVersion: context('serviceVersion') ?? 'dev',
	modelId: context('modelId') ?? 'eu.anthropic.claude-sonnet-5',
	vpcId: context('vpcId'),
	domainName: context('domainName'),
	certificateArn: context('certificateArn'),
	telemetryRetentionDays: Number(context('telemetryRetentionDays') ?? 400),
	cloudWatchLogRetention: logs.RetentionDays.ONE_MONTH,
	dailyOutputTokenThreshold: Number(context('dailyOutputTokenThreshold') ?? 2_000_000),
	alarmEmail: context('alarmEmail')
});

Tags.of(app).add('Project', 'service-studio');
Tags.of(app).add('Component', 'frontend');
Tags.of(app).add('Environment', environmentName);
