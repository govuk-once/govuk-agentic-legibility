import { Duration, RemovalPolicy } from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import { Construct } from 'constructs';

export interface TelemetryBucketProps {
	// How many days telemetry is kept before it is deleted.
	retentionDays: number;
}

/**
 * The bucket every trace, metric and log is stored in, as gzipped OTLP JSON under
 * telemetry/<signal>/year=/month=/day=/hour=/, which Athena can query with partition projection. It is private,
 * encrypted and only reachable over TLS. Objects move to cheaper storage as they age and are deleted after the
 * retention period. The bucket is kept if the stack is deleted, so telemetry is never lost by accident.
 */
export class TelemetryBucket extends Construct {
	readonly bucket: s3.Bucket;

	constructor(scope: Construct, id: string, { retentionDays }: TelemetryBucketProps) {
		super(scope, id);

		this.bucket = new s3.Bucket(this, 'Bucket', {
			blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
			encryption: s3.BucketEncryption.S3_MANAGED,
			enforceSSL: true,
			objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_ENFORCED,
			removalPolicy: RemovalPolicy.RETAIN,
			lifecycleRules: [
				{
					id: 'age-out-telemetry',
					prefix: 'telemetry/',
					transitions: [
						...(retentionDays > 30 ? [{ storageClass: s3.StorageClass.INFREQUENT_ACCESS, transitionAfter: Duration.days(30) }] : []),
						...(retentionDays > 90 ? [{ storageClass: s3.StorageClass.GLACIER_INSTANT_RETRIEVAL, transitionAfter: Duration.days(90) }] : [])
					],
					expiration: Duration.days(retentionDays),
					abortIncompleteMultipartUploadAfter: Duration.days(1)
				}
			]
		});
	}
}
