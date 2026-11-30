import { architectureTemplates } from './architecture.ts';
import { makeDiagram, makeEdge, makeNode, palette, type Shape, type Relation } from './model.ts';

type StarterNode = [Shape, string, number, number, string?];
type StarterEdge = [number, number, Relation, string?];

const starter = (name: string, blocks: StarterNode[], links: StarterEdge[] = []) => ({
	name, category: name.startsWith('UML') ? 'UML' : 'Geral', description: '',
	create() {
		const nodes = blocks.map(([shape, title, x, y, body], index) =>
			makeNode(shape, title, x, y, { body: body ?? '', color: palette[index % palette.length] }));
		return makeDiagram(name, nodes, links.map(([from, to, relation, label]) => makeEdge(nodes[from].id, nodes[to].id, relation, label)));
	}
});

export const templates = [
	starter('Em branco', []),
	starter('Mapa mental', [
		['topic', 'Ideia central', 375, 230], ['topic', 'Contexto', 120, 140], ['topic', 'Objetivos', 630, 104],
		['topic', 'Ideias', 630, 230], ['topic', 'Próximos passos', 630, 356], ['topic', 'Referências', 120, 320]
	], [[0, 1, 'branch'], [0, 2, 'branch'], [0, 3, 'branch'], [0, 4, 'branch'], [0, 5, 'branch']]),
	starter('Fluxograma', [
		['terminal', 'Início', 90, 175], ['process', 'Receber solicitação', 310, 175],
		['decision', 'Está completa?', 540, 175], ['process', 'Processar', 770, 90], ['process', 'Pedir dados', 770, 260],
		['terminal', 'Fim', 990, 90]
	], [[0, 1, 'arrow'], [1, 2, 'arrow'], [2, 3, 'arrow', 'Sim'], [2, 4, 'arrow', 'Não'], [3, 5, 'arrow']]),
	starter('Fluxo de automação', [
		['event', 'Gatilho', 90, 205, 'Webhook'], ['process', 'Validar entrada', 280, 205],
		['decision', 'IF válido?', 500, 205, 'status = ativo'],
		['process', 'Executar ação', 735, 100, 'Ex. criar registro'], ['process', 'Tratar exceção', 735, 310, 'Registrar e avisar'],
		['database', 'Histórico', 960, 100], ['terminal', 'Encerrar', 960, 310]
	], [[0, 1, 'arrow'], [1, 2, 'arrow'], [2, 3, 'arrow', 'Sim'], [2, 4, 'arrow', 'Não'],
		[3, 5, 'arrow', 'Sucesso'], [3, 4, 'dashed', 'Erro'], [4, 6, 'arrow']]),
	starter('UML · Classes', [
		['class', 'Pedido', 160, 100, '+ id: UUID\n+ total(): Decimal'],
		['class', 'ItemPedido', 455, 100, '+ quantidade: int\n+ subtotal(): Decimal'],
		['class', 'PedidoEspecial', 160, 305, '+ desconto: Decimal'],
		['class', 'Produto', 455, 305, '+ código: String\n+ preço: Decimal']
	], [[0, 1, 'composition', '1 : 1..*'], [2, 0, 'inheritance'], [1, 3, 'arrow', '0..* : 1']]),
	starter('UML · Casos de uso', [
		['actor', 'Cliente', 105, 170], ['usecase', 'Consultar pedidos', 365, 100],
		['usecase', 'Fazer pedido', 365, 245], ['usecase', 'Validar pagamento', 640, 245], ['actor', 'Operador', 640, 100]
	], [[0, 1, 'branch'], [0, 2, 'branch'], [2, 3, 'dashed', '«include»'], [4, 1, 'branch']]),
	starter('UML · Sequência', [
		['lifeline', 'Cliente', 115, 230], ['lifeline', 'API', 390, 230], ['lifeline', 'Banco de dados', 665, 230]
	], [[0, 1, 'arrow', 'Consultar pedido'], [1, 2, 'arrow', 'Buscar por ID'], [2, 1, 'dashed', 'Dados do pedido'], [1, 0, 'dashed', 'Resposta']]),
	starter('UML · Estados', [
		['event', 'Inicial', 85, 185], ['terminal', 'Pendente', 275, 185], ['terminal', 'Aprovado', 505, 100],
		['terminal', 'Rejeitado', 505, 270], ['event', 'Final', 735, 185]
	], [[0, 1, 'arrow'], [1, 2, 'arrow', 'aprovar'], [1, 3, 'arrow', 'rejeitar'], [2, 4, 'arrow'], [3, 4, 'arrow']]),
	starter('UML · Componentes', [
		['component', 'Aplicação', 100, 180], ['component', 'Serviço', 355, 180], ['component', 'Autenticação', 610, 90],
		['database', 'Persistência', 610, 270]
	], [[0, 1, 'dashed', 'API'], [1, 2, 'dashed', 'Token'], [1, 3, 'dashed', 'SQL']]),
	starter('UML · Atividades', [
		['event', 'Início', 80, 200], ['process', 'Preparar pedido', 265, 200], ['decision', 'Há estoque?', 495, 200],
		['process', 'Despachar', 730, 100], ['process', 'Reposição', 730, 300], ['event', 'Fim', 920, 100]
	], [[0, 1, 'arrow'], [1, 2, 'arrow'], [2, 3, 'arrow', 'Sim'], [2, 4, 'arrow', 'Não'], [3, 5, 'arrow'], [4, 2, 'dashed', 'Reavaliar']]),
	starter('Entidade–relacionamento', [
		['class', 'Cliente', 125, 150, 'PK id\nnome\ne-mail'], ['class', 'Pedido', 400, 150, 'PK id\nFK cliente_id\ndata'],
		['class', 'Item', 675, 150, 'PK id\nFK pedido_id\nquantidade']
	], [[0, 1, 'branch', '1 : N'], [1, 2, 'branch', '1 : N']]),
	...architectureTemplates
];
