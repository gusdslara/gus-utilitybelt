import { ns } from './ns.ts';

export default ns({
	pt: {
		address: "Endereço",
		city: "Cidade",
		street: "Logradouro",
		minimum: "Use pelo menos três caracteres na cidade e no logradouro.",
		search: "Consultar no ViaCEP",
		generate: "Gerar CEP de exemplo",
		empty: "Nenhum endereço encontrado.",
		error: "ViaCEP indisponível. Tente novamente."
	},
	en: {
		address: "Address",
		city: "City",
		street: "Street",
		minimum: "Enter at least three characters for both city and street.",
		search: "Search ViaCEP",
		generate: "Generate sample CEP",
		empty: "No address found.",
		error: "ViaCEP unavailable. Please try again."
	},
	es: {
		address: "Dirección",
		city: "Ciudad",
		street: "Calle",
		minimum: "Introduce al menos tres caracteres para ciudad y calle.",
		search: "Consultar ViaCEP",
		generate: "Generar CEP de ejemplo",
		empty: "No se encontró ninguna dirección.",
		error: "ViaCEP no disponible. Inténtalo de nuevo."
	},
	fr: {
		address: "Adresse",
		city: "Ville",
		street: "Voie",
		minimum: "Saisissez au moins trois caractères pour la ville et la voie.",
		search: "Rechercher sur ViaCEP",
		generate: "Générer un exemple de CEP",
		empty: "Aucune adresse trouvée.",
		error: "ViaCEP indisponible. Réessayez."
	}
});
