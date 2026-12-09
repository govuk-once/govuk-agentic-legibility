import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { ProfileSummary } from '$lib/types';
import { scenariosRoot } from '$lib/server/agent/profile-fixture';

// Evaluation profiles are this app's own fixtures (read off the durable_poc
// checkout), not something either executor serves — so they're listed the
// same way whichever executor is active.

/** `<journey>/<scenario>` directory names under the evaluation scenarios root. */
export function scenarioDirs(): string[] {
  const root = scenariosRoot();
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((journey) =>
      readdirSync(path.join(root, journey.name), { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => `${journey.name}/${d.name}`)
    )
    .sort();
}

export function listProfiles(): ProfileSummary[] {
  const root = scenariosRoot();
  return scenarioDirs().flatMap((fixture) => {
    try {
      const data = JSON.parse(readFileSync(path.join(root, fixture, 'conversation.json'), 'utf-8'));
      return [{ fixture, title: data.title ?? fixture, journey_id: data.journey_id ?? '' }];
    } catch {
      return [];
    }
  });
}
