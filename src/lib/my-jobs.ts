import { isJob } from './jobs.ts';

const KEY = 'raid-planner:my-jobs';

/** Default jobs live in this browser until accounts exist. */
export function loadMyJobs(): string[] {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		return Array.isArray(saved) ? [...new Set(saved.filter((j): j is string => typeof j === 'string' && isJob(j)))] : [];
	} catch {
		return [];
	}
}
export function saveMyJobs(jobs: string[]) {
	try {
		localStorage.setItem(KEY, JSON.stringify(jobs));
		return true;
	} catch {
		return false;
	}
}
