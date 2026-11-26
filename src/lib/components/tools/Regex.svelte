<script module lang="ts">
	import type { RegexMode, TestCase } from '#lib/regex/evaluate.ts';

	let draft: {
		pattern: string; flags: string; text: string; replacement: string; cases: TestCase[];
		mode: RegexMode; guide: 'explain' | 'reference'; live: boolean; nextId: number;
	} | undefined;
</script>

<script lang="ts">
	import { onDestroy, onMount, tick } from 'svelte';
	import { ArrowDownToLine, ArrowDownUp, BookOpen, Braces, Check, FlaskConical, ListChecks, Play, Plus, Search, X } from '@lucide/svelte';
	import { t } from '#lib/i18n/index.svelte.ts';
	import { flagOptions, limits, type Range, type RegexFlag, type Result } from '#lib/regex/evaluate.ts';
	import { explainRegex, type Token } from '#lib/regex/explain.ts';
	import { defaultExample, exampleGroups, reference } from '#lib/regex/library.ts';
	import CopyButton from './CopyButton.svelte';
	import RegexPicker from './RegexPicker.svelte';

	const modes = [
		{ key: 'test', icon: FlaskConical },
		{ key: 'replace', icon: ArrowDownUp },
		{ key: 'cases', icon: ListChecks }
	] as const;
	const replacementTokens = [
		['$&', 'replaceWhole'], ['$1', 'replaceNumber'], ['$<name>', 'replaceNamed'],
		['$$', 'replaceDollar'], ['$`', 'replaceBefore'], ["$'", 'replaceAfter']
	] as const;
	const exampleEntries = exampleGroups.flatMap((group) => group.entries);
	type ExampleId = (typeof exampleEntries)[number]['id'];

	let nextId = 0;
	const sampleCases = (example: typeof defaultExample): TestCase[] => example.cases.map((entry) => ({ ...entry, id: nextId++ }));

	let pattern = $state(defaultExample.pattern);
	let flags = $state(defaultExample.flags);
	let text = $state(defaultExample.text);
	let replacement = $state(defaultExample.replacement);
	let cases = $state(sampleCases(defaultExample));
	let exampleId = $state<ExampleId>();
	let mode = $state<RegexMode>('test');
	let guide = $state<'explain' | 'reference'>('explain');
	let search = $state('');
	let live = $state(true);
	let run = $state(0);
	let mounted = $state(false);
	let result = $state<Result | null>(null);
	let status = $state<'idle' | 'running' | 'paused' | 'timeout' | 'failed'>('idle');
	let selected = $state(0);
	let patternInput: HTMLInputElement;
	let guidePanel: HTMLElement;
	let replacementInput = $state<HTMLInputElement>();

	const data = $derived(result?.kind === 'ready' ? result : null);
	const match = $derived(data?.matches[selected]);
	const selectedExample = $derived(exampleEntries.find((entry) => entry.id === exampleId));
	const exampleChoices = $derived(exampleGroups.map((group) => ({
		label: t(`regex.exampleGroups.${group.key}`),
		options: group.entries.map(({ id }) => ({ value: id, label: t(`regex.examples.${id}`) }))
	})));
	const matchChoices = $derived([{ options: (data?.matches ?? []).map((_, index) => ({
		value: index, label: t('regex.matchNumber', { number: index + 1 })
	})) }]);
	const syntax = $derived(explainRegex(pattern, flags));
	const options = $derived(reference.filter(([key, value]) =>
		`${value} ${t(`regex.syntax.${key}`)}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
	));
	const passed = $derived(data?.cases.filter((actual, index) => actual === cases[index]?.expected).length ?? 0);
	const segments = $derived.by(() => {
		let end = 0;
		const parts = (data?.matches ?? []).map((item, index) => {
			const before = text.slice(end, item.index);
			end = item.index + item.value.length;
			return { before, value: item.value, index };
		});
		return { parts, after: text.slice(end) };
	});

	onMount(() => {
		if (draft) ({ pattern, flags, text, replacement, cases, mode, guide, live, nextId } = draft);
		mounted = true;
	});
	onDestroy(() => {
		if (mounted) draft = { pattern, flags, text, replacement, cases: $state.snapshot(cases), mode, guide, live, nextId };
	});

	let handledRun = 0;
	$effect(() => {
		if (!mounted) return;
		const requested = run !== handledRun;
		handledRun = run;
		const payload = {
			pattern, flags, mode, text: mode === 'cases' ? '' : text,
			replacement: mode === 'replace' ? replacement : '',
			cases: mode === 'cases' ? cases.map((item) => ({ id: item.id, expected: item.expected, text: item.text })) : []
		};
		result = null;
		selected = 0;
		if (!payload.pattern) {
			status = 'idle';
			return;
		}
		if (!live && !requested) {
			status = 'paused';
			return;
		}

		status = 'running';
		let worker: Worker | undefined;
		let deadline: ReturnType<typeof setTimeout>;
		const debounce = setTimeout(() => {
			try {
				worker = new Worker(new URL('../../regex/regex.worker.ts', import.meta.url), { type: 'module' });
				worker.onmessage = ({ data }: MessageEvent<Result>) => {
					result = data;
					finish('idle');
				};
				worker.onerror = () => finish('failed');
				worker.onmessageerror = () => finish('failed');
				deadline = setTimeout(() => finish('timeout'), 1500);
				worker.postMessage(payload);
			} catch {
				finish('failed');
			}
		}, requested ? 0 : 180);

		function finish(next: typeof status) {
			clearTimeout(deadline);
			worker?.terminate();
			status = next;
		}

		return () => {
			clearTimeout(debounce);
			clearTimeout(deadline);
			worker?.terminate();
		};
	});

	function toggleFlag(flag: RegexFlag) {
		const enabled = flags.includes(flag);
		flags = flagOptions.filter((item) =>
			item === flag ? !enabled : flags.includes(item) &&
				!(flag === 'u' && item === 'v') && !(flag === 'v' && item === 'u')
		).join('');
	}

	function loadExample() {
		if (!selectedExample) return;
		const example = selectedExample.value;
		({ pattern, flags, text, replacement } = example);
		cases = sampleCases(example);
		run++;
	}

	function selectToken(start: number, end: number) {
		patternInput.focus();
		patternInput.setSelectionRange(start, end);
	}

	async function insert(input: HTMLInputElement, snippet: string, target: 'pattern' | 'replacement') {
		const value = input.value;
		const start = input.selectionStart ?? value.length;
		const end = input.selectionEnd ?? start;
		const placeholder = snippet.indexOf('…');
		const selectedText = value.slice(start, end);
		const insertion = placeholder >= 0 && selectedText ? snippet.replace('…', () => selectedText) : snippet;
		const next = value.slice(0, start) + insertion + value.slice(end);
		if (next.length > (target === 'pattern' ? limits.pattern : limits.replacement)) return;
		if (target === 'pattern') pattern = next;
		else replacement = next;
		await tick();
		input.focus();
		const caret = start + (placeholder < 0 ? insertion.length : placeholder);
		input.setSelectionRange(caret, caret + (placeholder < 0 ? 0 : selectedText.length || 1));
	}

	async function addCase() {
		const id = nextId++;
		cases = [...cases, { id, text: '', expected: true }];
		await tick();
		document.getElementById(`regex-case-${id}`)?.focus();
	}

	function describe(token: Token) {
		const count = token.value.match(/^\{(\d+)(?:,(\d*))?\}(\?)?$/);
		if (!count) return t(`regex.syntax.${token.kind}`);
		const [, min, max, lazy] = count;
		const description = max === undefined ? t('regex.syntax.exact', { min })
			: max === '' ? t('regex.syntax.atLeast', { min }) : t('regex.syntax.between', { min, max });
		return lazy ? `${description} · ${t('regex.syntax.lazy')}` : description;
	}

	function position(start: number, end: number) {
		return t('regex.range', { start, end });
	}

	function runShortcut(event: KeyboardEvent) {
		if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
			event.preventDefault();
			run++;
		}
	}
</script>

{#snippet captureValue(value: string | undefined, range: Range | undefined)}
	{#if value === undefined}<span class="muted">{t('regex.unmatched')}</span>
	{:else if !value}<span class="muted">{t('regex.emptyMatch')}</span>
	{:else}<code>{value}</code>{/if}
	{#if range}<small>{position(...range)}</small>{/if}
{/snippet}

{#snippet highlight()}
	<div class="field">
		<h3 class="section-title">{t('regex.highlight')}</h3>
		{#if text || segments.parts.length}
			<!-- Keep source whitespace contiguous between each interactive highlight. -->
			<div class="preview ub-scroll">{#each segments.parts as part (part.index)}{part.before}<button type="button" class="match-mark"
				aria-pressed={selected === part.index} aria-label={t('regex.matchNumber', { number: part.index + 1 }) + ' · ' + (part.value || t('regex.emptyMatch'))}
				onclick={() => (selected = part.index)}>{part.value || '│'}</button>{/each}{segments.after}</div>
		{:else}<p class="preview placeholder ub-scroll">{t('regex.empty')}</p>{/if}
	</div>
{/snippet}

<div class="lab tw:grid tw:min-w-0 tw:gap-3">
	<section class="composer tw:grid tw:min-w-0 tw:gap-3" aria-labelledby="regex-pattern-label">
		<div class="bar">
			<label class="section-title" id="regex-pattern-label" for="regex-pattern"><Braces size={17} /> {t('regex.pattern')}</label>
			<div class="actions">
				<span class="engine">JavaScript</span>
				<button type="button" class="mobile-guide btn ghost icon" aria-label={t('regex.reference')} onclick={() => guidePanel.focus()}><BookOpen size={17} /></button>
				<CopyButton text={data?.literal ?? ''} label={t('regex.copyPattern')} />
			</div>
		</div>
		<div class="expression" class:invalid={result?.kind === 'invalid'}>
			<span aria-hidden="true">/</span>
			<input id="regex-pattern" bind:this={patternInput} bind:value={pattern} placeholder={'\\d+'} maxlength={limits.pattern}
				aria-invalid={result?.kind === 'invalid'} aria-describedby="regex-status" spellcheck="false" autocapitalize="off" autocomplete="off" onkeydown={runShortcut} />
			<span aria-hidden="true">/{flags}</span>
		</div>
		<div class="bar controls">
			<div class="flags" role="group" aria-label={t('regex.flagsLabel')}>
				{#each flagOptions as flag (flag)}
					<button type="button" class="flag" aria-pressed={flags.includes(flag)} aria-label={`${flag} · ${t(`regex.flags.${flag}`)}`}
						title={t(`regex.flags.${flag}`)} onclick={() => toggleFlag(flag)}>{flag}</button>
				{/each}
			</div>
			<div class="actions">
				<label class="live"><input type="checkbox" role="switch" bind:checked={live} /> {t('regex.live')}</label>
				<button type="button" class="run" onclick={() => run++} aria-keyshortcuts="Control+Enter Meta+Enter"><Play size={14} /> {t('regex.run')}</button>
			</div>
		</div>
		<div class="examples tw:grid tw:gap-2">
			<div class="example-picker tw:grid tw:min-w-0 tw:items-center tw:gap-2">
				<span class="label">{t('regex.examplesTitle')}</span>
				<RegexPicker label={t('regex.examplesTitle')} placeholder={t('regex.examplesPlaceholder')}
					groups={exampleChoices} value={exampleId} onselect={(id) => (exampleId = id)}
					describedBy={selectedExample?.group === 'messages' ? 'regex-reply-hint' : undefined} />
				<button type="button" class="btn load-example" disabled={!selectedExample} onclick={loadExample}>
					<ArrowDownToLine size={15} aria-hidden="true" /> {t('regex.examplesLabel')}
				</button>
			</div>
			{#if selectedExample?.group === 'messages'}
				<p id="regex-reply-hint" class="note muted">{t('regex.replyHint')}</p>
			{/if}
		</div>
	</section>

	<div class="workspace tw:grid tw:items-start tw:gap-3">
		<section class="workbench" aria-label={t(`regex.${mode}`)}>
			<div class="workspace-bar">
				<div class="navigation work-nav" role="group" aria-label={t('regex.pattern')}>
					{#each modes as item (item.key)}
						<button type="button" aria-pressed={mode === item.key} onclick={() => (mode = item.key)}>
							<item.icon size={15} /> {t(`regex.${item.key}`)}
						</button>
					{/each}
				</div>
			</div>
			<div class="work-body tw:grid">
				<div id="regex-status" class="status" class:bad={result?.kind === 'invalid' || status === 'timeout' || status === 'failed'} role="status">
					{#if result?.kind === 'invalid'}
						<strong>{t('regex.invalid')}</strong> {result.message}
					{:else if status !== 'idle'}
						{t(`regex.${status}`)}
					{:else if !pattern}
						{t('regex.emptyPattern')}
					{:else if data && mode === 'cases' && cases.length}
						{t('regex.caseCount', { passed, total: cases.length })}
					{:else if data && mode !== 'cases'}
						<span class="dot" class:found={data.matches.length > 0}></span>
						{data.matches.length === 0 && !data.limited ? t('regex.noMatches') : data.matches.length === 1 ? t('regex.oneMatch') : t('regex.matchCount', { count: data.matches.length })}
						{#if data.limited}<span class="limit">{t('regex.limited')}</span>{/if}
					{/if}
				</div>

				{#if mode === 'cases'}
					<p class="muted note">{t(cases.length ? 'regex.caseHint' : 'regex.caseEmpty')}</p>
					{#each cases as item, index (item.id)}
						<div class="case">
							<div class="bar case-bar">
								<label class="label" for={`regex-case-${item.id}`}>{t('regex.caseText', { number: index + 1 })}</label>
								<div class="actions">
									{#if data}
										{@const success = data.cases[index] === item.expected}
										<span class:pass={success} class:fail={!success} class="verdict" title={t(data.cases[index] ? 'regex.actualYes' : 'regex.actualNo')}>
											{#if success}<Check size={14} />{:else}<X size={14} />{/if}
											{t(success ? 'regex.pass' : 'regex.fail')}
										</span>
									{/if}
									<button type="button" class="btn ghost icon" aria-label={t('regex.remove', { number: index + 1 })} onclick={() => (cases = cases.filter((entry) => entry.id !== item.id))}><X size={16} /></button>
								</div>
							</div>
							<textarea id={`regex-case-${item.id}`} class="textarea case-text ub-scroll" rows="2" maxlength={limits.text} bind:value={item.text} spellcheck="false" onkeydown={runShortcut}></textarea>
							<div class="expectation tw:grid tw:grid-cols-2 tw:gap-1" role="group" aria-label={t('regex.expected', { number: index + 1 })}>
								<button type="button" aria-pressed={item.expected} onclick={() => (item.expected = true)}>{t('regex.shouldMatch')}</button>
								<button type="button" aria-pressed={!item.expected} onclick={() => (item.expected = false)}>{t('regex.shouldNotMatch')}</button>
							</div>
						</div>
					{/each}
					<button type="button" class="btn add" disabled={cases.length >= limits.cases} onclick={addCase}><Plus size={16} /> {t('regex.add')}</button>
				{:else}
					<div class="test-panes" class:paired={mode === 'test' && !!data}>
						<label class="field input-field">
							<span class="section-title">{t('regex.text')}</span>
							<textarea class="textarea ub-scroll" bind:value={text} maxlength={limits.text} rows="4" placeholder={t('regex.empty')} spellcheck="false" onkeydown={runShortcut}></textarea>
						</label>
						{#if mode === 'test' && data}{@render highlight()}{/if}
					</div>

					{#if mode === 'replace'}
						<label class="field input-field">
							<span class="section-title">{t('regex.replacement')}</span>
							<input class="input mono" bind:this={replacementInput} bind:value={replacement} maxlength={limits.replacement} spellcheck="false" onkeydown={runShortcut} />
						</label>
						<div class="replacement-tokens">
							{#each replacementTokens as [value, label] (value)}
								<button type="button" class="chip mono" aria-label={`${t('regex.insert', { token: value })} · ${t(`regex.${label}`)}`}
									title={t(`regex.${label}`)} onclick={() => replacementInput && insert(replacementInput, value, 'replacement')}>{value}</button>
							{/each}
						</div>
						{#if data}
							<div class="field">
								<div class="bar">
									<h3 class="section-title">{t('regex.output')}</h3>
									<CopyButton text={data.replaced ?? ''} />
								</div>
								{#if data.replaced}<div class="preview ub-scroll">{data.replaced}</div>
								{:else}<p class="preview placeholder ub-scroll">{t(data.limited ? 'regex.limited' : data.replaced === null ? 'regex.outputLimit' : 'regex.emptyOutput')}</p>{/if}
							</div>
						{/if}
					{:else if data}
						{#if match}
							<section class="inspector" aria-label={t('regex.inspector')}>
								<div class="bar">
									<h3 class="section-title">{t('regex.inspector')}</h3>
									<div class="match-picker tw:min-w-0">
										<RegexPicker compact label={t('regex.highlight')} groups={matchChoices} value={selected}
											onselect={(index) => (selected = index)} />
									</div>
								</div>
								<dl class="ub-scroll">
									<div><dt><code>$&amp;</code></dt><dd>{@render captureValue(match.value, [match.index, match.index + match.value.length])}</dd></div>
									{#each match.captures as value, index (index)}
										<div><dt><code>${index + 1}</code></dt><dd>{@render captureValue(value, match.indices?.[index])}</dd></div>
									{/each}
									{#each match.named as [name, value] (name)}
										<div><dt><code>{`$<${name}>`}</code></dt><dd>{@render captureValue(value, match.namedIndices?.[name])}</dd></div>
									{/each}
								</dl>
								<p class="note muted">{t('regex.offsetHint')}</p>
							</section>
						{/if}
					{/if}
				{/if}
			</div>
		</section>

		<aside class="guide" tabindex="-1" bind:this={guidePanel} aria-label={t('regex.reference')}>
			<div class="navigation guide-nav" role="group" aria-label={t('regex.reference')}>
				<button type="button" aria-pressed={guide === 'explain'} onclick={() => (guide = 'explain')}><Braces size={15} /> {t('regex.explain')}</button>
				<button type="button" aria-pressed={guide === 'reference'} onclick={() => (guide = 'reference')}><BookOpen size={15} /> {t('regex.reference')}</button>
			</div>
			{#if guide === 'explain'}
				<p class="guide-note">{t(syntax.length ? 'regex.pickToken' : 'regex.emptyPattern')}</p>
				{#if syntax.length}
					<div class="guide-list ub-scroll">
						{#each syntax as token (token.start)}
							<button type="button" class="token" onclick={() => selectToken(token.start, token.end)}>
								<code class:literal={token.kind === 'literal'}>{token.value}</code>
								<span>{describe(token)}</span>
							</button>
						{/each}
					</div>
				{/if}
			{:else}
				<label class="search">
					<Search size={15} />
					<input type="search" bind:value={search} placeholder={t('regex.search')} aria-label={t('regex.search')} />
				</label>
				{#if options.length}
					<div class="guide-list ub-scroll">
						{#each options as [key, value] (key)}
							<button type="button" class="token" aria-label={`${t('regex.insert', { token: value })} · ${t(`regex.syntax.${key}`)}`}
								onclick={() => insert(patternInput, value, 'pattern')}>
								<code>{value}</code><span>{t(`regex.syntax.${key}`)}</span><Plus size={14} />
							</button>
						{/each}
					</div>
				{:else}<p class="guide-note">{t('regex.noReference')}</p>{/if}
			{/if}
		</aside>
	</div>
</div>

<style>
	.lab {
		--lab-panel: #161720;
		--lab-well: #101119;
		--lab-raised: #232536;
		--lab-border: #2c2e3e;
		--lab-accent: #d4c7ff;
		--lab-focus: #9b8bd3;
		--lab-selection: #302941;
		--lab-radius: 14px;
	}
	.lab :global(:focus-visible) { outline-color: var(--lab-focus); }
	.composer, .workbench, .guide {
		min-width: 0;
		border: 1px solid var(--lab-border);
		border-radius: var(--lab-radius);
		background: var(--lab-panel);
	}
	.composer { padding: 16px; }
	.bar, .actions, .section-title, .navigation, .status, .verdict {
		display: flex;
		align-items: center;
	}
	.bar { gap: 8px 12px; justify-content: space-between; flex-wrap: wrap; }
	.actions { gap: 8px; flex-wrap: wrap; }
	.section-title { gap: 8px; font-size: .88rem; font-weight: 650; }
	.section-title :global(svg), .actions :global(svg) { flex: none; }
	.composer .section-title :global(svg) { color: var(--lab-accent); }
	.engine { font: .74rem var(--mono); color: var(--text-2); }
	.mobile-guide { display: none; }
	.expression {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
		padding: 0 12px;
		border: 1px solid var(--lab-border);
		border-radius: 9px;
		background: var(--lab-well);
		color: var(--lab-accent);
		font: 1rem var(--mono);
	}
	.expression:focus-within { border-color: var(--lab-focus); box-shadow: 0 0 0 2px rgb(193 175 255 / .1); }
	.expression.invalid { border-color: var(--danger); }
	.expression input { flex: 1; width: 0; min-width: 0; padding: 13px 0; border: 0; outline: none; background: transparent; color: var(--text); }
	.expression span { flex: none; }
	.flags, .replacement-tokens { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; min-width: 0; }
	.examples { padding-top: 12px; border-top: 1px solid var(--lab-border); }
	.example-picker { grid-template-columns: auto minmax(0, 360px) auto; justify-content: start; gap: 8px 10px; }
	.example-picker > .label { padding-right: 5px; }
	.lab :global(.btn) {
		min-height: 38px;
		border-color: var(--lab-border);
		background: var(--lab-raised);
	}
	.lab :global(.btn:hover:not(:disabled)) { background: #303348; }
	.lab :global(.btn.ghost) { background: transparent; border-color: transparent; }
	.lab :global(.btn.icon) { min-width: 36px; }
	.lab .load-example { min-height: 44px; }
	.load-example :global(svg) { flex: none; }
	.flag, .chip, .run, .expectation button {
		border: 1px solid var(--lab-border);
		border-radius: 7px;
		background: var(--lab-well);
		color: var(--text-2);
		font-size: .8rem;
	}
	.flag { min-width: 35px; min-height: 36px; padding: 0 5px; font: .84rem var(--mono); }
	.flag[aria-pressed='true'], .expectation button[aria-pressed='true'] {
		background: var(--lab-selection);
		border-color: #53496a;
		color: var(--lab-accent);
	}
	.chip { padding: 6px 9px; min-height: 34px; }
	.flag:hover, .chip:hover, .expectation button:hover { border-color: var(--lab-focus); color: var(--text); }
	.run {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		min-height: 38px;
		padding: 0 12px;
		background: var(--lab-accent);
		color: #231a3b;
		font-weight: 700;
	}
	.run:hover { background: #e4dbff; }
	.live { display: inline-flex; align-items: center; gap: 7px; min-height: 38px; color: var(--text-2); font-size: .82rem; white-space: nowrap; cursor: pointer; }
	.live input {
		appearance: none;
		display: grid;
		align-items: center;
		width: 29px;
		height: 17px;
		margin: 0;
		padding: 2px;
		border: 1px solid var(--lab-border);
		border-radius: 99px;
		background: var(--lab-raised);
		cursor: pointer;
	}
	.live input::before { content: ''; width: 11px; height: 11px; border-radius: 50%; background: var(--text-2); }
	.live input:checked { justify-items: end; border-color: #655481; background: #493c62; }
	.live input:checked::before { background: var(--lab-accent); }
	.workspace { grid-template-columns: minmax(0, 1fr) minmax(244px, .48fr); }
	.workspace-bar, .guide-nav { padding: 8px; border-bottom: 1px solid var(--lab-border); }
	.navigation { gap: 4px; }
	.work-nav { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
	.navigation button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		min-width: 0;
		min-height: 42px;
		padding: 6px 8px;
		border: 1px solid transparent;
		border-radius: 8px;
		background: transparent;
		color: var(--text-2);
		font-size: .82rem;
		line-height: 1.25;
	}
	.navigation button :global(svg) { flex: none; }
	.navigation button:hover { color: var(--text); background: var(--lab-raised); }
	.navigation button[aria-pressed='true'] { color: var(--lab-accent); background: var(--lab-selection); border-color: #423951; }
	.work-body { gap: 14px; padding: 14px; }
	.status { flex-wrap: wrap; gap: 4px 7px; min-height: 0; color: var(--text-2); font-size: .81rem; overflow-wrap: anywhere; }
	.status:empty { display: none; }
	.status.bad { color: #ff9ca7; }
	.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--text-3); }
	.dot.found { background: var(--ok); }
	.limit { color: var(--warn); }
	.test-panes { display: grid; grid-template-columns: minmax(0, 1fr); align-items: start; gap: 12px; }
	.test-panes .field { min-width: 0; }
	.input-field .textarea, .case-text { min-height: 104px; line-height: 1.6; }
	.input-field .input, .input-field .textarea, .case-text {
		background: var(--lab-well);
		border-color: var(--lab-border);
	}
	.input-field .input:focus, .input-field .textarea:focus, .case-text:focus { border-color: var(--lab-focus); }
	.preview {
		overflow: auto;
		max-height: 240px;
		min-height: 72px;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		background: var(--lab-well);
		border: 1px solid var(--lab-border);
		border-radius: 8px;
		padding: 10px 12px;
		font: .88rem/1.7 var(--mono);
	}
	.placeholder { color: var(--text-2); font-family: var(--font); }
	.match-mark {
		display: inline;
		max-width: 100%;
		padding: 0;
		border: 0;
		border-radius: 3px;
		background: #332749;
		color: var(--lab-accent);
		font: inherit;
		text-align: left;
		white-space: inherit;
		overflow-wrap: inherit;
	}
	.match-mark[aria-pressed='true'] { background: var(--lab-accent); color: #281d40; }
	.match-mark:hover { box-shadow: 0 0 0 1px var(--lab-focus); }
	.inspector, .case { min-width: 0; display: grid; gap: 9px; padding: 11px; border: 1px solid var(--lab-border); border-radius: 10px; }
	.match-picker { max-width: 100%; }
	dl { display: grid; max-height: 225px; overflow: auto; margin: 0; font-size: .82rem; }
	dl div { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 8px; padding: 7px 0; border-top: 1px solid var(--lab-border); }
	dt, dd { overflow-wrap: anywhere; }
	dt { color: var(--lab-accent); }
	dd { display: grid; gap: 2px; margin: 0; white-space: pre-wrap; }
	dd small { color: var(--text-2); }
	code, .mono { font-family: var(--mono); }
	.note { font-size: .79rem; line-height: 1.5; }
	.case-text { min-height: 64px; }
	.expectation, .add { justify-self: start; }
	.expectation { width: min(100%, 340px); }
	.expectation button { min-height: 38px; padding: 6px 8px; }
	.verdict { gap: 4px; font-size: .79rem; }
	.pass { color: var(--ok); }
	.fail { color: #ff9ca7; }
	.guide-note { padding: 10px 12px; color: var(--text-2); font-size: .79rem; line-height: 1.45; }
	.guide-list { display: grid; gap: 2px; max-height: 430px; overflow: auto; padding: 0 6px 7px; }
	.token {
		display: flex;
		align-items: center;
		gap: 9px;
		min-width: 0;
		min-height: 38px;
		padding: 7px 8px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		color: var(--text-2);
		text-align: left;
		font-size: .78rem;
		overflow-wrap: anywhere;
	}
	.token:hover, .token:focus-visible { background: var(--lab-raised); color: var(--text); }
	.token:focus-visible { outline-offset: -2px; }
	.token code { flex: 0 1 auto; max-width: 50%; border-radius: 5px; padding: 3px 5px; background: var(--lab-selection); color: var(--lab-accent); white-space: pre-wrap; }
	.token code.literal { background: var(--lab-raised); color: var(--text); }
	.token :global(svg) { flex: none; margin-left: auto; }
	.search { display: flex; align-items: center; gap: 7px; margin: 9px; padding: 0 8px; border: 1px solid var(--lab-border); border-radius: 8px; background: var(--lab-well); }
	.search:focus-within { border-color: var(--lab-focus); }
	.search :global(svg) { flex: none; color: var(--lab-accent); }
	.search input { width: 100%; min-width: 0; padding: 9px 0; border: 0; outline: none; background: transparent; font-size: .88rem; }
	@media (min-width: 1140px) {
		.test-panes.paired { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.test-panes.paired .preview { min-height: 104px; }
	}
	@media (max-width: 850px) {
		.mobile-guide { display: inline-flex; }
		.workspace { grid-template-columns: minmax(0, 1fr); }
		.guide-list { max-height: 315px; }
	}
	@media (max-width: 600px) {
		.composer, .work-body { padding: 12px; }
		.example-picker { grid-template-columns: minmax(0, 1fr); justify-content: stretch; }
		.example-picker > .label { padding: 0; }
		.example-picker > button { justify-self: end; }
		.controls .flags { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); width: 100%; }
		.controls .actions { width: 100%; justify-content: space-between; }
		.flag { min-width: 0; min-height: 42px; }
		.run, .live, .expectation button, .token { min-height: 44px; }
		dl { max-height: 300px; }
		.expression input, .input-field .input, .input-field .textarea, .case-text, .search input { font-size: 16px; }
	}
	@media (max-width: 380px) {
		.navigation button { padding-inline: 4px; gap: 4px; }
		.navigation button :global(svg) { width: 13px; }
	}
</style>
