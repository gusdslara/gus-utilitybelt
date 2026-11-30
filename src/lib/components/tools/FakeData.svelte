<script lang="ts">
	import { Download, Plus, Trash2 } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.svelte.ts';
	import {
		DEFAULT_FAKE_FIELDS, FAKE_FIELD_TYPES, MAX_FAKE_FIELDS, MAX_FAKE_KEY, MAX_FAKE_RECORDS, MAX_FIXED_TEXT,
		generateFakeData, validateFakeData, type FakeField, type FakeRecord
	} from '#lib/tools/fake-data.ts';

	const previewLimit = 10;
	let fields = $state<(FakeField & { id: number })[]>(DEFAULT_FAKE_FIELDS.map((field, id) => ({ ...field, id })));
	let nextId = DEFAULT_FAKE_FIELDS.length;
	let count = $state<number | undefined>(10);
	let snapshot = $state.raw<{ signature: string; records: FakeRecord[] } | null>(null);

	const schema = $derived(fields.map(({ key, type, value }) =>
		type === 'text' ? { key: key.trim(), type, value: value ?? '' } : { key: key.trim(), type }
	));
	const issue = $derived(validateFakeData(count, schema));
	const signature = $derived(JSON.stringify({ count, fields: schema }));
	const records = $derived(snapshot?.signature === signature ? snapshot.records : null);
	const preview = $derived(records ? JSON.stringify(records.slice(0, previewLimit), null, 2) : '');
	const hasCards = $derived(fields.some(({ type }) => type === 'card'));

	function addField() {
		if (fields.length >= MAX_FAKE_FIELDS) return;
		const prefix = t('fakeData.newKey');
		let number = fields.length + 1;
		while (fields.some(({ key }) => key.trim() === prefix + number)) number++;
		fields.push({ id: nextId++, key: prefix + number, type: 'text', value: '' });
	}

	function generate() {
		if (issue || count === undefined) return null;
		const generated = generateFakeData(count, schema);
		snapshot = { signature, records: generated };
		return generated;
	}

	function downloadJson() {
		const data = records ?? generate();
		if (!data) return;
		const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		Object.assign(document.createElement('a'), { href: url, download: 'dados-ficticios.json' }).click();
		setTimeout(() => URL.revokeObjectURL(url), 30_000);
	}
</script>

<div class="grid-2">
	<div class="stack settings">
		<label class="field count">
			<span class="label">{t('fakeData.count')}</span>
			<input class="input" type="number" min="1" max={MAX_FAKE_RECORDS} step="1" bind:value={count} />
		</label>
		<div class="field">
			<div class="columns" aria-hidden="true">
				<span class="label">{t('fakeData.key')}</span>
				<span class="label">{t('fakeData.type')}</span>
			</div>
			{#each fields as field, i (field.id)}
				<div class="columns">
					<input class="input mono" bind:value={field.key} maxlength={MAX_FAKE_KEY} spellcheck="false"
						aria-label={t('fakeData.keyRow', { row: i + 1 })} />
					<select class="input" bind:value={field.type} aria-label={t('fakeData.typeRow', { row: i + 1 })}>
						{#each FAKE_FIELD_TYPES as type}<option value={type}>{t(`fakeData.types.${type}`)}</option>{/each}
					</select>
					<button class="btn icon" onclick={() => fields.splice(i, 1)} aria-label={t('fakeData.remove', { row: i + 1 })}>
						<Trash2 size={16} />
					</button>
					{#if field.type === 'text'}
						<label class="field fixed-value">
							<span class="label">{t('fakeData.fixedValue')}</span>
							<input class="input" bind:value={field.value} maxlength={MAX_FIXED_TEXT} />
						</label>
					{/if}
				</div>
			{/each}
		</div>
		<div class="row">
			<button class="btn" onclick={addField} disabled={fields.length >= MAX_FAKE_FIELDS}><Plus size={16} /> {t('fakeData.add')}</button>
		</div>
		{#if issue}
			<p class="error" role="status">{t(`fakeData.errors.${issue.code}`, { row: 'row' in issue ? issue.row : 0, maxRecords: MAX_FAKE_RECORDS, maxFields: MAX_FAKE_FIELDS, maxKey: MAX_FAKE_KEY, maxText: MAX_FIXED_TEXT })}</p>
		{/if}
		{#if hasCards}
			<p class="hint">{t('fakeData.cardHint')} <a href="https://docs.stripe.com/testing#cards" target="_blank" rel="noreferrer">Stripe</a>.</p>
		{/if}
	</div>
	<div class="stack results">
		<label class="field">
			<span class="label">{t('fakeData.preview')}</span>
			<textarea class="textarea" rows="14" value={preview} readonly spellcheck="false"></textarea>
		</label>
		{#if records}
			<p class="hint" role="status">{t('fakeData.previewCount', { shown: Math.min(previewLimit, records.length), total: records.length })}</p>
		{/if}
		<div class="row">
			<button class="btn" onclick={generate} disabled={!!issue}>{t('fakeData.generate')}</button>
			<button class="btn primary" onclick={downloadJson} disabled={!!issue}><Download size={16} /> {t('fakeData.download')}</button>
		</div>
	</div>
</div>

<style>
	.settings, .results { min-width: 0; align-content: start; }
	.count { width: min(100%, 12rem); }
	.columns { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) auto; gap: 6px; align-items: center; }
	.columns[aria-hidden='true'] { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) 32px; }
	.columns .input { min-width: 0; }
	.fixed-value { grid-column: 1 / -1; margin-bottom: 5px; }
	.hint a { color: inherit; text-decoration: underline; }
</style>
