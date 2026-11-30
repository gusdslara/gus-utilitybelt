export const EPOCH_UNITS = ['auto', 'seconds', 'milliseconds'] as const;
export type EpochUnit = (typeof EPOCH_UNITS)[number];
const EPOCH = /^[+-]?\d+(\.\d+)?$/;

export function parseEpoch(value: string, unit: EpochUnit = 'auto'): Date | null {
	const text = value.trim();
	if (!EPOCH.test(text)) return null;
	const number = Number(text);
	const seconds = unit === 'seconds' || (unit === 'auto' && Math.abs(number) < 1e11);
	const date = new Date(seconds ? number * 1000 : number);
	return Number.isNaN(date.getTime()) ? null : date;
}

export function parseTimestamp(value: string, unit: EpochUnit = 'auto'): Date | null {
	const text = value.trim();
	if (!text) return null;
	if (EPOCH.test(text)) return parseEpoch(text, unit);
	const date = new Date(text);
	return Number.isNaN(date.getTime()) ? null : date;
}

export function epochValues(date: Date) {
	const unixMilliseconds = date.getTime();
	return { unixSeconds: Math.floor(unixMilliseconds / 1000), unixMilliseconds };
}

function pickerValue(date: Date, utc: boolean): string {
	const year = utc ? date.getUTCFullYear() : date.getFullYear();
	const parts = utc
		? [date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds()]
		: [date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()];
	const [month, day, hour, minute, second] = parts.map((part) => String(part).padStart(2, '0'));
	return `${String(year).padStart(4, '0')}-${month}-${day}T${hour}:${minute}:${second}`;
}

export function parsePickerDate(value: string, utc: boolean): Date | null {
	const date = parseTimestamp(utc ? value + 'Z' : value);
	if (!date) return null;
	const wholeSeconds = value.split('.')[0];
	const expected = /T\d{2}:\d{2}$/.test(wholeSeconds) ? wholeSeconds + ':00' : wholeSeconds;
	// Calendar rollover and skipped local hours must not silently change the input.
	return pickerValue(date, utc) === expected ? date : null;
}

export function currentPickerValue(utc: boolean): string {
	return pickerValue(new Date(), utc);
}
