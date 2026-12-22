import { appActions } from '#lib/ai/app-actions.ts';
import { llmsTxt } from '#lib/ai/docs.ts';
import { llmsImageSection, llmsMotionSection } from '#lib/seo/llms.ts';

import { utilities } from '#lib/seo/utilities.ts';
import { SITE_URL, abs } from '#lib/seo/site.ts';
export const prerender = true;

export function GET() {
	return new Response(`${llmsTxt(SITE_URL, appActions)}\n\n## Ferramentas locais\n${utilities.map(p => `- [${p.title}](${abs(p.slug)}): ${p.description}`).join('\n')}\n\n${llmsImageSection()}\n\n${llmsMotionSection()}\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
