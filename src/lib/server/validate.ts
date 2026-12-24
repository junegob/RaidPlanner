import { isJob, JOBS } from '../jobs.ts';
import { isTimezone } from '../time.ts';

/** Collects form values and the first thing that is wrong with them. */
export class Form {
	problem: string | null = null;
	constructor(private data: FormData) {}

	private fail(message: string) {
		this.problem ??= message;
	}
	private raw(name: string) {
		const value = this.data.get(name);
		return typeof value === 'string' ? value : '';
	}
	text(name: string, label: string, max: number, required = true) {
		const value = this.raw(name).replace(/\r\n/g, '\n').trim();
		if (required && !value) this.fail(`Fill in the ${label}.`);
		if (value.length > max) this.fail(`The ${label} can be up to ${max} characters.`);
		// eslint-disable-next-line no-control-regex
		if (/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)) this.fail(`The ${label} contains characters that cannot be used.`);
		return value;
	}
	password(name: string, label: string, min: number, required = true) {
		const value = this.raw(name);
		if (!value && !required) return '';
		if (value.length < min) this.fail(`The ${label} needs at least ${min} characters.`);
		if (value.length > 200) this.fail(`The ${label} is too long.`);
		return value;
	}
	oneOf(name: string, label: string, allowed: readonly number[]) {
		const value = Number(this.raw(name));
		if (!allowed.includes(value)) this.fail(`Choose the ${label}.`);
		return value;
	}
	perWeek() {
		const counts = [1, 2, 3, 4, 5, 6, 7];
		const min = this.oneOf('perWeekMin', 'minimum raids per week', counts);
		const max = this.oneOf('perWeekMax', 'maximum raids per week', counts);
		if (min > max) this.fail('The minimum raids per week cannot be higher than the maximum.');
		return { min, max };
	}
	timezone(name = 'timezone') {
		const value = this.raw(name);
		if (!isTimezone(value)) this.fail('Choose a time zone.');
		return value;
	}
	jobs(name = 'jobs') {
		const value = this.raw(name).split(',').filter(Boolean);
		if (!value.length) this.fail('Choose at least one job.');
		if (value.length > JOBS.length || new Set(value).size !== value.length || !value.every(isJob)) this.fail('The list of jobs is not valid.');
		return value;
	}
	free(name = 'free') {
		const value = this.raw(name);
		if (!/^[01]{336}$/.test(value)) this.fail('The availability is not valid.');
		else if (!value.includes('1')) this.fail('Mark at least one time when you are free.');
		return value;
	}
	link(name: string) {
		const value = this.raw(name).trim();
		try {
			const url = new URL(value);
			if (url.protocol === 'https:' && !url.username && !url.password && url.href.length <= 500) return url.href;
		} catch {
			// handled below
		}
		this.fail('The link must be complete and start with https://.');
		return '';
	}
	fflogs(name = 'fflogs') {
		const value = this.raw(name).trim();
		if (!value) return null;
		try {
			const url = new URL(value);
			if (url.protocol === 'https:' && /^(www\.)?fflogs\.com$/.test(url.host) && !url.username && value.length <= 300) return url.href;
		} catch {
			// handled below
		}
		this.fail('The FFLogs link must start with https://www.fflogs.com/.');
		return null;
	}
}

export const RAID_MINUTES = [60, 90, 120, 150, 180, 210, 240, 300, 360];
