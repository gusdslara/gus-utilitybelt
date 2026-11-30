<script lang="ts">
	import { onMount } from 'svelte';
	import CodeMirror from 'codemirror';
	import 'codemirror/lib/codemirror.css';
	import 'codemirror/theme/material-darker.css';
	import 'codemirror/addon/fold/foldcode.js';
	import 'codemirror/addon/fold/foldgutter.js';
	import 'codemirror/addon/fold/brace-fold.js';
	import 'codemirror/addon/fold/xml-fold.js';
	import 'codemirror/addon/fold/indent-fold.js';
	import 'codemirror/addon/fold/markdown-fold.js';
	import 'codemirror/addon/fold/foldgutter.css';
	import 'codemirror/addon/display/placeholder.js';
	import 'codemirror/mode/meta.js';
	import type {} from 'codemirror/mode/meta';
	import type {} from 'codemirror/addon/fold/foldgutter';
	import type {} from 'codemirror/addon/display/placeholder';
	import type { Language } from '#lib/editor/languages.ts';
	import { modeLoaders } from '#lib/editor/modes.ts';

	let { value, language, label, placeholder, onchange, oncursor, onpaste, onready }: {
		value: string; language: Language; label: string; placeholder: string;
		onchange: (text: string) => void; oncursor: (line: number, col: number) => void;
		onpaste: (event: ClipboardEvent) => void; onready: (editor?: CodeMirror.Editor) => void;
	} = $props();
	let host: HTMLDivElement;
	let editor = $state.raw<CodeMirror.Editor>();

	onMount(() => {
		const cm = CodeMirror(host, {
			value, theme: 'material-darker', lineNumbers: true, foldGutter: true,
			gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter'], tabSize: 2, indentUnit: 2,
			extraKeys: { 'Ctrl-Q': 'fold', 'Cmd-Q': 'fold' }
		});
		cm.on('change', () => { if (cm.getValue() !== value) onchange(cm.getValue()); });
		cm.on('cursorActivity', () => { const p = cm.getCursor(); oncursor(p.line + 1, p.ch + 1); });
		cm.on('paste', (_, event) => onpaste(event));
		const observer = new ResizeObserver(() => cm.refresh());
		observer.observe(host);
		editor = cm;
		onready(cm);
		return () => { observer.disconnect(); onready(); cm.getWrapperElement().remove(); };
	});

	$effect(() => {
		if (!editor) return;
		editor.getInputField().setAttribute('aria-label', label);
		editor.setOption('placeholder', placeholder);
		if (editor.getValue() !== value) editor.setValue(value);
	});

	const mime: Record<string, string> = {
		json: 'application/json', jsonc: 'application/json', json5: 'application/json',
		tsx: 'text/typescript-jsx', jsx: 'text/jsx', svelte: 'text/html', angular: 'text/html',
		dotenv: 'text/x-properties', scss: 'text/x-scss', less: 'text/x-less', mdx: 'text/x-markdown'
	};
	$effect(() => {
		const cm = editor;
		if (!cm) return;
		const info = CodeMirror.findModeByMIME(mime[language.id] ?? '')
			?? CodeMirror.findModeByExtension(language.ext[0])
			?? CodeMirror.findModeByName(language.name);
		const load = info && modeLoaders[info.mode];
		let active = true;
		cm.setOption('mode', null);
		if (load && info) void load().then(() => {
			if (active) cm.setOption('mode', mime[language.id] ?? info.mime);
		}).catch(() => {});
		return () => { active = false; };
	});
</script>

<div class="surface" bind:this={host}></div>
<style>
	.surface { position: relative; flex: 1; min-height: 0; min-width: 0; }
	.surface :global(.CodeMirror) { position: absolute; inset: 0; height: 100%; background: transparent; font: .92rem/1.6 var(--mono); }
	.surface :global(.CodeMirror-gutters) { background: var(--surface-solid); }
	.surface :global(.CodeMirror-foldmarker) { color: #82aaff; text-shadow: none; }
</style>
