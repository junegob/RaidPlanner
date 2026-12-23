import { createHash } from 'node:crypto';
import { planWeek, type Plan, type PlanInput } from '../planner.ts';
import { nextMonday } from '../time.ts';

const cache = new Map<string, Promise<Plan>>();

/** The same group is opened far more often than it changes. */
export function cachedPlan(input: PlanInput): Promise<Plan> {
	const week = nextMonday(input.now, input.timezone);
	const key = createHash('sha256').update(JSON.stringify({ ...input, now: week })).digest('base64');
	let plan = cache.get(key);
	if (plan) cache.delete(key);
	else {
		plan = planWeek(input);
		plan.catch(() => cache.delete(key));
	}
	cache.set(key, plan);
	if (cache.size > 200) cache.delete(cache.keys().next().value!);
	return plan;
}
