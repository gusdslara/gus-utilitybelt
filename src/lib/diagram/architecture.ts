import { diagramColor, technologies } from './catalog.ts';
import { makeDiagram, makeEdge, makeNode, type DiagramEdge, type DiagramNode, type Port, type Relation } from './model.ts';

type Block = [key: string, tech: string, title: string, x: number, y: number, body?: string, parent?: string, size?: [number, number]];
type Link = [from: string, to: string, label: string, sides?: [Port, Port], kind?: Relation];

function architecture(name: string, description: string, blocks: Block[], connections: Link[]) {
	return {
		name, category: 'Engenharia de software', description,
		create() {
			const ids = new Map<string, DiagramNode>();
			for (const [key, id, title, x, y, body = '', parent, size] of blocks) {
				const tech = technologies.get(id);
				if (!tech) throw new Error(`Unknown technology: ${id}`);
				const group = parent ? ids.get(parent) : undefined;
				if (parent && group?.shape !== 'group') throw new Error(`Unknown container: ${parent}`);
				ids.set(key, makeNode(tech.shape, title || tech.name, x, y, {
					body, color: diagramColor(tech), technology: id,
					...(group ? { parent: group.id } : {}),
					...(size ? { width: size[0], height: size[1] } : {})
				}));
			}
			const edges = connections.map(([from, to, label, sides, kind = 'arrow']): DiagramEdge => ({
				...makeEdge(ids.get(from)!.id, ids.get(to)!.id, kind, label),
				...(sides ? { fromPort: sides[0], toPort: sides[1] } : {})
			}));
			return makeDiagram(name, [...ids.values()], edges);
		}
	};
}

const down: [Port, Port] = ['bottom', 'top'];
const across: [Port, Port] = ['right', 'left'];
const up: [Port, Port] = ['top', 'bottom'];

export const architectureTemplates = [
	architecture('Arquitetura · VPS e redes', 'VPS com Docker, ingresso HTTPS, rede privada para dados e observabilidade.', [
		['edge', 'public-subnet', 'Borda pública', 613, 139, 'DNS, CDN e TLS', undefined, [1100, 172]],
		['host', 'vps', 'VPS · produção', 613, 515, 'Ubuntu LTS · Docker Compose', undefined, [1100, 544]],
		['app', 'public-subnet', 'Rede de aplicação', 613, 405, '172.20.0.0/24 · somente o proxy publica portas', 'host', [1020, 206]],
		['data', 'private-subnet', 'Rede privada de dados', 613, 631, '172.21.0.0/24 · sem portas públicas', 'host', [1020, 206]],
		['user', 'browser', 'Cliente web', 190, 149, 'HTTPS', 'edge'],
		['dns', 'cloudflare', 'DNS + CDN', 407, 149, 'Cloudflare', 'edge'],
		['waf', 'waf', 'Firewall / WAF', 647, 149, 'HTTPS · 443', 'edge'],
		['obs', 'grafana', 'Observabilidade', 982, 149, 'Grafana + Prometheus', 'edge'],
		['proxy', 'nginx', 'Gateway · NGINX', 216, 426, 'Proxy reverso · :443', 'app'],
		['web', 'nextdotjs', 'Frontend · Next.js', 465, 426, 'Renderização web · :3000', 'app'],
		['api', 'nestjs', 'API · NestJS', 716, 426, 'REST · :8080', 'app'],
		['worker', 'docker', 'Worker · Docker', 969, 426, 'Processamento assíncrono', 'app'],
		['db', 'postgresql', 'PostgreSQL', 465, 654, 'Volume persistente · :5432', 'data', [204, 92]],
		['redis', 'redis', 'Redis', 716, 654, 'Cache e tarefas · :6379', 'data', [184, 92]],
		['backup', 'object-storage', 'Backups externos', 969, 654, 'Object storage · retenção', 'data'],
	], [
		['user', 'dns', 'HTTPS', across], ['dns', 'waf', 'TLS', across], ['waf', 'proxy', ':443', down],
		['proxy', 'web', '/', across], ['web', 'api', 'REST', across], ['api', 'worker', 'Jobs', across, 'dashed'],
		['api', 'db', 'SQL', down], ['api', 'redis', 'Cache', down], ['worker', 'redis', 'Fila', down],
		['worker', 'backup', 'Backup', down], ['worker', 'obs', 'Métricas', up, 'dashed'],
	]),
	architecture('Deploy · AWS VPC', 'VPC com subnets públicas e privadas, balanceador, ECS e RDS.', [
		['cloud', 'aws', 'AWS · Região', 620, 409, 'Produção', undefined, [1090, 687]],
		['vpc', 'vpc', 'VPC · 10.0.0.0/16', 610, 448, 'Distribuição por zonas de disponibilidade', 'cloud', [982, 546]],
		['public', 'public-subnet', 'Subnets públicas', 610, 310, 'ALB + NAT Gateway', 'vpc', [892, 168]],
		['private', 'private-subnet', 'Subnets privadas', 610, 551, 'Aplicação e banco sem IP público', 'vpc', [892, 230]],
		['client', 'browser', 'Usuário externo', 338, 79, 'Navegador'],
		['dns', 'aws-route53', 'Route 53', 618, 124, 'DNS público', 'cloud'],
		['igw', 'internet-gateway', 'Internet Gateway', 310, 323, 'Rota de entrada', 'public'],
		['alb', 'load-balancer', 'Application LB', 602, 323, 'HTTPS :443', 'public'],
		['nat', 'nat-gateway', 'NAT Gateway', 898, 323, 'Saída da rede privada', 'public'],
		['ecs', 'aws-ecs', 'Serviço · ECS', 411, 555, 'Tasks em duas AZs', 'private'],
		['rds', 'aws-rds', 'RDS PostgreSQL', 685, 555, 'Multi-AZ', 'private', [174, 89]],
		['logs', 'aws-cloudwatch', 'CloudWatch', 921, 555, 'Logs e alarmes', 'private']
	], [['client','dns','DNS',across], ['dns','alb','HTTPS',down], ['igw','alb','Entrada',across], ['alb','ecs',':8080',down], ['ecs','rds','SQL',across], ['ecs','nat','Egress',up,'dashed'], ['rds','logs','Métricas',across,'dashed']]),
	architecture('Deploy · Kubernetes', 'Ingress, namespace, serviços, workloads, fila e configuração.', [
		['cluster', 'cluster', 'Cluster Kubernetes', 556, 360, 'Produção', undefined, [962, 586]],
		['ns', 'namespace', 'Namespace · app', 554, 434, 'Deployments e serviços internos', 'cluster', [880, 394]],
		['client', 'browser', 'Usuário', 200, 30, 'Navegador'],
		['ingress', 'traefikproxy', 'Ingress Controller', 554, 175, 'TLS + rotas', 'cluster'],
		['svc', 'kubernetes', 'Service · API', 320, 335, 'ClusterIP', 'ns'],
		['pod', 'docker', 'Deployment · API', 555, 335, '3 réplicas', 'ns'],
		['config', 'secrets-manager', 'ConfigMap / Secret', 800, 335, 'Configuração', 'ns'],
		['queue', 'rabbitmq', 'RabbitMQ', 555, 525, 'Mensageria', 'ns'],
		['job', 'worker', 'Deployment · worker', 800, 525, 'Consumidor assíncrono', 'ns'],
	], [['client','ingress','HTTPS',down], ['ingress','svc','Rota /api',down], ['svc','pod',':8080',across], ['pod','config','Config',across,'dashed'], ['pod','queue','Publicar',down], ['queue','job','Consumir',across]]),
	architecture('C4 · Contexto', 'Pessoas, sistema em escopo e serviços externos.', [
		['group', 'namespace', 'Sistema em escopo', 468, 276, 'Plataforma de vendas', undefined, [355, 236]],
		['client', 'user-group', 'Clientes', 105, 218, 'Compram e acompanham pedidos'],
		['admin', 'user-group', 'Operações', 105, 372, 'Gerencia atendimento'],
		['platform', 'external-system', 'Plataforma de vendas', 469, 288, 'Catálogo, checkout e pedidos', 'group', [222, 80]],
		['payments', 'stripe', 'Processadora de pagamentos', 824, 185, 'Sistema externo', undefined, [230, 80]],
		['auth', 'auth0', 'Provedor de identidade', 824, 375, 'Sistema externo', undefined, [214, 80]]
	], [['client','platform','Compra',across], ['admin','platform','Administra',across], ['platform','payments','Pagamento',across], ['platform','auth','Identidade',across]]),
	architecture('C4 · Contêineres', 'Aplicações executáveis, dependências e bancos dentro do sistema.', [
		['group', 'namespace', 'Plataforma de pedidos', 562, 274, 'Limite do sistema', undefined, [752, 420]],
		['client', 'user-group', 'Cliente', 75, 197, 'Pessoa'],
		['web', 'react', 'Aplicação web', 326, 197, 'React · SPA', 'group'],
		['api', 'fastapi', 'API de pedidos', 598, 197, 'FastAPI · Python', 'group'],
		['db', 'postgresql', 'Banco de pedidos', 828, 197, 'Dados transacionais', 'group', [170, 90]],
		['job', 'worker', 'Agendador de envios', 598, 368, 'Worker assíncrono', 'group', [200, 76]],
		['mail', 'external-system', 'Serviço de e-mail', 1050, 368, 'Sistema externo']
	], [['client','web','HTTPS',across], ['web','api','JSON',across], ['api','db','SQL',across], ['api','job','Agenda',down], ['job','mail','HTTPS',across]]),
	architecture('Microserviços e eventos', 'Gateway, serviços por domínio, bancos separados e barramento Kafka.', [
		['group', 'namespace', 'Serviços de domínio', 625, 350, 'Cada serviço controla seu próprio estado', undefined, [874, 309]],
		['gateway', 'kong', 'Gateway · Kong', 93, 345, 'Rotas externas'],
		['orders', 'springboot', 'Pedidos', 400, 301, 'API de pedidos', 'group'],
		['stock', 'go', 'Estoque', 635, 301, 'Reserva de estoque', 'group'],
		['checkout', 'nodedotjs', 'Pagamento', 866, 301, 'Confirmação', 'group'],
		['db', 'postgresql', 'Banco · pedidos', 400, 431, 'SQL', 'group'],
		['cache', 'redis', 'Redis · estoque', 635, 431, 'Disponibilidade', 'group'],
		['billing', 'mongodb', 'Banco · pagamentos', 866, 431, '', 'group'],
		['bus', 'apachekafka', 'Barramento · Kafka', 634, 611, 'PedidoCriado · EstoqueReservado · PagamentoConfirmado', undefined, [432, 78]]
	], [['gateway','orders','REST',across], ['orders','stock','Consulta',across], ['stock','checkout','Estado',across], ['orders','db','SQL',down], ['stock','cache','Cache',down], ['checkout','billing','Gravação',down], ['db','bus','Outbox',down,'dashed'], ['bus','checkout','Consome',up,'dashed']]),
	architecture('CI/CD · GitOps', 'Push, testes, imagem, registro, promoção e reconciliador.', [
		['ci', 'namespace', 'Integração contínua', 400, 193, 'Validação e entrega de artefatos', undefined, [740, 229]],
		['cd', 'cluster', 'Entrega contínua', 741, 460, 'Promoção para staging e produção', undefined, [660, 223]],
		['git', 'github', 'Repositório', 143, 209, 'Push / pull request', 'ci'],
		['test', 'githubactions', 'Testar e validar', 394, 209, 'CI · lint + unit + integração', 'ci'],
		['img', 'docker', 'Construir imagem', 645, 209, 'Tag imutável', 'ci'],
		['reg', 'object-storage', 'Registro OCI', 280, 477, 'Imagens versionadas'],
		['argo', 'argo', 'Argo CD', 546, 477, 'Sincroniza manifests', 'cd'],
		['stage', 'kubernetes', 'Staging', 746, 477, 'Smoke tests', 'cd'],
		['prod', 'kubernetes', 'Produção', 947, 477, 'Após aprovação', 'cd']
	], [['git','test','Commit',across], ['test','img','Verde',across], ['img','reg','Publica',down], ['reg','argo','Imagem',across], ['argo','stage','Deploy',across], ['stage','prod','Promove',across]]),
	architecture('Fluxo de dados · DFD', 'Entidades externas, processos, armazenamentos e fronteira de confiança.', [
		['trust', 'private-subnet', 'Fronteira de confiança', 580, 254, 'Dados internos', undefined, [767, 382]],
		['client', 'user-group', 'Cliente', 90, 206, 'Entidade externa'],
		['gateway', 'gateway', '1. Receber pedido', 337, 205, 'Validação', 'trust'],
		['processing', 'worker', '2. Calcular total', 615, 205, 'Processamento', 'trust'],
		['store', 'postgresql', 'D1. Pedidos', 615, 368, 'Armazenamento', 'trust'],
		['report', 'external-system', 'Relatórios', 1070, 205, 'Destino externo']
	], [['client','gateway','Dados do pedido',across], ['gateway','processing','Pedido válido',across], ['processing','store','Pedido calculado',down], ['processing','report','Totais',across]]),
	architecture('Arquitetura hexagonal', 'Domínio central, portas de entrada e saída e adaptadores externos.', [
		['app', 'namespace', 'Aplicação de pedidos', 506, 308, 'Portas e adaptadores', undefined, [680, 385]],
		['core', 'namespace', 'Núcleo do domínio', 519, 312, 'Sem dependências de infraestrutura', 'app', [313, 232]],
		['origin', 'browser', 'Cliente', 71, 308, 'Web / mobile'],
		['input', 'fastapi', 'Adaptador REST', 269, 324, 'Porta de entrada', 'app', [162, 76]],
		['domain', 'external-system', 'Casos de uso', 518, 324, 'Regras e entidades', 'core'],
		['output', 'gateway', 'Repositório', 756, 324, 'Porta de saída', 'app', [144, 76]],
		['db', 'postgresql', 'PostgreSQL', 965, 324, 'Adaptador de dados']
	], [['origin','input','HTTP',across], ['input','domain','Comando',across], ['domain','output','Interface',across,'dashed'], ['output','db','SQL',across]]),
	architecture('Pipeline de dados · ETL', 'Ingestão, processamento, armazenamento e consumo analítico.', [
		['group', 'data-platform', 'Plataforma de dados', 630, 254, 'Ingestão contínua e processamento em lote', undefined, [842, 388]],
		['origin', 'external-system', 'Fontes', 100, 180, 'API e logs'],
		['collector', 'apachekafka', 'Ingestão', 326, 190, 'Eventos', 'group'],
		['raw', 'aws-s3', 'Zona bruta', 611, 190, 'Object storage', 'group'],
		['etl', 'apachespark', 'Transformação', 611, 365, 'Spark · validação', 'group'],
		['warehouse', 'googlebigquery', 'Warehouse', 896, 365, 'BigQuery · tabelas', 'group'],
		['dash', 'grafana', 'Painéis / BI', 1170, 365, 'Consumo analítico']
	], [['origin','collector','Eventos',across], ['collector','raw','Lotes',across], ['raw','etl','Leitura',down], ['etl','warehouse','Dados tratados',across], ['warehouse','dash','SQL',across]])
];
