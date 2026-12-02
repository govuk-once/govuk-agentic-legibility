# The Service Studio frontend as a container for ECS Fargate. It runs the adapter-node server on port 3000.
# No secrets are built in: AWS_BEARER_TOKEN_BEDROCK, AWS_REGION, ORIGIN and the OTEL_* settings are given to the
# container when it starts. See docs/open-telemetry-plan.md and README.md "Run in a container".

FROM node:24-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.12.0 --activate

# Install first, from the lockfile only, so this layer is reused until the dependencies change.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build && pnpm prune --prod --ignore-scripts

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
	PORT=3000

# adapter-node leaves the packages in dependencies outside the bundle, so the production node_modules is copied too.
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/build ./build

USER node
EXPOSE 3000
CMD ["node", "build"]
