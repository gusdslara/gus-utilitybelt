<script lang="ts">
	import { t } from '#lib/i18n/index.svelte.ts';
	import { convertBase64, convertUrl, convertHtml, convertString, type ConversionMode, type TextFormat } from '#lib/tools/encoding.ts';
	import CopyButton from './CopyButton.svelte';

	const formats = ['base64', 'url', 'html', 'string'] as const;
	const converters = { base64: convertBase64, url: convertUrl, html: convertHtml, string: convertString };
	let format = $state<TextFormat>('base64');
	let mode = $state<ConversionMode>('encode');
	let input = $state('');

	const conversion = $derived.by(() => {
		if (!input && (format !== 'string' || mode === 'decode')) return { output: '' };
		try {
			return { output: converters[format](input, mode) };
		} catch {
			return { output: '', error: true };
		}
	});
</script>

<div class="stack">
	<div class="row">
		<div class="seg" role="group" aria-label={t('textTools.encode.format')}>
			{#each formats as id}
				<button aria-pressed={format === id} onclick={() => (format = id)}>{t(`textTools.encode.formats.${id}`)}</button>
			{/each}
		</div>
		<div class="seg" role="group" aria-label={t('common.mode')}>
			<button aria-pressed={mode === 'encode'} onclick={() => (mode = 'encode')}>{t('textTools.encode.encode')}</button>
			<button aria-pressed={mode === 'decode'} onclick={() => (mode = 'decode')}>{t('textTools.encode.decode')}</button>
		</div>
	</div>
	<div class="grid-2">
		<label class="field">
			<span class="label">{t('textTools.input')}</span>
			<textarea class="textarea" rows="7" bind:value={input} spellcheck="false" autocapitalize="off" aria-invalid={conversion.error ?? false}></textarea>
		</label>
		<label class="field">
			<span class="label">{t('common.result')}</span>
			<textarea class="textarea" rows="7" value={conversion.output} readonly spellcheck="false"></textarea>
		</label>
	</div>
	{#if conversion.error}
		<p class="error" role="status">{t(`textTools.encode.errors.${format}`)}</p>
	{/if}
	{#if format === 'string'}
		<p class="hint">{t('textTools.encode.stringHint')}</p>
	{/if}
	<div class="row">
		<CopyButton text={conversion.output} />
		<button class="btn" disabled={!input} onclick={() => (input = '')}>{t('common.clear')}</button>
	</div>
</div>
