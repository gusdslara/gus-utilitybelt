import { ns } from './ns.ts';

export default ns({
	pt: {
		time: {
			toDate: 'Epoch para data', toEpoch: 'Data para Epoch', now: 'Agora',
			unit: 'Unidade do timestamp', units: { auto: 'Automática', seconds: 'Segundos', milliseconds: 'Milissegundos' },
			date: 'Data e hora', basis: 'Fuso da data de entrada', local: 'Horário local ({zone})',
			unixSeconds: 'Epoch em segundos', unixMilliseconds: 'Epoch em milissegundos',
			invalidEpoch: 'Informe um número dentro do intervalo de datas suportado.',
			invalidDate: 'Informe uma data e hora que existam no fuso selecionado.'
		},
		query: {
			source: 'URL ou query string', parameters: 'Parâmetros da URL', key: 'Chave', value: 'Valor',
			keyRow: 'Chave do parâmetro {row}', valueRow: 'Valor do parâmetro {row}',
			remove: 'Remover parâmetro {row}', add: 'Adicionar parâmetro', empty: 'Nenhum parâmetro encontrado.'
		}
	},
	en: {
		time: {
			toDate: 'Epoch to date', toEpoch: 'Date to Epoch', now: 'Now',
			unit: 'Timestamp unit', units: { auto: 'Automatic', seconds: 'Seconds', milliseconds: 'Milliseconds' },
			date: 'Date and time', basis: 'Input time zone', local: 'Local time ({zone})',
			unixSeconds: 'Epoch in seconds', unixMilliseconds: 'Epoch in milliseconds',
			invalidEpoch: 'Enter a number within the supported date range.',
			invalidDate: 'Enter a date and time that exist in the selected time zone.'
		},
		query: {
			source: 'URL or query string', parameters: 'URL parameters', key: 'Key', value: 'Value',
			keyRow: 'Key for parameter {row}', valueRow: 'Value for parameter {row}',
			remove: 'Remove parameter {row}', add: 'Add parameter', empty: 'No parameters found.'
		}
	},
	es: {
		time: {
			toDate: 'Epoch a fecha', toEpoch: 'Fecha a Epoch', now: 'Ahora',
			unit: 'Unidad del timestamp', units: { auto: 'Automática', seconds: 'Segundos', milliseconds: 'Milisegundos' },
			date: 'Fecha y hora', basis: 'Zona horaria de entrada', local: 'Hora local ({zone})',
			unixSeconds: 'Epoch en segundos', unixMilliseconds: 'Epoch en milisegundos',
			invalidEpoch: 'Introduce un número dentro del intervalo de fechas admitido.',
			invalidDate: 'Introduce una fecha y hora que existan en la zona horaria seleccionada.'
		},
		query: {
			source: 'URL o cadena de consulta', parameters: 'Parámetros de la URL', key: 'Clave', value: 'Valor',
			keyRow: 'Clave del parámetro {row}', valueRow: 'Valor del parámetro {row}',
			remove: 'Eliminar parámetro {row}', add: 'Añadir parámetro', empty: 'No se encontraron parámetros.'
		}
	},
	fr: {
		time: {
			toDate: 'Epoch vers date', toEpoch: 'Date vers Epoch', now: 'Maintenant',
			unit: 'Unité du timestamp', units: { auto: 'Automatique', seconds: 'Secondes', milliseconds: 'Millisecondes' },
			date: 'Date et heure', basis: 'Fuseau de la date saisie', local: 'Heure locale ({zone})',
			unixSeconds: 'Epoch en secondes', unixMilliseconds: 'Epoch en millisecondes',
			invalidEpoch: 'Saisissez un nombre dans la plage de dates prise en charge.',
			invalidDate: 'Saisissez une date et une heure qui existent dans le fuseau sélectionné.'
		},
		query: {
			source: 'URL ou chaîne de requête', parameters: 'Paramètres d’URL', key: 'Clé', value: 'Valeur',
			keyRow: 'Clé du paramètre {row}', valueRow: 'Valeur du paramètre {row}',
			remove: 'Supprimer le paramètre {row}', add: 'Ajouter un paramètre', empty: 'Aucun paramètre trouvé.'
		}
	}
});
