type Transfer = { text: string; image?: Blob } | { image: Blob; text?: string };
let recent: Transfer | undefined;

export const clipboardTransfer = () => recent;
export const rememberTransfer = (value: Transfer) => { recent = value; };

export function transferFromEvent(event: ClipboardEvent): Transfer | undefined {
	const data = event.clipboardData;
	const image = [...(data?.files ?? [])].find((file) => file.type.startsWith('image/'));
	const text = data?.getData('text/plain') || undefined;
	if (image) return { image, text };
	if (text) return { text };
}

export async function readTransfer(): Promise<Transfer | undefined> {
	try {
		for (const item of await navigator.clipboard.read()) {
			const type = item.types.find((value) => value.startsWith('image/'));
			if (type) return { image: await item.getType(type) };
			if (item.types.includes('text/plain')) {
				const text = await (await item.getType('text/plain')).text();
				if (text) return { text };
			}
		}
	} catch {
		try {
			const text = await navigator.clipboard.readText();
			if (text) return { text };
		} catch { /* Área de transferência do app disponível sem permissão. */ }
	}
	return recent;
}

export async function writeTransfer(value: Transfer) {
	rememberTransfer(value);
	try {
		if (value.image) {
			const items: Record<string, Blob> = { [value.image.type]: value.image };
			if (value.text) items['text/plain'] = new Blob([value.text], { type: 'text/plain' });
			await navigator.clipboard.write([new ClipboardItem(items)]);
		} else {
			await navigator.clipboard.writeText(value.text ?? '');
		}
		return true;
	} catch {
		return false;
	}
}

export function blobDataUrl(blob: Blob) {
	return new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}

/** Começa a cópia durante a interação, mesmo quando o PNG ainda está sendo renderizado. */
export async function writeImageTransfer(image: Promise<Blob>) {
	let system: Promise<boolean> | undefined;
	try {
		system = navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]).then(() => true, () => false);
	} catch { /* O navegador pode oferecer apenas o clipboard do app. */ }
	rememberTransfer({ image: await image });
	return await system ?? false;
}
