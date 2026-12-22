import { appActions } from '#lib/ai/app-actions.ts';
import { toolsJson } from '#lib/ai/docs.ts';
import { SITE_URL } from '#lib/seo/site.ts';

export const prerender = true;

export function GET() {
	return new Response(JSON.stringify(toolsJson(SITE_URL, appActions), null, 2), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
