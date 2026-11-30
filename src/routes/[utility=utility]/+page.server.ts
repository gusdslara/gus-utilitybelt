import { utilities } from '#lib/seo/utilities.ts';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
export const entries = () => utilities.map(({ slug }) => ({ utility: slug }));
export const load: PageServerLoad = ({ params }) => ({
	entry: utilities.find(({ slug }) => slug === params.utility) ?? error(404)
});
