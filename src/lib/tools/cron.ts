// Descrição legível de expressões cron de 5 campos (pt, en, es, fr). Usada pela UI e pela API de IA.
// Não importa o módulo de i18n: também roda no Bun, fora do Svelte.

export const CRON_FIELDS = ['Minuto', 'Hora', 'Dia do mês', 'Mês', 'Dia da semana'] as const;

export type CronLang = 'pt' | 'en' | 'es' | 'fr';

const TEXT: Record<CronLang, {
	everyMinute: string;
	everyN: (n: string) => string;
	atMinute: (m: string) => string;
	at: (t: string) => string;
	daily: string;
	weekdays: string;
	dow: (d: string) => string;
	dom: (d: string) => string;
	fields: readonly [string, string, string, string, string];
	runs: string;
	or: string;
}> = {
	pt: {
		everyMinute: 'Executa a cada minuto.',
		everyN: (n) => `Executa a cada ${n} minutos.`,
		atMinute: (m) => `Executa no minuto ${m} de cada hora.`,
		at: (t) => `Às ${t}`,
		daily: ' todos os dias',
		weekdays: ', de segunda a sexta-feira',
		dow: (d) => `, ${d}`,
		dom: (d) => ` no dia ${d} de cada mês`,
		fields: CRON_FIELDS, runs: 'Executa com', or: 'ou'
	},
	en: {
		everyMinute: 'Runs every minute.',
		everyN: (n) => `Runs every ${n} minutes.`,
		atMinute: (m) => `Runs at minute ${m} of every hour.`,
		at: (t) => `Runs at ${t}`,
		daily: ' every day',
		weekdays: ' Monday through Friday',
		dow: (d) => ` on ${d}`,
		dom: (d) => ` on day ${d} of every month`,
		fields: ['Minute', 'Hour', 'Day of month', 'Month', 'Day of week'], runs: 'Runs with', or: 'or'
	},
	es: {
		everyMinute: 'Se ejecuta cada minuto.',
		everyN: (n) => `Se ejecuta cada ${n} minutos.`,
		atMinute: (m) => `Se ejecuta en el minuto ${m} de cada hora.`,
		at: (t) => `Se ejecuta a las ${t}`,
		daily: ' todos los días',
		weekdays: ' de lunes a viernes',
		dow: (d) => `, el ${d}`,
		dom: (d) => ` el día ${d} de cada mes`,
		fields: ['Minuto', 'Hora', 'Día del mes', 'Mes', 'Día de la semana'], runs: 'Se ejecuta con', or: 'o'
	},
	fr: {
		everyMinute: 'S’exécute chaque minute.',
		everyN: (n) => `S’exécute toutes les ${n} minutes.`,
		atMinute: (m) => `S’exécute à la minute ${m} de chaque heure.`,
		at: (t) => `S’exécute à ${t}`,
		daily: ' tous les jours',
		weekdays: ' du lundi au vendredi',
		dow: (d) => `, le ${d}`,
		dom: (d) => ` le ${d} de chaque mois`,
		fields: ['Minute', 'Heure', 'Jour du mois', 'Mois', 'Jour de la semaine'], runs: 'S’exécute avec', or: 'ou'
	}
};

export function describeCron(p: string[], lang: CronLang = 'pt'): string {
	const L = TEXT[lang] ?? TEXT.pt;
	const [m, h, dom, mon, dow] = p.map((part) => part === '?' ? '*' : part);
	const fixed = /^\d+$/;
	const step = m.match(/^\*\/(\d+)$/);
	const unrestricted = dom === '*' && mon === '*' && dow === '*';
	const weekdays = dom === '*' && /^(1-5|MON-FRI)$/i.test(dow);
	if (h === '*' && unrestricted) {
		if (m === '*') return L.everyMinute;
		if (step) return L.everyN(step[1]);
		if (fixed.test(m)) return L.atMinute(m);
	}

	const time = fixed.test(h) && fixed.test(m)
		? `${h.padStart(2, '0')}:${m.padStart(2, '0')}`
		: null;
	if (time && unrestricted) return L.at(time) + L.daily + '.';
	if (time && dom === '*' && mon === '*') {
		if (weekdays) return L.at(time) + L.weekdays;
		if (fixed.test(dow)) {
			const day = new Date(Date.UTC(2024, 0, 7 + Number(dow) % 7));
			const name = new Intl.DateTimeFormat(lang, { weekday: 'long', timeZone: 'UTC' }).format(day);
			return L.at(time) + L.dow(name) + '.';
		}
	}
	if (time && mon === '*' && dow === '*' && fixed.test(dom)) return L.at(time) + L.dom(dom) + '.';

	const [minuteLabel, hourLabel, dateLabel, monthLabel, weekdayLabel] = L.fields.map((label) => label.toLocaleLowerCase(lang));
	const interval = step ? L.everyN(step[1]) : h === '*' && fixed.test(m) ? L.atMinute(m) : h === '*' && m === '*' ? L.everyMinute : '';
	const conditions = [];
	if (!time) {
		if (m !== '*' && !interval) conditions.push(`${minuteLabel} ${m}`);
		if (h !== '*') conditions.push(`${hourLabel} ${h}`);
	}
	if (mon !== '*') conditions.push(`${monthLabel} ${mon}`);
	const calendarDays = [];
	if (dom !== '*') calendarDays.push(`${dateLabel} ${dom}`);
	if (dow !== '*' && !weekdays) calendarDays.push(`${weekdayLabel} ${dow}`);
	if (calendarDays.length) conditions.push(calendarDays.join(` ${L.or} `));

	const details = new Intl.ListFormat(lang, { type: 'conjunction' }).format(conditions);
	const prefix = time ? L.at(time) : interval.replace(/\.$/, '');
	const description = prefix ? (details ? `${prefix} (${details})` : prefix) : `${L.runs} ${details}`;
	return description + (weekdays ? L.weekdays : '') + '.';
}
