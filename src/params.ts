import { utilities } from '#lib/seo/utilities.ts';
import type { ParamMatcher } from '@sveltejs/kit/params';

const slugs = new Set(utilities.map(({ slug }) => slug));
export const params = {
	utility: {
		'~standard': {
			version: 1, vendor: 'gus-utilitybelt',
			validate: (value: unknown) => typeof value === 'string' && slugs.has(value)
				? { value } : { issues: [{ message: 'Ferramenta desconhecida' }] }
		}
	}
} satisfies Record<string, ParamMatcher>;
