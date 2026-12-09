import { isAllowedLink } from '$lib/server/shared/allowed-link-domains';
import { recordLinkFetch, type LinkOutcome } from '$lib/server/telemetry/instruments';
import { markSpanFailed, tracer } from '$lib/server/telemetry/telemetry';

const MAX_CHARACTERS_PER_LINK = 20000;
const FETCH_TIMEOUT_MS = 10000;

// The most redirects that are followed before the link is given up on, so a loop cannot run for ever.
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = [301, 302, 303, 307, 308];

const NOT_ON_THE_LIST = 'That site is not on the list of sites the assistant can read';
const REDIRECTED_OFF_THE_LIST =
	'The link redirects to a site that is not on the list of sites the assistant can read';

export type FetchedLink = { url: string; text: string } | { url: string; error: string };

// What reading a link gave, how it ended, and how many redirects were followed, for the span and the metrics.
type LinkRead = { link: FetchedLink; outcome: LinkOutcome; redirects: number };

// The outcomes that mean the fetch itself went wrong, as opposed to a link that was not allowed.
const FAILED_OUTCOMES: LinkOutcome[] = ['http_error', 'timeout', 'network_error', 'too_many_redirects'];

/**
 * Fetches a page, following redirects one at a time and checking every address against the list of sites the
 * assistant may read, so a page on a listed site cannot send the server on to somewhere else. The fetch is told not
 * to follow redirects itself, which is what lets each stop be checked. Gives the final response, or says why it
 * stopped, with the number of redirects followed either way.
 */
async function fetchOnTheList(
	start: string
): Promise<{ response: Response; redirects: number } | { error: string; outcome: LinkOutcome; redirects: number }> {
	let address = start;

	for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
		const response = await fetch(address, {
			redirect: 'manual',
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
		});
		const location = response.headers.get('location');
		if (!REDIRECT_STATUSES.includes(response.status) || !location) return { response, redirects };

		// The body of a redirect is not needed, so it is closed to free the connection.
		await response.body?.cancel();
		address = new URL(location, address).href;
		if (!isAllowedLink(address)) return { error: REDIRECTED_OFF_THE_LIST, outcome: 'redirected_off_list', redirects: redirects + 1 };
	}

	return { error: 'The link redirects too many times', outcome: 'too_many_redirects', redirects: MAX_REDIRECTS + 1 };
}

/**
 * Reads one link and says how it ended. This is the body of fetchLinkText, kept apart so the span and metrics are
 * recorded in one place whichever way it ends.
 */
async function readLink(url: string): Promise<LinkRead> {
	if (!isAllowedLink(url)) return { link: { url, error: NOT_ON_THE_LIST }, outcome: 'not_allowed', redirects: 0 };

	let redirects = 0;
	try {
		const fetched = await fetchOnTheList(url);
		redirects = fetched.redirects;
		if ('error' in fetched) return { link: { url, error: fetched.error }, outcome: fetched.outcome, redirects };

		const { response } = fetched;
		if (!response.ok) {
			return { link: { url, error: `Responded with status ${response.status}` }, outcome: 'http_error', redirects };
		}

		const html = await response.text();
		const text = html
			.replace(/<script[\s\S]*?<\/script>/gi, ' ')
			.replace(/<style[\s\S]*?<\/style>/gi, ' ')
			.replace(/<[^>]+>/g, ' ')
			.replace(/\s+/g, ' ')
			.trim()
			.slice(0, MAX_CHARACTERS_PER_LINK);

		return { link: { url, text }, outcome: 'ok', redirects };
	} catch (error) {
		const message = error instanceof Error ? error.message : 'Unknown error';
		// AbortSignal.timeout stops the fetch with an error named TimeoutError.
		const outcome = error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network_error';
		return { link: { url, error: message }, outcome, redirects };
	}
}

/**
 * Fetches a service link and reduces it to plain text for the generation prompt. Only a link on the list of sites
 * the assistant may read is fetched. This is a lightweight regex implementation, not a real HTML to text pass.
 * Intended as a proof of concept right now to see if webpage content is a useful addition to generating schemas.
 * At the moment it does not separate the main article from navigation, footer or cookie
 * banner text. A failed fetch is returned as an error rather than thrown, so one bad link does not
 * stop the rest of the schema being built. if the proof of concept works it will need replacing with a Agent Core browser tool call that handles web browsing more ffectively.
 *
 * Each link is one link.fetch span. The site is recorded only for a link on the list, because a link that is not on
 * it could be anything a person typed.
 */
export async function fetchLinkText(url: string): Promise<FetchedLink> {
	return tracer.startActiveSpan('link.fetch', async (span) => {
		const started = performance.now();
		const { link, outcome, redirects } = await readLink(url);

		if (isAllowedLink(url)) span.setAttribute('url.domain', new URL(url).hostname);
		span.setAttributes({ 'app.link.outcome': outcome, 'app.link.redirects': redirects });
		if (FAILED_OUTCOMES.includes(outcome)) markSpanFailed(span, outcome);
		recordLinkFetch(outcome, (performance.now() - started) / 1000);

		span.end();
		return link;
	});
}
