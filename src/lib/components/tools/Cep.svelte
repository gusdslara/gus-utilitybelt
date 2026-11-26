<script lang="ts">
	import { onDestroy } from 'svelte';
	import { t } from '#lib/i18n/index.svelte.ts';
	import { generateCep, lookupCep, states, type PostalAddress } from '#lib/tools/cep.ts';
	import CopyButton from './CopyButton.svelte';

	let mode = $state<'cep' | 'address'>('cep');
	let cep = $state('');
	let uf = $state('SP');
	let city = $state('');
	let street = $state('');
	let rows = $state<PostalAddress[]>([]);
	let status = $state<'idle' | 'loading' | 'empty' | 'error'>('idle');
	let request: AbortController | undefined;
	function reset() {
		request?.abort();
		request = undefined;
		rows = [];
		status = 'idle';
	}
	onDestroy(() => request?.abort());
	const valid = $derived(mode === 'cep' ? /^\d{5}-?\d{3}$/.test(cep.trim()) : city.trim().length >= 3 && street.trim().length >= 3);
	async function search(event: SubmitEvent) {
		event.preventDefault();
		if (!valid) return;
		reset();
		const controller = new AbortController();
		request = controller;
		status = 'loading';
		const timeout = setTimeout(() => controller.abort(), 12000);
		try {
			const found = await lookupCep(mode === 'cep' ? [cep.trim().replace('-', '')] : [uf, city.trim(), street.trim()], controller.signal);
			if (request !== controller) return;
			rows = found;
			status = found.length ? 'idle' : 'empty';
		} catch {
			if (request === controller) status = 'error';
		} finally {
			clearTimeout(timeout);
		}
	}
</script>

<div class="stack">
	<div class="row">
		<div class="seg" role="group" aria-label={t('common.mode')}>
			<button aria-pressed={mode === 'cep'} onclick={() => { reset(); mode = 'cep'; }}>CEP → {t('postal.address')}</button>
			<button aria-pressed={mode === 'address'} onclick={() => { reset(); mode = 'address'; }}>{t('postal.address')} → CEP</button>
		</div>
	</div>
	<form class="stack" onsubmit={search} oninput={reset}>
		{#if mode === 'cep'}
			<label class="field"><span class="label">CEP</span><input class="input mono" bind:value={cep} inputmode="numeric" placeholder="01001-000" maxlength="9" /></label>
		{:else}
			<div class="grid-2">
				<label class="field"><span class="label">UF</span><select class="input" bind:value={uf}>{#each states as state}<option>{state}</option>{/each}</select></label>
				<label class="field"><span class="label">{t('postal.city')}</span><input class="input" bind:value={city} placeholder="São Paulo" /></label>
			</div>
			<label class="field"><span class="label">{t('postal.street')}</span><input class="input" bind:value={street} placeholder="Praça da Sé" /></label>
			<p class="hint">{t('postal.minimum')}</p>
		{/if}
		<div class="row">
			<button class="btn primary" disabled={!valid || status === 'loading'}>{t('postal.search')}</button>
			{#if mode === 'cep'}
				<button class="btn" type="button" onclick={() => { reset(); cep = generateCep(); }}>{t('postal.generate')}</button>
			{/if}
		</div>
	</form>
	<div aria-live="polite">
		{#if status === 'loading'}{t('common.loading')}
		{:else if status === 'empty'}{t('postal.empty')}
		{:else if status === 'error'}<p class="error">{t('postal.error')}</p>
		{/if}
	</div>
	{#each rows as row}
		<div class="out"><strong>{row.cep}</strong> · {[row.logradouro, row.complemento, row.bairro, row.localidade + '/' + row.uf].filter(Boolean).join(', ')}
			<CopyButton text={row.cep} label={t('textTools.copyPart', { part: 'CEP' })} />
		</div>
	{/each}
</div>
