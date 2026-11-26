import { generateLorem, uuidV4, cpfDigits, cnpjCheck, randomCpfBase, randomCnpjBase, maskCpf, maskCnpj } from './gen.ts';

import { generateCep } from './cep.ts';

export const FAKE_FIELD_TYPES = ['name', 'email', 'cep', 'cpf', 'cnpj', 'card', 'lorem', 'uuid', 'sequence', 'integer', 'boolean', 'date', 'text'] as const;
export type FakeField = { key: string; type: (typeof FAKE_FIELD_TYPES)[number]; value?: string };
export type FakeRecord = Record<string, string | number | boolean>;

export const MAX_FAKE_RECORDS = 1000;
export const MAX_FAKE_FIELDS = 30;
export const MAX_FAKE_KEY = 80;
export const MAX_FIXED_TEXT = 300;

export const DEFAULT_FAKE_FIELDS: readonly FakeField[] = [
	{ key: 'nome', type: 'name' },
	{ key: 'email', type: 'email' },
	{ key: 'cep', type: 'cep' },
	{ key: 'cartao', type: 'card' },
	{ key: 'descricao', type: 'lorem' }
];

const GIVEN_NAMES = [
	'Alice', 'Ana Clara', 'Beatriz', 'Bruno', 'Camila', 'Daniel', 'Eduarda', 'Felipe', 'Gabriel', 'Helena', 'Isabela',
	'João Pedro', 'Júlia', 'Larissa', 'Leonardo', 'Luana', 'Marcelo', 'Mariana', 'Mateus', 'Rafael', 'Renata', 'Sofia', 'Vinícius'
];
const SURNAMES = [
	'Almeida', 'Araújo', 'Barbosa', 'Campos', 'Carvalho', 'Costa', 'Fernandes', 'Gomes', 'Lima', 'Machado', 'Mendes',
	'Moreira', 'Nascimento', 'Oliveira', 'Pereira', 'Ramos', 'Ribeiro', 'Rocha', 'Santos', 'Silva', 'Souza', 'Teixeira'
];
// Fixed provider fixtures for sandbox forms: https://docs.stripe.com/testing#cards
const TEST_CARDS = ['4242424242424242', '5555555555554444', '378282246310005', '4000000760000002'];
const FIRST_DAY = Date.UTC(2000, 0, 1);
const DAY_MS = 86_400_000;
const DATE_COUNT = (Date.UTC(2031, 0, 1) - FIRST_DAY) / DAY_MS;

type ValidationIssue =
	| { code: 'count' | 'fields' }
	| { code: 'key' | 'duplicate' | 'type' | 'value'; row: number };

export function validateFakeData(count: number | undefined, fields: readonly FakeField[]): ValidationIssue | null {
	if (count === undefined || !Number.isInteger(count) || count < 1 || count > MAX_FAKE_RECORDS) return { code: 'count' };
	if (!fields.length || fields.length > MAX_FAKE_FIELDS) return { code: 'fields' };

	const keys = new Set<string>();
	for (const [index, field] of fields.entries()) {
		const row = index + 1;
		const key = typeof field?.key === 'string' ? field.key.trim() : '';
		if (!key || key.length > MAX_FAKE_KEY) return { code: 'key', row };
		if (keys.has(key)) return { code: 'duplicate', row };
		if (!FAKE_FIELD_TYPES.includes(field.type)) return { code: 'type', row };
		if (field.type === 'text' && field.value !== undefined &&
			(typeof field.value !== 'string' || field.value.length > MAX_FIXED_TEXT)) return { code: 'value', row };
		keys.add(key);
	}
	return null;
}

const randomIndex = (size: number) => Math.floor(Math.random() * size);
const pick = <T,>(options: readonly T[]): T => options[randomIndex(options.length)];
const makeName = () => `${pick(GIVEN_NAMES)} ${pick(SURNAMES)}`;

export function generateFakeData(count: number, fields: readonly FakeField[]): FakeRecord[] {
	const primaryNameIndex = fields.findIndex((field) => field.type === 'name');
	const needsName = primaryNameIndex !== -1 || fields.some((field) => field.type === 'email');
	return Array.from({ length: count }, (_, i) => {
		const name = needsName ? makeName() : '';
		const row = i + 1;
		const entries = fields.map((field, index) => {
			let value: FakeRecord[string];
			switch (field.type) {
				case 'name': value = index === primaryNameIndex ? name : makeName(); break;
				case 'email': {
					const localPart = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll(' ', '.');
					value = `${localPart}.${row}@example.test`;
					break;
				}
				case 'cep': value = generateCep(); break;
				case 'cpf': value = maskCpf(cpfDigits(randomCpfBase())); break;
				case 'cnpj': value = maskCnpj(cnpjCheck(randomCnpjBase(false))); break;
				case 'card': value = pick(TEST_CARDS); break;
				case 'lorem': value = generateLorem('sentences', 2, 'lorem'); break;
				case 'uuid': value = uuidV4(); break;
				case 'sequence': value = row; break;
				case 'integer': value = randomIndex(10_000); break;
				case 'boolean': value = randomIndex(2) === 1; break;
				case 'date': value = new Date(FIRST_DAY + randomIndex(DATE_COUNT) * DAY_MS).toISOString().slice(0, 10); break;
				case 'text': value = field.value ?? ''; break;
			}
			return [field.key.trim(), value] as const;
		});
		return Object.fromEntries(entries);
	});
}
