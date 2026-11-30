import { ns } from './ns.ts';

export default ns({
	pt: {
		count: 'Quantidade de registros', key: 'Chave JSON', type: 'Tipo', newKey: 'campo',
		keyRow: 'Chave do campo {row}', typeRow: 'Tipo do campo {row}', remove: 'Remover campo {row}',
		add: 'Adicionar campo', fixedValue: 'Valor fixo', generate: 'Gerar dados', download: 'Baixar JSON',
		preview: 'Prévia JSON', previewCount: '{shown} de {total} registros na prévia',
		cardHint: 'Cartões de teste do sandbox da',
		types: {
			name: 'Nome completo', cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', cep: 'CEP brasileiro', card: 'Cartão de teste', lorem: 'Lorem Ipsum',
			uuid: 'UUID v4', sequence: 'Sequência', integer: 'Número inteiro', boolean: 'Booleano', date: 'Data ISO', text: 'Texto fixo'
		},
		errors: {
			count: 'Informe uma quantidade inteira de 1 a {maxRecords}.',
			fields: 'Defina de 1 a {maxFields} campos.',
			key: 'Informe uma chave de até {maxKey} caracteres para o campo {row}.',
			duplicate: 'A chave do campo {row} já está em uso.',
			type: 'Escolha um tipo válido para o campo {row}.',
			value: 'O texto fixo do campo {row} deve ter até {maxText} caracteres.'
		}
	},
	en: {
		count: 'Number of records', key: 'JSON key', type: 'Type', newKey: 'field',
		keyRow: 'Key for field {row}', typeRow: 'Type for field {row}', remove: 'Remove field {row}',
		add: 'Add field', fixedValue: 'Fixed value', generate: 'Generate data', download: 'Download JSON',
		preview: 'JSON preview', previewCount: '{shown} of {total} records in preview',
		cardHint: 'Sandbox test cards from',
		types: {
			name: 'Full name', cpf: 'CPF', cnpj: 'CNPJ', email: 'Email', cep: 'Brazilian ZIP code', card: 'Test card', lorem: 'Lorem Ipsum',
			uuid: 'UUID v4', sequence: 'Sequence', integer: 'Integer', boolean: 'Boolean', date: 'ISO date', text: 'Fixed text'
		},
		errors: {
			count: 'Enter a whole number from 1 to {maxRecords}.',
			fields: 'Define 1 to {maxFields} fields.',
			key: 'Enter a key of up to {maxKey} characters for field {row}.',
			duplicate: 'The key for field {row} is already in use.',
			type: 'Choose a valid type for field {row}.',
			value: 'The fixed text for field {row} must be at most {maxText} characters.'
		}
	},
	es: {
		count: 'Cantidad de registros', key: 'Clave JSON', type: 'Tipo', newKey: 'campo',
		keyRow: 'Clave del campo {row}', typeRow: 'Tipo del campo {row}', remove: 'Eliminar campo {row}',
		add: 'Añadir campo', fixedValue: 'Valor fijo', generate: 'Generar datos', download: 'Descargar JSON',
		preview: 'Vista previa de JSON', previewCount: '{shown} de {total} registros en la vista previa',
		cardHint: 'Tarjetas del entorno de pruebas de',
		types: {
			name: 'Nombre completo', cpf: 'CPF', cnpj: 'CNPJ', email: 'Correo electrónico', cep: 'Código postal brasileño', card: 'Tarjeta de prueba', lorem: 'Lorem Ipsum',
			uuid: 'UUID v4', sequence: 'Secuencia', integer: 'Número entero', boolean: 'Booleano', date: 'Fecha ISO', text: 'Texto fijo'
		},
		errors: {
			count: 'Introduce un número entero entre 1 y {maxRecords}.',
			fields: 'Define de 1 a {maxFields} campos.',
			key: 'Introduce una clave de hasta {maxKey} caracteres para el campo {row}.',
			duplicate: 'La clave del campo {row} ya está en uso.',
			type: 'Selecciona un tipo válido para el campo {row}.',
			value: 'El texto fijo del campo {row} debe tener hasta {maxText} caracteres.'
		}
	},
	fr: {
		count: 'Nombre d’enregistrements', key: 'Clé JSON', type: 'Type', newKey: 'champ',
		keyRow: 'Clé du champ {row}', typeRow: 'Type du champ {row}', remove: 'Supprimer le champ {row}',
		add: 'Ajouter un champ', fixedValue: 'Valeur fixe', generate: 'Générer les données', download: 'Télécharger le JSON',
		preview: 'Aperçu JSON', previewCount: '{shown} enregistrements sur {total} dans l’aperçu',
		cardHint: 'Cartes de l’environnement de test de',
		types: {
			name: 'Nom complet', cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', cep: 'Code postal brésilien', card: 'Carte de test', lorem: 'Lorem Ipsum',
			uuid: 'UUID v4', sequence: 'Séquence', integer: 'Nombre entier', boolean: 'Booléen', date: 'Date ISO', text: 'Texte fixe'
		},
		errors: {
			count: 'Saisissez un entier compris entre 1 et {maxRecords}.',
			fields: 'Définissez de 1 à {maxFields} champs.',
			key: 'Saisissez une clé de {maxKey} caractères au maximum pour le champ {row}.',
			duplicate: 'La clé du champ {row} est déjà utilisée.',
			type: 'Choisissez un type valide pour le champ {row}.',
			value: 'Le texte fixe du champ {row} doit comporter au plus {maxText} caractères.'
		}
	}
});
