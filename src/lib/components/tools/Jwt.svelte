<script lang="ts">
	import { decodeJwt } from '#lib/tools/encoding.ts';
	import { i18n, t } from '#lib/i18n/index.svelte.ts';
	import CopyButton from './CopyButton.svelte';

	let token = $state('');
	const decoded = $derived.by(() => {
		if (!token.trim()) return null;
		try {
			return { data: decodeJwt(token) };
		} catch {
			return { error: true };
		}
	});
	const expiry = $derived(decoded?.data?.times.expiresAt);
	const expiryLabel = $derived(expiry && new Intl.DateTimeFormat(i18n.tag, {
		dateStyle: 'long', timeStyle: 'long', timeZone: 'UTC'
	}).format(new Date(expiry)));
</script>

<div class="stack">
	<label class="field">
		<span class="label">{t('textTools.jwt.token')}</span>
		<textarea class="textarea" rows="3" bind:value={token} placeholder="eyJ….eyJ….…" spellcheck="false" autocomplete="off" autocapitalize="off" aria-invalid={decoded?.error ?? false}></textarea>
	</label>
	<p class="hint">{t('textTools.jwt.hint')}</p>
	{#if decoded?.error}
		<p class="error" role="status">{t('textTools.jwt.invalid')}</p>
	{:else if decoded?.data}
		{@const data = decoded.data}
		<div class="row">
			<span class="label">{t('textTools.jwt.expires')}</span>
			{#if expiry && expiryLabel}
				<time datetime={expiry}>{expiryLabel}</time>
				{#if data.expired}<span class="error">{t('textTools.jwt.expired')}</span>{/if}
			{:else}
				<span class="muted">{t('textTools.jwt.missingExpiry')}</span>
			{/if}
		</div>
		<div class="grid-2">
			{@render section(t('textTools.jwt.header'), JSON.stringify(data.header, null, 2))}
			{@render section(t('textTools.jwt.payload'), JSON.stringify(data.payload, null, 2))}
		</div>
		{@render section(t('textTools.jwt.signature'), data.signature)}
	{/if}
</div>

{#snippet section(label: string, value: string)}
	<div class="field">
		<label class="field">
			<span class="label">{label}</span>
			<textarea class="textarea" rows={Math.min(10, Math.max(2, value.split('\n').length))} value={value || t('common.none')} readonly spellcheck="false"></textarea>
		</label>
		<div class="row"><CopyButton text={value} label={t('textTools.copyPart', { part: label })} remember={false} /></div>
	</div>
{/snippet}
