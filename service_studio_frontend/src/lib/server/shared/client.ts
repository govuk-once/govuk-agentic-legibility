import { AnthropicBedrock } from '@anthropic-ai/bedrock-sdk';
// Read when the server starts, not when it is built, so nothing is ever written into the build or the container image.
import { env } from '$env/dynamic/private';

const { AWS_BEARER_TOKEN_BEDROCK, AWS_REGION } = env;

// Uses the older AnthropicBedrock client (bedrock-runtime) and not AnthropicBedrockMantle (the newer bedrock-mantle
// endpoint), because bedrock-mantle for Claude Sonnet 5 is not offered in eu-west-2. Neither endpoint accepts
// output_config for this model, so the shape of the reply comes from the JSON Schema at the end of the system prompt
// alone, which process-json-schema.ts adds. This client can be replaced once AWS Agent Core is in place, because it
// supports structured outputs.
//
// How it signs in to Bedrock: when AWS_BEARER_TOKEN_BEDROCK is set, as it can be in .env for local development, that
// token is used. When it is not, the client signs each request with the usual AWS credentials. On Fargate those come
// from the task role, which an IAM policy in infrastructure/cdk allows to call the model, so no secret is needed.
// Locally they can come from an AWS profile or `aws sso login`.
export const bedrockClient = new AnthropicBedrock({
	apiKey: AWS_BEARER_TOKEN_BEDROCK || undefined,
	awsRegion: AWS_REGION
});

// The "eu." geo profile keeps requests within EU
// regions (matching AWS_REGION here), as opposed to "global." which has no data residency guarantee.
// infrastructure/cdk grants the task role access to this profile, so change both together.
export const BEDROCK_MODEL_ID = 'eu.anthropic.claude-sonnet-5';
