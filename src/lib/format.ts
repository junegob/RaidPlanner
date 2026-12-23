export function duration(minutes: number) {
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	return [h && `${h} ${h === 1 ? 'hour' : 'hours'}`, m && `${m} minutes`].filter(Boolean).join(' ');
}
export const zoneName = (zone: string) => zone.split('/').at(-1)!.replaceAll('_', ' ');
export const listNames = (names: string[]) =>
	names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
