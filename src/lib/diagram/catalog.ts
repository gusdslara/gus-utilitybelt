// Os caminhos de marca são do Simple Icons 15.0.0 (CC0), https://github.com/simple-icons/simple-icons.
import brands from './brand-icons.json';
import type { Shape } from './model.ts';

export type Technology = { id: string; name: string; category: string; color: string; path: string; stroke?: boolean; shape: Shape; search: string };

const infrastructure = 'Infraestrutura e redes';
const iconPaths = {
	server: 'M3 3h18v7H3z M3 14h18v7H3z M6 6.5h.01 M6 17.5h.01 M10 6.5h8 M10 17.5h8',
	network: 'M4 3h6v6H4z M14 15h6v6h-6z M7 9v9h7 M14 3h6v6h-6z M17 9v6',
	cloud: 'M20 16a4 4 0 0 0-.8-7.9A6 6 0 0 0 8 8H6a4 4 0 0 0 0 8z',
	gateway: 'M3 12h18 M16 7l5 5-5 5 M6 4h6v4H6z M6 16h6v4H6z',
	shield: 'M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z M9 12l2 2 4-4',
	database: 'M4 6c0-5 16-5 16 0s-16 5-16 0z M4 6v12c0 5 16 5 16 0V6 M4 12c0 5 16 5 16 0',
	box: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10',
	code: 'M8 6l-6 6 6 6 M16 6l6 6-6 6 M14 4l-4 16',
	chart: 'M3 3v18h18 M6 15l4-5 4 3 6-8',
	queue: 'M3 4h17v4H3z M3 10h17v4H3z M3 16h17v4H3z',
	storage: 'M3 5h18v15H3z M3 10h18 M7 15h10',
	folder: 'M3 5h7l2 3h9v12H3z',
	globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M2 12h20 M12 2a16 16 0 0 0 0 20 16 16 0 0 0 0-20z',
	user: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 21v-2a8 7 0 0 1 16 0v2',
	mobile: 'M7 2h10v20H7z M11 18h2',
} as const;

type Generic = [id: string, name: string, icon: keyof typeof iconPaths, color: string, shape?: Shape, search?: string];
const generic: Record<string, Generic[]> = {
	[infrastructure]: [
		['vps', 'VPS / servidor virtual', 'server', '#a78bfa', 'group', 'vm máquina virtual host'],
		['vpc', 'VPC / rede privada', 'network', '#38bdf8', 'group', 'vnet cidr cloud rede network'],
		['public-subnet', 'Subnet pública', 'network', '#38bdf8', 'group', 'subrede pública dmz'],
		['private-subnet', 'Subnet privada', 'network', '#34d399', 'group', 'subrede privada'],
		['cloud-region', 'Região de cloud', 'cloud', '#a78bfa', 'group', 'region nuvem datacenter região'],
		['datacenter', 'Datacenter', 'server', '#94a3b8', 'group', 'servidor rack on-premise'],
		['cluster', 'Cluster', 'box', '#38bdf8', 'group', 'k8s kubernetes nodes containers'],
		['namespace', 'Namespace', 'folder', '#a78bfa', 'group'],
		['data-platform', 'Plataforma de dados', 'database', '#34d399', 'group'],
		['public-internet', 'Internet pública', 'globe', '#93c5fd'],
		['dns', 'DNS', 'globe', '#38bdf8', 'technology', 'resolver domínio route53'],
		['cdn', 'CDN', 'cloud', '#fbbf24'],
		['waf', 'Firewall / WAF', 'shield', '#fb7185', 'technology', 'security group ACL'],
		['gateway', 'API Gateway', 'gateway', '#a78bfa', 'technology', 'ingress gateway'],
		['internet-gateway', 'Internet Gateway', 'gateway', '#38bdf8', 'technology', 'igw rota'],
		['nat-gateway', 'NAT Gateway', 'gateway', '#fbbf24'],
		['load-balancer', 'Load balancer', 'gateway', '#38bdf8', 'technology', 'balanceador ALB NLB ELB'],
		['reverse-proxy', 'Proxy reverso', 'gateway', '#34d399'],
		['router', 'Roteador / switch', 'network', '#38bdf8'],
		['vpn', 'VPN', 'shield', '#c4b5fd'],
		['bastion', 'Bastion / jump host', 'server', '#fb7185', 'technology', 'ssh'],
		['object-storage', 'Object storage', 'storage', '#34d399', 'technology', 'bucket S3 arquivos'],
		['queue', 'Fila de mensagens', 'queue', '#fbbf24', 'technology', 'mensageria broker'],
		['secrets-manager', 'Gerenciador de segredos', 'shield', '#fbbf24', 'technology', 'vault secrets'],
		['worker', 'Worker', 'code', '#a78bfa'],
		['browser', 'Navegador web', 'globe', '#38bdf8', 'technology', 'frontend browser web'],
		['mobile-app', 'Aplicativo móvel', 'mobile', '#34d399'],
		['user-group', 'Usuários', 'user', '#a78bfa'],
		['external-system', 'Sistema externo', 'box', '#94a3b8']
	],
	'Cloud e hospedagem': [
		['aws', 'Amazon Web Services', 'cloud', '#ffb454', 'group', 'AWS'],
		['aws-ec2', 'Amazon EC2', 'server', '#ffb454', 'technology', 'AWS compute VPS VM'],
		['aws-ecs', 'Amazon ECS', 'box', '#ffb454'], ['aws-eks', 'Amazon EKS', 'box', '#ffb454'],
		['aws-lambda', 'AWS Lambda', 'code', '#ffb454'], ['aws-s3', 'Amazon S3', 'storage', '#a3e635'],
		['aws-rds', 'Amazon RDS', 'database', '#60a5fa', 'database'],
		['aws-dynamodb', 'Amazon DynamoDB', 'database', '#60a5fa', 'database'],
		['aws-sqs', 'Amazon SQS', 'queue', '#f472b6'], ['aws-sns', 'Amazon SNS', 'queue', '#f472b6'],
		['aws-eventbridge', 'Amazon EventBridge', 'gateway', '#f472b6'],
		['aws-cloudfront', 'Amazon CloudFront', 'globe', '#a78bfa'], ['aws-route53', 'Amazon Route 53', 'globe', '#a78bfa'],
		['aws-cloudwatch', 'Amazon CloudWatch', 'chart', '#f472b6'],
		['azure', 'Microsoft Azure', 'cloud', '#38bdf8', 'group'],
		['azure-aks', 'Azure Kubernetes Service', 'box', '#38bdf8', 'technology', 'AKS'],
		['azure-blob', 'Azure Blob Storage', 'storage', '#38bdf8'],
		['azure-functions', 'Azure Functions', 'code', '#38bdf8'],
		['azure-cosmos', 'Azure Cosmos DB', 'database', '#38bdf8', 'database'],
		['azure-servicebus', 'Azure Service Bus', 'queue', '#38bdf8'],
		['azure-devops', 'Azure DevOps', 'code', '#38bdf8'],
		['gcp-gke', 'Google Kubernetes Engine', 'box', '#60a5fa', 'technology', 'GKE GCP Google Cloud'],
		['gcp-cloudrun', 'Google Cloud Run', 'box', '#60a5fa', 'technology', 'GCP'],
		['gcp-pubsub', 'Google Cloud Pub/Sub', 'queue', '#60a5fa', 'technology', 'GCP'],
		['gcp-cloudstorage', 'Google Cloud Storage', 'storage', '#60a5fa', 'technology', 'GCS GCP'],
		['gcp-cloudsql', 'Google Cloud SQL', 'database', '#60a5fa', 'database', 'GCP']
	],
	'Linguagens e runtimes': [['java', 'Java', 'code', '#f97316', 'technology', 'JVM JDK'], ['csharp', 'C#', 'code', '#a78bfa', 'technology', 'csharp .net'], ['powershell', 'PowerShell', 'code', '#60a5fa'], ['zig', 'Zig', 'code', '#ffb454']],
	'Backend e integrações': [['grpc', 'gRPC', 'gateway', '#38bdf8'], ['oauth', 'OAuth / OIDC', 'shield', '#fbbf24'], ['temporal', 'Temporal', 'queue', '#94a3b8'], ['micronaut', 'Micronaut', 'code', '#a78bfa'], ['axum', 'Axum', 'code', '#fb923c']],
	'Bancos e armazenamento': [['mssql', 'SQL Server', 'database', '#fb7185', 'database', 'Microsoft MSSQL'], ['oracle-db', 'Oracle Database', 'database', '#fb7185', 'database'], ['valkey', 'Valkey', 'database', '#38bdf8', 'database'], ['qdrant', 'Qdrant', 'database', '#f472b6', 'database'], ['weaviate', 'Weaviate', 'database', '#34d399', 'database'], ['neon', 'Neon', 'database', '#34d399', 'database'], ['minio', 'MinIO', 'storage', '#fb7185', 'technology', 'S3']],
	'Rede, gateway e segurança': [['nats', 'NATS', 'queue', '#38bdf8'], ['zeromq', 'ZeroMQ', 'queue', '#fb7185']],
	'CI/CD, testes e repositórios': [['playwright', 'Playwright', 'code', '#34d399'], ['vscode', 'Visual Studio Code', 'code', '#38bdf8']],
	'Observabilidade e dados': [['jaeger', 'Jaeger', 'chart', '#38bdf8'], ['loki', 'Grafana Loki', 'chart', '#fbbf24'], ['zabbix', 'Zabbix', 'chart', '#fb7185']]
};

export const categories = Array.from(new Set([...Object.keys(generic), ...Object.keys(brands)]));
export const technologies = new Map<string, Technology>();
for (const category of categories) {
	for (const [id, name, icon, color, shape = 'technology', search = ''] of generic[category] ?? []) {
		technologies.set(id, { id, name, category, color, shape, search, path: iconPaths[icon], stroke: true });
	}
	const group = brands[category as keyof typeof brands] as Record<string, string[]> | undefined;
	for (const [id, [name, color, path]] of Object.entries(group ?? {})) {
		const previous = technologies.get(id);
		technologies.set(id, { id, name, category, color, path, shape: previous?.shape ?? (category === 'Bancos e armazenamento' ? 'database' : 'technology'), search: previous?.search ?? '' });
	}
}

export function diagramColor(tech: Technology) {
	const hex = tech.color.slice(1);
	const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
	return rgb[0] * .299 + rgb[1] * .587 + rgb[2] * .114 < 58 ? '#94a3b8' : tech.color;
}

export const normalizeSearch = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
