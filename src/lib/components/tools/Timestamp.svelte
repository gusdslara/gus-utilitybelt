<script lang="ts">
	import { i18n, t } from '#lib/i18n/index.svelte.ts';
	import { currentPickerValue, epochValues, EPOCH_UNITS, parseEpoch, parsePickerDate, type EpochUnit } from '#lib/tools/time.ts';
	import CopyButton from './CopyButton.svelte';

	let mode = $state<'epoch' | 'date'>('epoch');
	let epoch = $state('');
	let dateInput = $state('');
	let unit = $state<EpochUnit>('auto');
	let basis = $state<'local' | 'utc'>('local');

	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	const date = $derived(mode === 'epoch' ? parseEpoch(epoch, unit) : parsePickerDate(dateInput, basis === 'utc'));
	const invalid = $derived(!!(mode === 'epoch' ? epoch.trim() : dateInput) && !date);
	const display = $derived.by(() => {
		if (!date) return null;
		const format = (timeZone: string) => new Intl.DateTimeFormat(i18n.tag, {
			dateStyle: 'long', timeStyle: 'long', timeZone
		}).format(date);
		const { unixSeconds, unixMilliseconds } = epochValues(date);
		return {
			utc: format('UTC'), local: format(zone), iso: date.toISOString(),
			seconds: String(unixSeconds), milliseconds: String(unixMilliseconds)
		};
	});

	function now() {
		if (mode === 'date') dateInput = currentPickerValue(basis === 'utc');
		else if (unit === 'seconds') epoch = String(Math.floor(Date.now() / 1000));
		else epoch = String(Date.now());
	}
</script>

<div class="stack">
	<div class="row">
		<div class="seg" role="group" aria-label={t('common.mode')}>
			<button aria-pressed={mode === 'epoch'} onclick={() => (mode = 'epoch')}>{t('systemTools.time.toDate')}</button>
			<button aria-pressed={mode === 'date'} onclick={() => (mode = 'date')}>{t('systemTools.time.toEpoch')}</button>
		</div>
		<button class="btn" onclick={now}>{t('systemTools.time.now')}</button>
	</div>
	<div class="grid-2">
		{#if mode === 'epoch'}
			<label class="field">
				<span class="label">Timestamp (Epoch)</span>
				<input class="input mono" inputmode="decimal" bind:value={epoch} placeholder="1732478400" spellcheck="false" aria-invalid={invalid} />
			</label>
			<label class="field">
				<span class="label">{t('systemTools.time.unit')}</span>
				<select class="input" bind:value={unit}>
					{#each EPOCH_UNITS as id}<option value={id}>{t(`systemTools.time.units.${id}`)}</option>{/each}
				</select>
			</label>
		{:else}
			<label class="field">
				<span class="label">{t('systemTools.time.date')}</span>
				<input class="input mono" type="datetime-local" step="1" bind:value={dateInput} aria-invalid={invalid} />
			</label>
			<label class="field">
				<span class="label">{t('systemTools.time.basis')}</span>
				<select class="input" bind:value={basis}>
					<option value="local">{t('systemTools.time.local', { zone })}</option>
					<option value="utc">UTC</option>
				</select>
			</label>
		{/if}
	</div>
	{#if invalid}
		<p class="error" role="status">{t(mode === 'epoch' ? 'systemTools.time.invalidEpoch' : 'systemTools.time.invalidDate')}</p>
	{:else if display}
		<div class="grid-2">
			{@render result('UTC', display.utc, display.iso)}
			{@render result(t('systemTools.time.local', { zone }), display.local)}
			{@render result(t('systemTools.time.unixSeconds'), display.seconds)}
			{@render result(t('systemTools.time.unixMilliseconds'), display.milliseconds)}
		</div>
	{/if}
</div>

{#snippet result(label: string, value: string, copy = value)}
	<div class="field">
		<span class="label">{label}</span>
		<output class="out" aria-live="polite" title={copy}>{value}</output>
		<div class="row">
			<CopyButton text={copy} label={t('textTools.copyPart', { part: label })} />
		</div>
	</div>
{/snippet}
