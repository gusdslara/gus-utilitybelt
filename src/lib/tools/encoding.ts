import { decodeHTML, encodeHTML } from 'entities';
import { ActionError } from '../ai/schema.ts';
import { toBase64 } from './gen.ts';

export type ConversionMode = 'encode' | 'decode';
export type TextFormat = 'base64' | 'url' | 'html' | 'string';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function toBase64Url(base64: string): string {
	return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64ToBytes(text: string): Uint8Array {
	const normalized = text.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '');
	// atob accepts both padded and unpadded strings and rejects malformed padding.
	return Uint8Array.from(atob(normalized), (char) => char.charCodeAt(0));
}

export function convertBase64(text: string, mode: ConversionMode, urlSafe = false): string {
	if (mode === 'decode') {
		try {
			return decoder.decode(base64ToBytes(text));
		} catch {
			throw new ActionError('Input is not valid Base64 (or does not decode to UTF-8 text).', 'invalid_input');
		}
	}
	const result = toBase64(encoder.encode(text).buffer);
	return urlSafe ? toBase64Url(result) : result;
}

export function convertUrl(text: string, mode: ConversionMode, component = true): string {
	try {
		if (mode === 'decode') return component ? decodeURIComponent(text.replace(/\+/g, ' ')) : decodeURI(text);
		return component ? encodeURIComponent(text) : encodeURI(text);
	} catch {
		throw new ActionError('Malformed percent-encoding.', 'invalid_input');
	}
}

export function convertHtml(text: string, mode: ConversionMode): string {
	return mode === 'encode' ? encodeHTML(text) : decodeHTML(text);
}

export function convertString(text: string, mode: ConversionMode): string {
	if (mode === 'encode') {
		return JSON.stringify(text).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
	}
	try {
		const value: unknown = JSON.parse(text);
		if (typeof value === 'string') return value;
	} catch {
		// Report the expected format for syntax errors and non-string JSON alike.
	}
	throw new ActionError('Expected a double-quoted JSON string literal.', 'invalid_input');
}

function parseJwtPart(part: string): Record<string, unknown> {
	try {
		const value: unknown = JSON.parse(decoder.decode(base64ToBytes(part)));
		if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, unknown>;
	} catch {
		// Both JWT segments must decode to JSON objects.
	}
	throw new ActionError('JWT header/payload is not valid Base64URL JSON.', 'invalid_input');
}

function jwtTime(value: unknown): string | undefined {
	if (typeof value !== 'number') return;
	const date = new Date(value * 1000);
	if (Number.isFinite(date.getTime())) return date.toISOString();
}

export function decodeJwt(token: string, allowMissingSignature = false) {
	const parts = token.trim().replace(/^Bearer\s+/i, '').split('.');
	if (parts.length !== 3 && !(allowMissingSignature && parts.length === 2)) {
		throw new ActionError('Not a JWT: expected header.payload.signature.', 'invalid_input');
	}
	const [encodedHeader, encodedPayload, signature = ''] = parts;
	const header = parseJwtPart(encodedHeader);
	const payload = parseJwtPart(encodedPayload);
	const expiresAt = jwtTime(payload.exp);
	return {
		header,
		payload,
		signature,
		signaturePresent: !!signature,
		verified: false,
		times: { issuedAt: jwtTime(payload.iat), notBefore: jwtTime(payload.nbf), expiresAt },
		expired: expiresAt ? Number(payload.exp) <= Date.now() / 1000 : null
	};
}
