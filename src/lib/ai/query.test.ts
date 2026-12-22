/// <reference types="bun" />
// Regras de entrada por URL (/run e ub serve).
import { expect, test } from 'bun:test';
import { callAction } from './actions.ts';
import { inputFromQuery } from './query.ts';

const q = (s: string) => inputFromQuery(new URLSearchParams(s));

test('parâmetros soltos têm prioridade sobre input', () => {
	expect(q('action=x&input=' + encodeURIComponent('{"a":1,"b":[2]}') + '&a=3&utm_source=z')).toEqual({ a: '3', b: [2] });
});
test('input inválido é erro, não objeto vazio', () => {
	expect(() => q('input={ruim')).toThrow('not valid JSON');
	expect(() => q('input=[1]')).toThrow('JSON object');
});
test('parâmetro desconhecido na URL chega à validação', async () => {
	const r = await callAction('uuid_generate', q('action=uuid_generate&versao=7'));
	expect(!r.ok && r.error.message).toContain('versao');
});
test('listas e objetos na URL', async () => {
	const fields = encodeURIComponent(JSON.stringify({ fields: [{ key: 'id', type: 'uuid' }], count: 2 }));
	const r = await callAction('fake_data_generate', q('action=fake_data_generate&input=' + fields));
	if (!r.ok) throw new Error(r.error.message);
});
