import { Duration } from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as actions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import { Construct } from 'constructs';

/*
	The CloudWatch dashboard and alarms for the frontend. They read the metrics the collector writes in Embedded Metric
	Format, in the namespace and with exactly the dimension sets declared in otel/collector.aws.yaml. Change both
	together.

	awsemf writes a histogram as a statistic set (count, sum, minimum and maximum), so these use SampleCount for how
	many, Average and Maximum for how long. Percentiles are not available from it.
*/

export const METRIC_NAMESPACE = 'ServiceStudio/Frontend';

export interface TelemetryAlarmsProps {
	// The Bedrock model id the site asks, which the model metrics are recorded against.
	modelId: string;
	// Output tokens in a day above which the spend alarm goes off.
	dailyOutputTokenThreshold: number;
	// An email address to send alarms to. Without one, alarms go to the topic with nothing subscribed.
	alarmEmail?: string;
}

function metric(name: string, dimensions: Record<string, string>, statistic: string, period = Duration.minutes(5)) {
	return new cloudwatch.Metric({ namespace: METRIC_NAMESPACE, metricName: name, dimensionsMap: dimensions, statistic, period });
}

// Every series of one metric that has the given dimension, whatever its values, for dashboard graphs.
function search(name: string, dimension: string, statistic: string, label: string) {
	return new cloudwatch.MathExpression({
		expression: `SEARCH('{${METRIC_NAMESPACE},"${dimension}"} MetricName="${name}"', '${statistic}', 300)`,
		label,
		usingMetrics: {},
		period: Duration.minutes(5)
	});
}

export class TelemetryAlarms extends Construct {
	readonly topic: sns.Topic;
	readonly dashboard: cloudwatch.Dashboard;

	constructor(scope: Construct, id: string, { modelId, dailyOutputTokenThreshold, alarmEmail }: TelemetryAlarmsProps) {
		super(scope, id);

		this.topic = new sns.Topic(this, 'AlarmTopic', { displayName: 'Service Studio frontend alarms' });
		if (alarmEmail) this.topic.addSubscription(new subscriptions.EmailSubscription(alarmEmail));
		const notify = new actions.SnsAction(this.topic);

		const model = { 'gen_ai.request.model': modelId };
		const alarm = (alarmId: string, props: Omit<cloudwatch.AlarmProps, 'treatMissingData'>) => {
			const created = new cloudwatch.Alarm(this, alarmId, { treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING, ...props });
			created.addAlarmAction(notify);
			created.addOkAction(notify);
			return created;
		};

		const alarms = [
			alarm('ModelErrors', {
				alarmDescription: 'Calls to Claude on Amazon Bedrock are failing, such as an expired token or throttling. See the app log group for the cause and aws.request_id.',
				metric: metric('app.draft.generations', { 'app.outcome': 'model_error' }, 'Sum', Duration.minutes(15)),
				threshold: 3,
				evaluationPeriods: 1,
				comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD
			}),
			alarm('InvalidDrafts', {
				alarmDescription: 'Drafts are failing the schema check even after the corrective retry. The prompt or the schema may need attention.',
				metric: metric('app.draft.generations', { 'app.outcome': 'invalid_after_retry' }, 'Sum', Duration.hours(1)),
				threshold: 3,
				evaluationPeriods: 1,
				comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD
			}),
			alarm('ServerErrors', {
				alarmDescription: 'The server is answering with 500 errors. See the app log group for "Unhandled server error".',
				metric: metric('http.server.request.duration', { 'http.response.status_code': '500' }, 'SampleCount'),
				threshold: 5,
				evaluationPeriods: 1,
				comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD
			}),
			alarm('SlowModel', {
				alarmDescription: 'Calls to the model are taking more than two minutes on average.',
				metric: metric('gen_ai.client.operation.duration', model, 'Average', Duration.minutes(15)),
				threshold: 120,
				evaluationPeriods: 2,
				comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD
			}),
			alarm('LinkFetchFailures', {
				alarmDescription: 'Links given at onboarding are timing out or failing to connect.',
				metric: new cloudwatch.MathExpression({
					expression: 'timeouts + network',
					label: 'Link fetches that timed out or failed',
					period: Duration.minutes(15),
					usingMetrics: {
						timeouts: metric('app.link.fetches', { 'app.link.outcome': 'timeout' }, 'Sum', Duration.minutes(15)),
						network: metric('app.link.fetches', { 'app.link.outcome': 'network_error' }, 'Sum', Duration.minutes(15))
					}
				}),
				threshold: 5,
				evaluationPeriods: 1,
				comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD
			}),
			alarm('DailyTokenSpend', {
				alarmDescription: `More than ${dailyOutputTokenThreshold} output tokens were used in a day.`,
				metric: metric('gen_ai.client.token.usage', { ...model, 'gen_ai.token.type': 'output' }, 'Sum', Duration.days(1)),
				threshold: dailyOutputTokenThreshold,
				evaluationPeriods: 1,
				comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD
			})
		];

		this.dashboard = new cloudwatch.Dashboard(this, 'Dashboard', { defaultInterval: Duration.days(1) });
		this.dashboard.addWidgets(
			new cloudwatch.AlarmStatusWidget({ title: 'Alarms', alarms, width: 24, height: 3 }),
			new cloudwatch.GraphWidget({
				title: 'Requests by status',
				left: [search('http.server.request.duration', 'http.response.status_code', 'SampleCount', '')],
				width: 12
			}),
			new cloudwatch.GraphWidget({
				title: 'Average response time by route (s)',
				left: [search('http.server.request.duration', 'http.route', 'Average', '')],
				width: 12
			}),
			new cloudwatch.GraphWidget({
				title: 'Drafts by outcome',
				left: [search('app.draft.generations', 'app.outcome', 'Sum', '')],
				right: [search('app.draft.generation.retries', 'app.draft.kind', 'Sum', '')],
				rightYAxis: { label: 'Retries', showUnits: false },
				width: 12
			}),
			new cloudwatch.GraphWidget({
				title: 'Model call time (s)',
				left: [
					metric('gen_ai.client.operation.duration', model, 'Average').with({ label: 'Average' }),
					metric('gen_ai.client.operation.duration', model, 'Maximum').with({ label: 'Maximum' })
				],
				width: 12
			}),
			new cloudwatch.GraphWidget({
				title: 'Tokens used',
				left: [
					metric('gen_ai.client.token.usage', { ...model, 'gen_ai.token.type': 'input' }, 'Sum').with({ label: 'Input' }),
					metric('gen_ai.client.token.usage', { ...model, 'gen_ai.token.type': 'output' }, 'Sum').with({ label: 'Output' })
				],
				width: 12
			}),
			new cloudwatch.GraphWidget({
				title: 'Link fetches by outcome',
				left: [search('app.link.fetches', 'app.link.outcome', 'Sum', '')],
				width: 12
			})
		);
	}
}
