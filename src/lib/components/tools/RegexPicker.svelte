<script lang="ts" generics="T extends string | number">
	import { Check, ChevronDown, Search, X } from '@lucide/svelte';
	import { tick } from 'svelte';
	import { t } from '#lib/i18n/index.svelte.ts';

	type Option = { value: T; label: string };
	type Group = { label?: string; options: Option[] };

	let {
		label, placeholder = label, groups, value, onselect, describedBy, compact = false
	}: {
		label: string; placeholder?: string; groups: Group[]; value?: T;
		onselect: (value: T) => void; describedBy?: string; compact?: boolean;
	} = $props();

	const uid = $props.id();
	const titleId = `${uid}-title`;
	const listId = `${uid}-options`;
	const optionId = (item: Option) => `${uid}-option-${item.value}`;
	const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();

	let trigger: HTMLButtonElement;
	let dialog: HTMLDialogElement;
	let input: HTMLInputElement;
	let list: HTMLDivElement;
	let open = $state(false);
	let query = $state('');
	let active = $state(0);
	const current = $derived(groups.flatMap((group) => group.options).find((item) => item.value === value));
	const filtered = $derived.by(() => {
		const words = normalize(query).trim().split(/\s+/).filter(Boolean);
		return groups.map(({ label, options }) => ({
			label, options: options.filter((item) => {
				const text = normalize(`${label ?? ''} ${item.label}`);
				return words.every((word) => text.includes(word));
			})
		})).filter((group) => group.options.length);
	});
	const options = $derived(filtered.flatMap((group) => group.options));

	async function show() {
		query = '';
		active = Math.max(0, options.findIndex((item) => item.value === value));
		open = true;
		dialog.showModal();
		// Keep the whole list visible on touch devices until the user asks to type.
		if (!matchMedia('(pointer: coarse)').matches) input.focus({ preventScroll: true });
		await reveal();
	}

	function restoreFocus() {
		open = false;
		trigger.focus({ preventScroll: true });
	}

	function choose(item: Option) {
		onselect(item.value);
		dialog.close();
	}

	async function reveal() {
		await tick();
		const item = options[active];
		if (item && dialog.open) document.getElementById(optionId(item))?.scrollIntoView({ block: 'nearest' });
	}

	function search(event: Event & { currentTarget: HTMLInputElement }) {
		query = event.currentTarget.value;
		active = 0;
		list.scrollTop = 0;
	}

	function navigate(event: KeyboardEvent) {
		if (event.isComposing || !options.length) return;
		switch (event.key) {
			case 'ArrowDown': active = Math.min(active + 1, options.length - 1); break;
			case 'ArrowUp': active = Math.max(0, active - 1); break;
			case 'PageDown': active = Math.min(active + 8, options.length - 1); break;
			case 'PageUp': active = Math.max(0, active - 8); break;
			case 'Enter': choose(options[active]); break;
			default: return;
		}
		event.preventDefault();
		void reveal();
	}
</script>

<button type="button" bind:this={trigger}
	class="picker-trigger tw:flex tw:w-full tw:min-w-0 tw:items-center tw:gap-2.5 tw:rounded-lg tw:border tw:border-solid tw:px-3 tw:text-left tw:transition-colors"
	class:compact aria-haspopup="dialog" aria-expanded={open} aria-controls={uid} aria-describedby={describedBy}
	aria-label={current ? `${label} · ${current.label}` : label} onclick={show}>
	{#if !compact}<Search size={16} class="tw:shrink-0 picker-icon" aria-hidden="true" />{/if}
	<span class="tw:min-w-0 tw:flex-1 tw:wrap-anywhere" class:placeholder={!current}>{current?.label ?? placeholder}</span>
	<ChevronDown size={15} class="tw:shrink-0 picker-icon" aria-hidden="true" />
</button>

<dialog id={uid} bind:this={dialog} aria-labelledby={titleId} onclose={restoreFocus}
	onclick={(event) => { if (event.target === dialog) dialog.close(); }}
	onkeydown={(event) => { if (event.key === 'Escape') event.stopPropagation(); }}
	class="picker-dialog tw:w-[min(31rem,calc(100%_-_2rem))] tw:max-w-none tw:rounded-2xl tw:border tw:border-solid tw:p-0">
	<div class="picker-body tw:flex tw:min-h-0 tw:flex-col">
		<header class="tw:flex tw:items-center tw:justify-between tw:gap-3 tw:px-4 tw:pt-3 tw:pb-2">
			<h2 id={titleId} class="tw:text-base tw:font-semibold">{label}</h2>
			<button type="button" class="picker-close tw:grid tw:size-10 tw:shrink-0 tw:place-items-center tw:rounded-lg tw:border-0"
				aria-label={t('common.close')} onclick={() => dialog.close()}><X size={19} aria-hidden="true" /></button>
		</header>
		<div class="picker-search tw:mx-4 tw:mb-2 tw:flex tw:items-center tw:gap-2.5 tw:rounded-lg tw:border tw:border-solid tw:px-3">
			<Search size={17} class="tw:shrink-0 picker-icon" aria-hidden="true" />
			<input bind:this={input} value={query} oninput={search} onkeydown={navigate}
				class="tw:min-w-0 tw:flex-1 tw:border-0 tw:bg-transparent tw:py-3 tw:outline-none"
				type="text" role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
				aria-label={t('regex.pickerSearch')} placeholder={t('regex.pickerSearch')} autocomplete="off" spellcheck="false"
				aria-activedescendant={options[active] ? optionId(options[active]) : undefined} />
		</div>
		<div id={listId} bind:this={list} role="listbox" aria-labelledby={titleId}
			class="ub-scroll tw:min-h-0 tw:overflow-y-auto tw:overscroll-contain tw:px-2 tw:pb-2">
			{#each filtered as group (group.label)}
				<div role="group" aria-label={group.label} class="tw:px-1 tw:pb-2">
					{#if group.label}<div class="group-label tw:px-3 tw:pt-3 tw:pb-1.5 tw:text-xs tw:font-semibold">{group.label}</div>{/if}
					{#each group.options as item (item.value)}
						{@const highlighted = options[active]?.value === item.value}
						<button id={optionId(item)} type="button" role="option" tabindex="-1" aria-selected={value === item.value}
							data-active={highlighted}
							class="picker-option tw:flex tw:min-h-11 tw:w-full tw:items-center tw:justify-between tw:gap-3 tw:rounded-lg tw:border-0 tw:px-3 tw:py-2 tw:text-left tw:text-sm"
							onpointermove={(event) => { if (event.pointerType === 'mouse' && !highlighted) active = options.indexOf(item); }}
							onclick={() => choose(item)}>
							<span class="tw:min-w-0 tw:wrap-anywhere">{item.label}</span>
							{#if value === item.value}<Check size={16} class="tw:shrink-0 picker-icon" aria-hidden="true" />{/if}
						</button>
					{/each}
				</div>
			{/each}
		</div>
		{#if !options.length}<p class="tw:px-5 tw:py-5 tw:text-sm muted" role="status">{t('regex.pickerEmpty')}</p>{/if}
	</div>
</dialog>

<style>
	.picker-trigger {
		min-height: 44px;
		background: var(--lab-well);
		border-color: var(--lab-border);
		color: var(--text);
		font-size: .86rem;
	}
	.picker-trigger.compact { min-height: 38px; }
	.picker-trigger:hover, .picker-trigger[aria-expanded='true'] { border-color: var(--lab-focus); }
	.picker-trigger :global(.picker-icon), .picker-dialog :global(.picker-icon) { color: var(--lab-accent); }
	.placeholder, .group-label { color: var(--text-2); }
	.picker-dialog {
		border-color: var(--lab-border);
		color: var(--text);
		background: var(--lab-panel);
		overflow: hidden;
		box-shadow: 0 20px 80px rgb(0 0 0 / .52);
	}
	.picker-dialog::backdrop { background: rgb(5 6 11 / .7); backdrop-filter: blur(3px); }
	.picker-body { max-height: min(36rem, 82dvh); }
	.picker-close { background: transparent; color: var(--text-2); }
	.picker-close:hover { background: var(--lab-raised); color: var(--text); }
	.picker-search { background: var(--lab-well); border-color: var(--lab-border); }
	.picker-search:focus-within { border-color: var(--lab-focus); }
	.picker-search input { font-size: 16px; outline: none; }
	.picker-option { background: transparent; color: var(--text); }
	.picker-option[data-active='true'] { background: var(--lab-raised); }
	.picker-option[aria-selected='true'] { color: var(--lab-accent); }
	@media (max-width: 640px) {
		.picker-dialog {
			position: fixed;
			inset: auto 0 0;
			margin: 0;
			width: 100%;
			border-radius: 18px 18px 0 0;
		}
		.picker-body { max-height: 82dvh; padding-bottom: env(safe-area-inset-bottom, 0px); }
	}
</style>
