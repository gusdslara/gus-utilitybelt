// Public examples from ViaCEP's Praça da Sé lookup and Porto Alegre/Domingos search.
// Use the local sample for batch generation to avoid sending a request per record.
const knownCeps = [
	'01001-000', '91420-270', '91040-000', '91040-320', '91120-090', '91910-450',
	'91360-040', '91790-072', '91160-080', '90650-063', '90650-090', '91910-420',
	'90420-200', '91790-101', '91261-304', '91120-480', '91540-650', '91740-650'
];
export const generateCep = () => knownCeps[Math.floor(Math.random() * knownCeps.length)];
export const states = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');
export type PostalAddress = { cep: string; logradouro: string; complemento: string; bairro: string; localidade: string; uf: string };

export async function lookupCep(parts: string[], signal: AbortSignal): Promise<PostalAddress[]> {
	const path = parts.map(encodeURIComponent).join('/');
	const response = await fetch('https://viacep.com.br/ws/' + path + '/json/', { signal, referrerPolicy: 'no-referrer' });
	if (!response.ok) throw new Error('ViaCEP HTTP ' + response.status);
	const data = await response.json();
	if (data?.erro) return [];
	const rows = Array.isArray(data) ? data : [data];
	if (!rows.every(row => typeof row?.cep === 'string' && typeof row.localidade === 'string' && typeof row.uf === 'string')) throw new Error('Invalid ViaCEP response');
	return rows;
}
