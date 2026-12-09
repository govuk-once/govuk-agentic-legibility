import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			// adapter-node runs the site as one long-lived Node server, which the OpenTelemetry SDK needs, and it
			// loads src/instrumentation.server.ts before anything else. See docs/open-telemetry-plan.md.
			adapter: adapter(),

			experimental: {
				// SvelteKit's own spans for the handle hook, load functions and form actions. They do nothing until
				// the SDK in src/instrumentation.server.ts is started.
				tracing: { server: true },
				instrumentation: { server: true }
			}
		})
	]
});
