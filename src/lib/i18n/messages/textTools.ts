import { ns } from './ns.ts';

export default ns({
	pt: {
		input: 'Texto de entrada', copyPart: 'Copiar {part}',
		jwt: {
			token: 'Token JWT', header: 'Header', payload: 'Payload', signature: 'Assinatura (Base64URL)',
			expires: 'Expiração', expired: 'Expirado', missingExpiry: 'Sem data de expiração válida',
			hint: 'O token é decodificado no navegador, sem validar a assinatura.',
			invalid: 'Cole um JWT com três partes separadas por pontos e com header e payload em JSON.'
		},
		encode: {
			format: 'Formato', encode: 'Codificar', decode: 'Decodificar',
			formats: { base64: 'Base64', url: 'URL (%20)', html: 'Entidades HTML', string: 'Escaping de strings' },
			errors: { base64: 'Informe um Base64 que represente texto UTF-8.', url: 'Confira as sequências percentuais da URL.', html: 'Não foi possível converter as entidades HTML.', string: 'Informe uma string JSON entre aspas duplas.' },
			stringHint: 'Use o literal entre aspas duplas em JSON ou JavaScript.'
		},
		hash: {
			digest: 'Hash de texto', generators: 'UUIDs e senhas', hex: 'Hash hexadecimal', calculate: 'Calcular hash',
			password: 'Gerar senha forte', md5Hint: 'MD5 é adequado para checksums legados.', error: 'Não foi possível calcular o hash.'
		}
	},
	en: {
		input: 'Input text', copyPart: 'Copy {part}',
		jwt: {
			token: 'JWT token', header: 'Header', payload: 'Payload', signature: 'Signature (Base64URL)',
			expires: 'Expiration', expired: 'Expired', missingExpiry: 'No valid expiration date',
			hint: 'The token is decoded in your browser without verifying the signature.',
			invalid: 'Paste a JWT with three dot-separated parts and a JSON header and payload.'
		},
		encode: {
			format: 'Format', encode: 'Encode', decode: 'Decode',
			formats: { base64: 'Base64', url: 'URL (%20)', html: 'HTML entities', string: 'String escaping' },
			errors: { base64: 'Enter Base64 that represents UTF-8 text.', url: 'Check the percent-encoded sequences in the URL.', html: 'Could not convert the HTML entities.', string: 'Enter a double-quoted JSON string.' },
			stringHint: 'Use the double-quoted literal in JSON or JavaScript.'
		},
		hash: {
			digest: 'Text hash', generators: 'UUIDs and passwords', hex: 'Hexadecimal hash', calculate: 'Calculate hash',
			password: 'Generate strong password', md5Hint: 'MD5 is for legacy checksums.', error: 'Could not calculate the hash.'
		}
	},
	es: {
		input: 'Texto de entrada', copyPart: 'Copiar {part}',
		jwt: {
			token: 'Token JWT', header: 'Encabezado', payload: 'Carga útil', signature: 'Firma (Base64URL)',
			expires: 'Caducidad', expired: 'Caducado', missingExpiry: 'Sin fecha de caducidad válida',
			hint: 'El token se decodifica en tu navegador sin verificar la firma.',
			invalid: 'Pega un JWT con tres partes separadas por puntos y con encabezado y carga útil en JSON.'
		},
		encode: {
			format: 'Formato', encode: 'Codificar', decode: 'Decodificar',
			formats: { base64: 'Base64', url: 'URL (%20)', html: 'Entidades HTML', string: 'Escape de cadenas' },
			errors: { base64: 'Introduce Base64 que represente texto UTF-8.', url: 'Revisa las secuencias de escape de la URL.', html: 'No se pudieron convertir las entidades HTML.', string: 'Introduce una cadena JSON entre comillas dobles.' },
			stringHint: 'Usa el literal entre comillas dobles en JSON o JavaScript.'
		},
		hash: {
			digest: 'Hash de texto', generators: 'UUID y contraseñas', hex: 'Hash hexadecimal', calculate: 'Calcular hash',
			password: 'Generar contraseña segura', md5Hint: 'MD5 sirve para sumas de comprobación heredadas.', error: 'No se pudo calcular el hash.'
		}
	},
	fr: {
		input: 'Texte source', copyPart: 'Copier {part}',
		jwt: {
			token: 'Jeton JWT', header: 'En-tête', payload: 'Charge utile', signature: 'Signature (Base64URL)',
			expires: 'Expiration', expired: 'Expiré', missingExpiry: 'Aucune date d’expiration valide',
			hint: 'Le jeton est décodé dans votre navigateur sans vérifier la signature.',
			invalid: 'Collez un JWT composé de trois parties séparées par des points, avec un en-tête et une charge utile en JSON.'
		},
		encode: {
			format: 'Format', encode: 'Encoder', decode: 'Décoder',
			formats: { base64: 'Base64', url: 'URL (%20)', html: 'Entités HTML', string: 'Échappement de chaînes' },
			errors: { base64: 'Saisissez du Base64 représentant du texte UTF-8.', url: 'Vérifiez les séquences encodées dans l’URL.', html: 'Impossible de convertir les entités HTML.', string: 'Saisissez une chaîne JSON entre guillemets doubles.' },
			stringHint: 'Utilisez le littéral entre guillemets doubles dans JSON ou JavaScript.'
		},
		hash: {
			digest: 'Hachage de texte', generators: 'UUID et mots de passe', hex: 'Hachage hexadécimal', calculate: 'Calculer le hachage',
			password: 'Générer un mot de passe robuste', md5Hint: 'MD5 sert aux anciennes sommes de contrôle.', error: 'Impossible de calculer le hachage.'
		}
	}
});
