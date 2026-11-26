<script lang="ts">
	import { Plus, Trash2 } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.svelte.ts';
	import { buildUrlQuery, parseUrlQuery, type QueryParameter } from '#lib/tools/url-query.ts';
	import CopyButton from './CopyButton.svelte';

	let source = $state('');
	let rows = $state<QueryParameter[]>([]);
	let parsed = $state.raw(parseUrlQuery(''));
	const output = $derived(buildUrlQuery(parsed, rows));

	function load(value: string) {
		source = value;
		parsed = parseUrlQuery(value);
		rows = parsed.parameters.map((parameter) => ({ ...parameter }));
	}
</script>

<div class="stack">
	<label class="field">
		<span class="label">{t('systemTools.query.source')}</span>
		<textarea class="textarea compact" rows="3" value={source} oninput={(event) => load(event.currentTarget.value)} placeholder="https://example.com/?busca=caf%C3%A9&tag=web&tag=api" spellcheck="false" autocapitalize="off"></textarea>
	</label>
	{#if parsed.original}
		{#if rows.length}
			<table aria-label={t('systemTools.query.parameters')}>
				<thead>
					<tr><th scope="col">{t('systemTools.query.key')}</th><th scope="col">{t('systemTools.query.value')}</th><th scope="col" class="actions"></th></tr>
				</thead>
				<tbody>
					{#each rows as row, i (row)}
						<tr>
							<td><input class="input mono" bind:value={row.key} aria-label={t('systemTools.query.keyRow', { row: i + 1 })} spellcheck="false" /></td>
							<td><input class="input mono" bind:value={row.value} aria-label={t('systemTools.query.valueRow', { row: i + 1 })} spellcheck="false" /></td>
							<td><button class="btn icon" onclick={() => rows.splice(i, 1)} aria-label={t('systemTools.query.remove', { row: i + 1 })}><Trash2 size={16} /></button></td>
						</tr>
					{/each}
				</tbody>
			</table>
		{:else}
			<p class="hint">{t('systemTools.query.empty')}</p>
		{/if}
		<div class="row">
			<button class="btn" onclick={() => rows.push({ key: '', value: '' })}><Plus size={16} /> {t('systemTools.query.add')}</button>
			<button class="btn" onclick={() => load('')}>{t('common.clear')}</button>
		</div>
		<label class="field">
			<span class="label">{t('common.result')}</span>
			<textarea class="textarea compact" rows="3" value={output} readonly spellcheck="false"></textarea>
		</label>
		<div class="row"><CopyButton text={output} remember={false} /></div>
	{/if}
</div>

<style>
	.compact { min-height: 5rem; }
	table { width: 100%; table-layout: fixed; border-collapse: collapse; }
	th, td { padding: 4px 4px 4px 0; text-align: left; }
	th { font-size: 0.85rem; color: var(--text-2); font-weight: 600; }
	.actions { width: 2.4rem; }
</style>
