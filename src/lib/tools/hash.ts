import { toHex, toBase64 } from './gen.ts';
import { base64ToBytes, toBase64Url } from './encoding.ts';

export const HASH_ALGORITHMS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512', 'MD5'] as const;
export type HashAlgorithm = (typeof HASH_ALGORITHMS)[number];

export async function hashText(text: string, algorithm: HashAlgorithm, encoding = 'hex'): Promise<string> {
	const bytes = new TextEncoder().encode(text);
	if (algorithm === 'MD5') {
		const { default: md5 } = await import('crypto-js/md5.js');
		const utf8 = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
		const hex = md5(utf8).toString();
		if (encoding === 'hex') return hex;
		const digest = Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
		const base64 = toBase64(digest.buffer);
		return encoding === 'base64url' ? toBase64Url(base64) : base64;
	}
	const digest = await crypto.subtle.digest(algorithm, bytes);
	if (encoding === 'hex') return toHex(digest);
	const base64 = toBase64(digest);
	return encoding === 'base64url' ? toBase64Url(base64) : base64;
}
