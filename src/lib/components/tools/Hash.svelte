<script lang="ts">
	import { t } from '#lib/i18n/index.svelte.ts';
	import { generatePassword, uuidV4, uuidV7 } from '#lib/tools/gen.ts';
	import { hashText } from '#lib/tools/hash.ts';
	import CopyButton from './CopyButton.svelte';

	const algorithms = ['SHA-256', 'MD5'] as const;
	type Algorithm = (typeof algorithms)[number];
	type Generator = 'v4' | 'v7' | 'password';
	let input = $state('');
	let algorithm = $state<Algorithm>('SHA-256');
	let hash = $state('');
	let pending = $state(false);
	let error = $state(false);
	let request = 0;
	let generated = $state<{ kind: Generator; value: string } | null>(null);

	function resetHash() {
		request++;
		hash = '';
		pending = false;
		error = false;
	}

	async function calculate() {
		const id = ++request;
		pending = true;
		error = false;
		try {
			const result = await hashText(input, algorithm);
			if (id === request) hash = result;
		} catch {
			if (id === request) error = true;
		} finally {
			if (id === request) pending = false;
		}
	}

	function generate(kind: Generator) {
		const value = kind === 'v4' ? uuidV4() : kind === 'v7' ? uuidV7() : generatePassword({
			length: 24, lower: true, upper: true, digits: true, symbols: true, noAmbiguous: false, noRepeat: false
		});
		generated = { kind, value };
	}
</script>

<div class="grid-2">
	<section class="stack">
		<h3 class="panel-title">{t('textTools.hash.digest')}</h3>
		<div class="row">
			<div class="seg" role="group" aria-label={t('tools.hmac.algorithm')}>
				{#each algorithms as id}
					<button aria-pressed={algorithm === id} onclick={() => { algorithm = id; resetHash(); }}>{id}</button>
				{/each}
			</div>
		</div>
		<label class="field">
			<span class="label">{t('textTools.input')}</span>
			<textarea class="textarea" rows="4" bind:value={input} oninput={resetHash} spellcheck="false"></textarea>
		</label>
		{#if algorithm === 'MD5'}<p class="hint">{t('textTools.hash.md5Hint')}</p>{/if}
		{#if error}<p class="error" role="status">{t('textTools.hash.error')}</p>{/if}
		<div class="field">
			<span class="label">{t('textTools.hash.hex')}</span>
			<output class="out" aria-live="polite">{hash || '—'}</output>
		</div>
		<div class="row">
			<button class="btn" onclick={calculate} disabled={pending}>{t(pending ? 'common.loading' : 'textTools.hash.calculate')}</button>
			<CopyButton text={hash} />
		</div>
	</section>
	<section class="stack">
		<h3 class="panel-title">{t('textTools.hash.generators')}</h3>
		<div class="row">
			<button class="btn" onclick={() => generate('v4')}>UUID v4</button>
			<button class="btn" onclick={() => generate('v7')}>UUID v7</button>
			<button class="btn" onclick={() => generate('password')}>{t('textTools.hash.password')}</button>
		</div>
		<div class="field">
			<span class="label">{t('common.result')}</span>
			<output class="out" aria-live="polite">{generated?.value || '—'}</output>
		</div>
		<div class="row"><CopyButton text={generated?.value ?? ''} remember={generated?.kind !== 'password'} /></div>
	</section>
</div>

<style>
	section { align-content: start; min-width: 0; }
	h3 { margin: 0; }
</style>
