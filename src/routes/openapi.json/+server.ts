import { openapiJson } from '#lib/ai/docs.ts';

export const prerender = true;

export function GET() {
	return new Response(JSON.stringify(openapiJson(), null, 2), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
