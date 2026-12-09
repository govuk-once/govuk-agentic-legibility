import {
	durationAsAmount,
	durationFrom,
	durationInSeconds,
	type TimeUnit
} from '$lib/schema/workflow/durations';
import { isHigherVersion } from '$lib/publishing/workflow-version';
import { placeholderApiCallDefaults } from '$lib/schema/frontend/placeholders';
import { versionSchema } from '$lib/schema/workflow/primitives';
import { manifestSchema, type Manifest } from '$lib/schema/workflow/workflow';
import type { WorkingProcess } from '$lib/schema/frontend/working-process';

/*
	The settings for a whole workflow that the technical review sets: how long one run may last, the time limit and
	retries every API call uses unless a call sets its own, and the version and id to publish with. They live in the
	manifest, as executor.run_timeout, defaults.api_call, version and id. Each is held as the text typed into its field,
	so a page can show what was typed even when it is not a number, and is only written to the manifest once it passes
	its check.

	The live manifest is that of the original the workflow was started from. A draft holds the live version and id until
	a developer sets others, so their fields are only filled in when they differ from the live ones.
*/

export interface WorkflowSettings {
	runTimeout: string;
	runTimeoutUnit: TimeUnit;
	// How many seconds a call may take before it is stopped, kept as timeouts.start_to_close.
	callTimeout: string;
	// How many times a call is tried in all, kept as retry.max_attempts.
	attempts: string;
	// How many seconds to wait before trying a call again, kept as retry.initial_interval.
	pauseBetween: string;
	// The version a developer chose to publish as, kept as the manifest's version. It is empty when the version is
	// worked out when the workflow is published.
	version: string;
	// The id a developer chose for the workflow, kept as the manifest's id. It is empty when the id stays as it is.
	identifier: string;
}

export type WorkflowSettingsField = keyof WorkflowSettings;

export interface WorkflowSettingsProblem {
	field: WorkflowSettingsField;
	message: string;
}

// The id of each field, which is also its name in the form, so a problem can link to the field it is about.
export const workflowSettingsFieldIds: Record<WorkflowSettingsField, string> = {
	runTimeout: 'run-timeout',
	runTimeoutUnit: 'run-timeout-unit',
	callTimeout: 'call-timeout',
	attempts: 'call-attempts',
	pauseBetween: 'call-pause',
	version: 'workflow-version',
	identifier: 'workflow-identifier'
};

/**
 * Reads what is typed in each field of a settings form. The unit comes from a list of the units, so it is always
 * one of them.
 */
export function workflowSettingsFrom(fields: FormData): WorkflowSettings {
	const read = (field: WorkflowSettingsField) =>
		String(fields.get(workflowSettingsFieldIds[field]) ?? '');
	return {
		runTimeout: read('runTimeout'),
		runTimeoutUnit: read('runTimeoutUnit') as TimeUnit,
		callTimeout: read('callTimeout'),
		attempts: read('attempts'),
		pauseBetween: read('pauseBetween'),
		version: read('version').trim(),
		identifier: read('identifier').trim()
	};
}

// Reads a duration as a whole number of seconds for a field, or gives an empty field when it cannot be read.
function secondsField(duration: string | undefined): string {
	const seconds = duration === undefined ? undefined : durationInSeconds(duration);
	return seconds === undefined ? '' : String(seconds);
}

/**
 * Gives the time limit and retries every API call uses, with the placeholder for either that the manifest does not set.
 */
function apiCallDefaultsOf(manifest: Manifest) {
	return { ...placeholderApiCallDefaults, ...manifest.defaults.api_call };
}

/**
 * Writes the API call defaults the developer view shows into a copy of a manifest, so a workflow is sent on with the
 * same time limit and retries a person saw. The ones already set are kept.
 */
export function withApiCallDefaults(manifest: Manifest): Manifest {
	return {
		...manifest,
		defaults: { ...manifest.defaults, api_call: apiCallDefaultsOf(manifest) }
	};
}

/**
 * Reads the settings from a manifest. A manifest with no API call defaults yet shows the placeholder defaults, which
 * are what every call uses until the review sets its own.
 */
export function workflowSettingsOf(manifest: Manifest, live?: Manifest): WorkflowSettings {
	const runTimeout = durationAsAmount(manifest.executor.run_timeout);
	const { timeouts, retry } = apiCallDefaultsOf(manifest);
	return {
		runTimeout: runTimeout ? String(runTimeout.amount) : '',
		runTimeoutUnit: runTimeout?.unit ?? 'days',
		callTimeout: secondsField(timeouts.start_to_close),
		attempts: retry.max_attempts === undefined ? '' : String(retry.max_attempts),
		pauseBetween: secondsField(retry.initial_interval),
		version: live && manifest.version !== live.version ? manifest.version : '',
		identifier: live && manifest.id !== live.id ? manifest.id : ''
	};
}

/**
 * Writes the settings into a copy of a manifest. Every other executor setting and every other part of the call
 * defaults is kept. A call default that was never set starts from the placeholder, so the retry policy written is
 * always complete. An empty version or id puts back the live one, so the version is worked out again when the
 * workflow is published. A workflow with no live version keeps the ones it has.
 */
export function withWorkflowSettings(
	manifest: Manifest,
	settings: WorkflowSettings,
	live?: Manifest
): Manifest {
	const { timeouts, retry } = apiCallDefaultsOf(manifest);
	return {
		...manifest,
		version: settings.version || (live?.version ?? manifest.version),
		id: settings.identifier || (live?.id ?? manifest.id),
		executor: {
			...manifest.executor,
			run_timeout: durationFrom(Number(settings.runTimeout), settings.runTimeoutUnit)
		},
		defaults: {
			...manifest.defaults,
			api_call: {
				timeouts: {
					...timeouts,
					start_to_close: durationFrom(Number(settings.callTimeout), 'seconds')
				},
				retry: {
					...retry,
					max_attempts: Number(settings.attempts),
					initial_interval: durationFrom(Number(settings.pauseBetween), 'seconds')
				}
			}
		}
	};
}

// Whether a field holds a whole number of at least the smallest value it may have.
function isWholeNumber(text: string, smallest: number): boolean {
	return /^\d+$/.test(text.trim()) && Number(text) >= smallest;
}

/**
 * Lists what must be put right before the settings can be saved, in the order the fields are shown. Every value is a
 * whole number. A run and a call must be given some time, and a call is tried at least once. The pause may be none. A
 * version and an id may be left empty. A typed version must be higher than the live version, so a published version
 * is never replaced by another with the same number. A different id makes a different journey, which can have any
 * version, so that is left to the developer.
 */
export function workflowSettingsProblems(
	settings: WorkflowSettings,
	live?: Manifest
): WorkflowSettingsProblem[] {
	const problems: WorkflowSettingsProblem[] = [];
	if (!isWholeNumber(settings.runTimeout, 1)) {
		problems.push({
			field: 'runTimeout',
			message: 'Enter how long a run can last, as a whole number of 1 or more'
		});
	}
	if (!isWholeNumber(settings.callTimeout, 1)) {
		problems.push({
			field: 'callTimeout',
			message: 'Enter the API Call timeout in seconds, as a whole number of 1 or more'
		});
	}
	if (!isWholeNumber(settings.attempts, 1)) {
		problems.push({
			field: 'attempts',
			message: 'Enter how many times an API Call is tried, as a whole number of 1 or more'
		});
	}
	if (!isWholeNumber(settings.pauseBetween, 0)) {
		problems.push({
			field: 'pauseBetween',
			message: 'Enter the pause between tries in seconds, as a whole number'
		});
	}
	const sameJourney = live !== undefined && (settings.identifier || live.id) === live.id;
	const versionMessage = versionProblem(settings.version, sameJourney ? live.version : undefined);
	if (versionMessage) problems.push({ field: 'version', message: versionMessage });
	if (settings.identifier && !manifestSchema.shape.id.safeParse(settings.identifier).success) {
		problems.push({
			field: 'identifier',
			message: 'Enter an identifier such as dwp.maternity_allowance'
		});
	}
	return problems;
}

// Says what is wrong with a typed version, or gives nothing when it is empty or can be published. The version it
// replaces is given only when the journey keeps its live id.
function versionProblem(version: string, replaces: string | undefined): string | undefined {
	if (!version) return undefined;
	if (!versionSchema.safeParse(version).success) return 'Enter a version in the form 1.0.0';
	if (replaces !== undefined && !isHigherVersion(version, replaces)) {
		return `Enter a version higher than ${replaces}, which is already published`;
	}
	return undefined;
}

/**
 * Finds the longest wait in a process whose time is written in the file, so a page can say whether a run is allowed
 * long enough for it. A wait whose time is held in a variable is only known when the journey runs, so it is left out.
 */
export function longestWait(
	process: WorkingProcess
): { code: string; seconds: number } | undefined {
	let longest: { code: string; seconds: number } | undefined;
	for (const [code, state] of Object.entries(process.states)) {
		if (state.state_type !== 'wait' || typeof state.duration !== 'string') continue;
		const seconds = durationInSeconds(state.duration);
		if (seconds !== undefined && seconds > (longest?.seconds ?? -1)) longest = { code, seconds };
	}
	return longest;
}
