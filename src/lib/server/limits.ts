/**
 * Counts recent attempts in memory only, so that no addresses are stored.
 * This assumes one running copy of the app.
 */
const attempts = new Map<string, { count: number; until: number }>();

function live(key: string, now: number) {
	const entry = attempts.get(key);
	if (entry && entry.until <= now) {
		attempts.delete(key);
		return undefined;
	}
	return entry;
}

export const isBlocked = (key: string, max: number, now = Date.now()) => (live(key, now)?.count ?? 0) >= max;

export function countAttempt(key: string, windowMs: number, now = Date.now()) {
	const entry = live(key, now);
	if (entry) entry.count++;
	else {
		if (attempts.size > 20_000) for (const k of attempts.keys()) live(k, now);
		attempts.set(key, { count: 1, until: now + windowMs });
	}
}

export const clearAttempts = (key: string) => attempts.delete(key);
