/* =========================================================
   Gera data/base_estruturacao.js a partir SOMENTE do CRM R17
   (crm_i9tmg_offline_R17.html — constante REAL_SEED).
   Nenhum dado da planilha Controle_de_Propostas_2026 é usado.

   Uso:
     node tools/gerar_base_r17.js "<caminho>/crm_i9tmg_offline_R17.html"

   As listas estruturais (status, faixas, tipos…) vêm de
   tools/cadastros_base.json — são estrutura, não dados.
   ========================================================= */
const fs = require('fs');
const path = require('path');

const arq = process.argv[2];
if (!arq || !fs.existsSync(arq)) { console.error('Informe o caminho do HTML R17.'); process.exit(1); }
const htmlR17 = fs.readFileSync(arq, 'utf8');
const ini = htmlR17.indexOf('const REAL_SEED = ');
if (ini < 0) { console.error('REAL_SEED não encontrado no HTML.'); process.exit(1); }
const fimLinha = htmlR17.indexOf('\n', ini);
const json = htmlR17.slice(ini + 'const REAL_SEED = '.length, fimLinha).trim().replace(/;$/, '');
const S = JSON.parse(json);
const BASE = JSON.parse(fs.readFileSync(path.join(__dirname, 'cadastros_base.json'), 'utf8'));

const AGORA = '2026-11-19T12:00:00.000Z';
const ts = d => (d ? String(d).slice(0, 10) + 'T12:00:00.000Z' : AGORA);
const slug = s => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const norm = s => (s || '').toString().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const num = v => { if (v === '' || v === null || v === undefined) return null; const n = Number(v); return isNaN(n) ? null : n; };
const UF_REGIAO = { RS: 'Sul', SC: 'Sul', PR: 'Sul', SP: 'Sudeste', RJ: 'Sudeste', MG: 'Sudeste', ES: 'Sudeste', GO: 'Centro-Oeste', MT: 'Centro-Oeste', MS: 'Centro-Oeste', DF: 'Centro-Oeste', BA: 'Nordeste', PE: 'Nordeste', CE: 'Nordeste', MA: 'Nordeste', RN: 'Nordeste', PB: 'Nordeste', AL: 'Nordeste', SE: 'Nordeste', PI: 'Nordeste', PA: 'Norte', AM: 'Norte', RO: 'Norte', AC: 'Norte', RR: 'Norte', AP: 'Norte', TO: 'Norte' };

/* ---------- Listas ---------- */
const listas = BASE.listas.map(l => ({ ...l, criadoEm: AGORA, atualizadoEm: AGORA }));
const listaPorNome = (tipo, nome) => { const n = norm(nome); return listas.find(l => l.tipo === tipo && norm(l.nome) === n); };
/** Retorna o id da lista; se o valor existir no R17 mas não na lista, cria o item (não descarta dado). */
const idLista = (tipo, nome) => {
  if (!nome) return '';
  const x = listaPorNome(tipo, nome); if (x) return x.id;
  const novo = { id: tipo + '_' + slug(nome), tipo, nome, ordem: 100 + listas.filter(l => l.tipo === tipo).length, ativo: true, origemDado: 'HTML R17', criadoEm: AGORA, atualizadoEm: AGORA };
  if (tipo === 'segmento') { novo.cor = '#8A9AA6'; novo.margemMeta = 18; }
  listas.push(novo); return novo.id;
};
// segmentos: cores e margem meta do R17
(S.config.segmentos || []).forEach(sg => { const id = idLista('segmento', sg.nome); const l = listas.find(x => x.id === id); l.cor = sg.cor || l.cor; l.margemMeta = sg.margemMeta != null ? sg.margemMeta : l.margemMeta; });
(S.config.origens || []).forEach(o => idLista('origem', o));
const etapaId = ordem => (listas.find(l => l.tipo === 'etapa' && l.ordem === Number(ordem)) || {}).id || '';

/* ---------- Usuários ---------- */
const usuarios = (S.config.usuarios || []).map(u => ({ id: 'usr_' + slug(u.nome.split(' ')[0]), nome: u.nome, papel: u.papel || 'Comercial', email: '', ativo: true, criadoEm: AGORA, atualizadoEm: AGORA }));
const usr = nome => { if (!nome) return ''; const n = norm(nome); const u = usuarios.find(x => norm(x.nome) === n) || usuarios.find(x => norm(x.nome.split(' ')[0]) === norm(String(nome).split(/[ /]/)[0])); return u ? u.id : ''; };

/* ---------- Equipamentos (catálogo STO do R17) ---------- */
const cat = (S.config.catalogo && S.config.catalogo.equipamentos) || [];
const equipamentos = cat.length ? cat.map(e => ({ id: 'eq_' + slug(e.nome), nome: e.nome, segmentoIds: (e.segmentos || []).map(s => idLista('segmento', s)), premissas: e.prem || [], ativo: true, criadoEm: AGORA, atualizadoEm: AGORA }))
  : BASE.equipamentos.map(e => ({ ...e, criadoEm: AGORA, atualizadoEm: AGORA }));
const eqId = nome => { const e = equipamentos.find(x => norm(x.nome) === norm(nome)); return e ? e.id : ''; };
const catLists = S.config.catalogo || {};
(catLists.projetoTipos || []).forEach(x => idLista('tipoProjeto', x));
(catLists.aluguel || []).forEach(x => idLista('itemAluguel', x));
(catLists.manutencao || []).forEach(x => idLista('itemManutencao', x));

/* ---------- Clientes, sedes e contatos ---------- */
const clientes = [], sedes = [], contatos = [];
S.clientes.forEach(c => {
  const un0 = (c.unidades || [])[0] || {};
  clientes.push({
    id: c.id, codigo: c.codigoCliente || '', razaoSocial: c.razaoSocial || c.nomeFantasia, nomeFantasia: c.nomeFantasia || c.razaoSocial, cnpj: c.cnpjRaiz || '',
    segmentoId: idLista('segmento', c.segmentoPrimario), segmentosSecundarios: (c.segmentosSecundarios || []).map(s => idLista('segmento', s)),
    vendedorId: usr(c.responsavelComercial), origemId: idLista('origem', c.origem), status: c.status || 'Ativo', site: c.site || '', pastaNuvem: c.pastaNuvem || '',
    endereco: un0.logradouro || '', cidade: un0.cidade || '', uf: un0.uf || '', pais: 'Brasil', cep: un0.cep || '', telefone: '', email: '',
    analiseCredito: c.analiseCredito || '', limiteCredito: num(c.limiteCredito), validadeCredito: c.validadeCredito || '', observacoes: c.observacoes || '', dataCadastro: c.dataCadastro || '',
    origemDado: 'HTML R17', criadoEm: ts(c.dataCadastro), atualizadoEm: AGORA,
  });
  (c.unidades || []).forEach(u => sedes.push({ id: u.id, clienteId: c.id, nome: u.nome, tipo: u.tipo || '', cnpj: u.cnpj || '', logradouro: u.logradouro || '', cidade: u.cidade || '', uf: u.uf || '', pais: 'Brasil', cep: u.cep || '', segmentoId: idLista('segmento', u.segmento), vendedorId: usr(u.responsavel), observacoes: u.observacoes || '', ativo: true, criadoEm: AGORA, atualizadoEm: AGORA }));
  (c.contatos || []).forEach(k => contatos.push({ id: k.id, clienteId: c.id, sedeId: k.unidadeId || '', nome: k.nome, cargo: k.cargo || '', area: k.area || '', papel: k.papel || '', telefone: k.telefone || '', celular: k.celular || '', email: k.email || '', linkedin: k.linkedin || '', aniversario: k.aniversario || '', notas: k.notasPessoais || '', observacoes: k.observacoes || '', principal: !!k.principal, ativo: k.ativo !== false, criadoEm: AGORA, atualizadoEm: AGORA }));
});
const sedePorId = Object.fromEntries(sedes.map(s => [s.id, s]));

/* ---------- Registros comerciais ---------- */
const oportunidades = [], propostas = [], stos = [], prospeccoes = [], atividades = [], contratos = [];
const isCapex = o => o.tipoNegocio === 'Capex' || !!o.stoCapex;
const PERDA = ['Reprovada', 'Declinada', 'Cancelada'];
const temSto = o => Object.keys(o).some(k => /^sto[A-Z]/.test(k));
let nAtv = 0;
const novaAtv = a => { nAtv++; atividades.push({ id: 'atv_' + String(nAtv).padStart(5, '0'), categoria: 'Follow-up', tipoAtividadeId: '', titulo: '', descricao: '', clienteId: '', prospeccaoId: '', oportunidadeId: '', propostaId: '', contratoId: '', responsavelId: '', data: '', hora: '', prioridade: 'Média', status: 'A fazer', dataConclusao: '', resultado: '', observacoes: '', recorrencia: 'Nenhuma', lembrete: false, criadoEm: AGORA, atualizadoEm: AGORA, ...a }); };

S.opps.forEach(o => {
  const vend = usr(o.responsavelComercial);
  const sede = sedePorId[o.unidadeId];
  /* ---- Prospecção ---- */
  if (o.natureza === 'Prospecção') {
    const res = o.prospResultado || '';
    const mStatus = /Status:\s*(.+)$/.exec(res);
    const forma = mStatus ? mStatus[1].trim() : '';
    const mapForma = { 'contato via email': 'Contato via e-mail', 'contato via whatsapp': 'Contato via WhatsApp', 'contato via email / whatsapp': 'Contato via e-mail / WhatsApp', 'contato via linkedin': 'Contato via LinkedIn', visita: 'Visita comercial', convite: 'Convite', 'contato local': 'Contato local' };
    const formaNome = mapForma[forma.toLowerCase()] || forma;
    const resultado = res.replace(/\s*·?\s*Status:.*$/, '').trim();
    const st = o.prospStatus || 'A visitar';
    const realizada = st === 'Visitado' || st === 'Evoluiu';
    prospeccoes.push({
      id: o.id, clienteId: o.clienteId || '', sedeId: o.unidadeId || '', empresa: null, vendedorIds: vend ? [vend] : [], tipoVisitaId: formaNome ? idLista('tipoVisita', formaNome) : '',
      objetivo: o.titulo && o.titulo !== 'Prospecção' ? o.titulo : (formaNome ? 'Prospecção — ' + formaNome : 'Prospecção'), dataPrevista: o.prospData || o.dataProximaAcao || '', dataRealizada: realizada ? (o.prospData || '') : '',
      cidade: sede ? sede.cidade : '', uf: sede ? sede.uf : '', segmentoId: idLista('segmento', o.segmento), statusId: idLista('statusProspeccao', st), resultado, potencial: '',
      proximaAcao: o.proximaAcao || '', dataProximoContato: '', observacoes: '', oportunidadeId: '', dataAtualizacao: o.ultimaInteracao || o.dataCriacao || '',
      origemDado: 'HTML R17', criadoEm: ts(o.dataCriacao), atualizadoEm: AGORA,
    });
    if (o.dataProximaAcao || o.prospData) {
      novaAtv({ categoria: 'Visita', tipoAtividadeId: idLista('tipoAtividade', realizada ? 'Visita comercial' : 'Outro'), titulo: 'Visita — ' + ((S.clientes.find(c => c.id === o.clienteId) || {}).nomeFantasia || ''), descricao: o.proximaAcao || o.titulo || '', clienteId: o.clienteId || '', prospeccaoId: o.id, responsavelId: vend, data: o.prospData || o.dataProximaAcao, status: realizada ? 'Feito' : 'A fazer', dataConclusao: realizada ? (o.prospData || o.dataProximaAcao) : '', resultado: realizada ? resultado : '', criadoEm: ts(o.dataCriacao) });
    }
    return;
  }

  /* ---- Oportunidade ---- */
  const opId = o.id;
  const hist = (o.historico || []).filter(h => typeof h.estagio === 'number').map(h => ({ etapaId: etapaId(h.estagio), data: (h.data || '').slice(0, 10), usuario: h.usuario || '' }));
  const etapaAtual = etapaId(o.estagio || 1);
  if (!hist.length || hist[hist.length - 1].etapaId !== etapaAtual) hist.push({ etapaId: etapaAtual, data: o.dataCriacao || '', usuario: o.responsavelComercial || '' });
  oportunidades.push({
    id: opId, titulo: o.titulo || '', clienteId: o.clienteId || '', sedeId: o.unidadeId || '', contatoId: o.contatoId || '', vendedorId: vend,
    segmentoId: idLista('segmento', o.segmento), origemId: idLista('origem', o.origem), etapaId: etapaAtual, probabilidade: num(o.probabilidade),
    valorEstimado: num(o.valorEstimado), previsaoFechamento: o.previsaoFechamento || '', natureza: o.natureza === 'Consulta de preço' ? 'Consulta de preço' : 'Proposta efetiva',
    qualificacao: { escopo: !!o.qEscopo, demanda: !!o.qDemanda, decisor: !!o.qDecisor, pedido: !!o.qPedido, pedidoTipo: o.qPedidoTipo || '' },
    visitaTecnica: !!o.visitaTecnica, reuniao: !!o.reuniao, concorrentes: o.concorrentes || '', perdida: false, motivoPerdaId: '',
    dataEfetivacao: o.dataEfetivacao || '', ultimaInteracao: o.ultimaInteracao || '', proximaAcao: o.proximaAcao || '', dataProximaAcao: o.dataProximaAcao || '',
    historicoEtapas: hist, observacoes: '', origemDado: 'HTML R17', criadoEm: ts(o.dataCriacao), atualizadoEm: AGORA,
  });
  const stoAvulso = o.natureza === 'STO'; // STO avulso: R17 não conta como proposta (fica só a STO + oportunidade)

  /* ---- Proposta ---- */
  const tipos = (o.tipoNegocio || '').split(',').map(t => t.trim()).filter(Boolean);
  const linhas = tipos.map(t => idLista('produto', t));
  const vp = num(o.valorProposto);
  const valores = {};
  if (vp) { if (linhas.length === 1) valores[linhas[0]] = vp; else valores.nd = vp; } // "nd" = não detalhado por tipo (R17 guarda só o total)
  const ganha = !PERDA.includes(o.status) && (o.status === 'Aprovada' || (o.estagio || 0) >= 7);
  const prId = stoAvulso ? '' : 'pr_' + String(opId).replace(/^op_/, '');
  const stoId = temSto(o) ? 'sto_' + String(opId).replace(/^op_/, '') : '';
  if (!stoAvulso) propostas.push({
    id: prId, codigo: (o.codigo || '').trim(), categoria: isCapex(o) ? 'CAPEX' : 'Comercial', oportunidadeId: opId, stoId, clienteId: o.clienteId || '', sedeId: o.unidadeId || '', contatoId: o.contatoId || '',
    vendedorId: vend, responsavelElaboracaoId: usr(o.responsavelElaboracao), responsavelAcompId: '', descricao: o.titulo || '', linhas, valores, moeda: 'BRL', condicoesComerciais: '', validadeProposta: '',
    status: ganha && o.status !== 'Aprovada' ? 'Aprovada' : (o.status || 'Recebida'), statusElaboracao: '', statusCapex: '',
    dataEntrada: o.dataRecebimento || '', /* sem substituto: se o R17 não tem a data, não inventamos */ dataLimite: o.prazoCliente || '', dataEnvio: o.dataEnvio || '',
    dataPedido: ganha ? (o.dataFechamento || '') : '', dataDecisao: !ganha && PERDA.includes(o.status) ? (o.dataFechamento || '') : '',
    valorFechado: num(o.valorFechado), valorConsolidado: num(o.valorConsolidado), motivoPerdaId: idLista('motivoPerda', o.motivoPerda),
    margemMeta: num(o.margemMeta), margemProposta: num(o.margemProposta), margemFechada: num(o.margemFechada), justificativaMargem: o.justificativaDesvio || '',
    revisao: o.revisaoProposta || '', linkProposta: '', linkPasta: o.linkAnexos || '', ocCliente: '', faixaEstimadaId: '', contratoId: o.contratoMaeId ? 'ct_' + String(o.contratoMaeId).replace(/^op_/, '') : '',
    observacoes: '', arquivada: false, historico: [{ data: AGORA, usuario: 'Migração', acao: 'Importada', detalhe: 'Base do CRM R17' }],
    origemDado: 'HTML R17', criadoEm: ts(o.dataCriacao), atualizadoEm: AGORA,
  });

  /* ---- Contrato guarda-chuva ---- */
  if (o.guardaChuva) {
    contratos.push({ id: 'ct_' + String(opId).replace(/^op_/, ''), numero: (o.codigo || '').trim(), descricao: o.titulo || '', clienteId: o.clienteId || '', sedeId: o.unidadeId || '', propostaOrigemId: prId,
      categoriaId: idLista('categoriaContrato', 'Guarda-chuva (por demanda)'), vigenciaInicio: o.contratoInicio || '', vigenciaFim: o.contratoFim || '', teto: num(o.valorFechado), ocCliente: '', vendedorId: vend, encerrado: false,
      demandasLegado: o.demandas || [], observacoes: '', origemDado: 'HTML R17', criadoEm: ts(o.dataCriacao), atualizadoEm: AGORA });
  }

  /* ---- STO ---- */
  if (stoId) {
    const flags = [['stoFabricacao', 'Fabricação'], ['stoObras', 'Obra'], ['stoProjeto', 'Projeto'], ['stoPeca', 'Peça de Reposição'], ['stoManutencao', 'Manutenção'], ['stoAluguel', 'Aluguel'], ['stoTreinamentos', 'Treinamentos'], ['stoMaoObra', 'Mão de Obra']];
    const escopo = [['stoEletrica', 'eletrica'], ['stoCivil', 'civil'], ['stoMontagem', 'montagem'], ['stoIcamento', 'icamento'], ['stoPneumatica', 'pneumatica'], ['stoDespoeiramento', 'despoeiramento'], ['stoInstrumentos', 'instrumentos'], ['stoTelhamento', 'telhamento'], ['stoJateamento', 'jateamento']];
    const infra = ['infraEletrica', 'infraConteiner', 'infraBanheiro', 'infraVestiario', 'infraRestaurante', 'infraComiss'].filter(k => o[k]);
    const completo = !!o.stoAtividade && flags.some(([k]) => o[k]) && !(o.stoFabricacao && !(o.stoEquip || []).length) && !(o.stoProjeto && !o.stoProjTipo) && (o.stoCondFin || o.stoCondFabril || o.stoCondQual || o.stoCondLegal) && !!o.stoRev;
    stos.push({
      id: stoId, numero: o.stoNumero || ((o.codigo || '').trim() ? o.codigo.trim() + '_STO' : ''), oportunidadeId: opId, propostaId: prId, clienteId: o.clienteId || '', sedeId: o.unidadeId || '',
      responsavelId: vend, dataAbertura: o.dataCriacao || '', dataPrevista: o.stoDataPrevista || '', atividade: o.stoAtividade || o.titulo || '', local: o.stoLocal || '', freteId: o.stoFrete ? idLista('tipoFrete', o.stoFrete) : '',
      tipos: flags.filter(([k]) => o[k]).map(([, n]) => idLista('produto', n)), consulta: !!o.stoConsulta, capex: isCapex(o), /* Capex agora é marcação da STO, não tipo de orçamento */ produto: o.stoProduto || '', densidade: o.stoDensidade || '', granulometria: o.stoGranulometria || '', umidade: o.stoUmidade || '', info: o.stoInfo || '',
      equipamentos: (o.stoEquip || []).map(e => ({ equipamentoId: eqId(e.tipo), nome: e.tipo, premissas: e.prem || {}, obs: e.obs || '' })),
      peca: { equipamentos: o.stoPecaEquip || '', itens: o.stoPecaItens || '' }, manutencao: { equipamentos: (Array.isArray(o.stoManut) ? o.stoManut : []).map(m => ({ equipamentoId: eqId(m.tipo), nome: m.tipo, itensIds: (m.itens || []).map(i => idLista('itemManutencao', i)) })), itens: o.stoManutItens || '', itensIds: [] },
      aluguel: { itemId: o.stoAluguelItem ? idLista('itemAluguel', o.stoAluguelItem) : '', obs: o.stoAluguelObs || '' }, obra: { inicio: o.stoObraIni || '', fim: o.stoObraFim || '', infra, obs: o.stoObraObs || '' },
      projeto: { tipoId: o.stoProjTipo ? idLista('tipoProjeto', o.stoProjTipo) : '', premissa: o.stoProjPrem || '' }, treinamentos: o.stoTreino || '', maoObra: { funcoes: o.stoMoFuncoes || '', periodo: o.stoMoPeriodo || '' },
      escopo: escopo.filter(([k]) => o[k]).map(([, v]) => v), escopoObs: '', condicoes: { financeira: !!o.stoCondFin, fabril: !!o.stoCondFabril, qualidade: !!o.stoCondQual, legal: !!o.stoCondLegal, outros: o.stoCondOutros || '' },
      revisoes: (o.stoRevisoes && o.stoRevisoes.length ? o.stoRevisoes : (o.stoRev !== undefined && o.stoRev !== '' ? [{ rev: Number(o.stoRev) || 0, data: '', usuario: '' }] : [])),
      situacao: o.natureza === 'STO' ? (completo ? 'Em elaboração' : 'Aberta') : 'Proposta emitida', atualizacoes: [], observacoes: '', origemDado: 'HTML R17', criadoEm: ts(o.dataCriacao), atualizadoEm: AGORA,
    });
  }
  /* ---- Follow-up (próxima ação) ---- */
  if (!stoAvulso && o.dataProximaAcao && !PERDA.includes(o.status) && !ganha) {
    novaAtv({ categoria: 'Follow-up', tipoAtividadeId: idLista('tipoAtividade', 'Outro'), titulo: o.proximaAcao || 'Follow-up', clienteId: o.clienteId || '', oportunidadeId: opId, propostaId: prId, responsavelId: vend, data: o.dataProximaAcao, criadoEm: ts(o.dataCriacao) });
  }
});

/* Interações registradas no R17 → atividades concluídas (histórico de relacionamento) */
(S.interacoes || []).forEach(i => novaAtv({ categoria: 'Tarefa', tipoAtividadeId: idLista('tipoAtividade', i.tipo || 'Outro'), titulo: i.tipo || 'Interação', descricao: i.resumo || i.descricao || '', clienteId: i.clienteId || '', oportunidadeId: i.oppId || i.oportunidadeId || '', responsavelId: usr(i.usuario || i.responsavel), data: (i.data || '').slice(0, 10), status: 'Feito', dataConclusao: (i.data || '').slice(0, 10) }));

/* ---------- Linha de EXEMPLO (Controle de Propostas) ----------
   Mostra como fica uma proposta com todos os campos da planilha.
   Marcada com exemplo:true → não entra em indicadores, funil nem dashboard. */
const P = n => idLista('produto', n);
clientes.push({ id: 'cl_exemplo', codigo: 'EX_00', razaoSocial: 'Cliente Exemplo (TESTE)', nomeFantasia: 'Cliente Exemplo (TESTE)', cnpj: '', segmentoId: idLista('segmento', 'Fertilizantes'), segmentosSecundarios: [], vendedorId: usuarios[1] ? usuarios[1].id : '', origemId: idLista('origem', 'Outros'), status: 'Prospect', site: '', pastaNuvem: '', endereco: '', cidade: 'Curitiba', uf: 'PR', pais: 'Brasil', cep: '', telefone: '', email: '', analiseCredito: '', limiteCredito: null, validadeCredito: '', observacoes: 'Registro de exemplo para demonstrar o Controle de Propostas. Pode ser excluído.', dataCadastro: '2026-11-19', exemplo: true, origemDado: 'Exemplo', criadoEm: AGORA, atualizadoEm: AGORA });
sedes.push({ id: 'un_cl_exemplo_1', clienteId: 'cl_exemplo', nome: 'Cliente Exemplo — Curitiba', tipo: 'Planta', cnpj: '', logradouro: '', cidade: 'Curitiba', uf: 'PR', pais: 'Brasil', cep: '', segmentoId: idLista('segmento', 'Fertilizantes'), vendedorId: '', observacoes: '', ativo: true, exemplo: true, criadoEm: AGORA, atualizadoEm: AGORA });
contatos.push({ id: 'ct_cl_exemplo_1', clienteId: 'cl_exemplo', sedeId: 'un_cl_exemplo_1', nome: 'Contato Exemplo', cargo: 'Comprador', area: 'Suprimentos', papel: 'Decisor', telefone: '', celular: '', email: 'contato@exemplo.com', linkedin: '', aniversario: '', notas: '', principal: true, ativo: true, exemplo: true, criadoEm: AGORA, atualizadoEm: AGORA });
oportunidades.push({ id: 'op_exemplo', titulo: 'EXEMPLO — Correia transportadora + montagem', clienteId: 'cl_exemplo', sedeId: 'un_cl_exemplo_1', contatoId: 'ct_cl_exemplo_1', vendedorId: usuarios[1] ? usuarios[1].id : '', segmentoId: idLista('segmento', 'Fertilizantes'), origemId: idLista('origem', 'Indicação'), etapaId: etapaId(5), probabilidade: 60, valorEstimado: 850000, previsaoFechamento: '2026-12-15', natureza: 'Proposta efetiva', qualificacao: { escopo: true, demanda: true, decisor: true, pedido: true, pedidoTipo: 'Formal (RFQ)' }, visitaTecnica: true, reuniao: false, concorrentes: '', perdida: false, motivoPerdaId: '', historicoEtapas: [{ etapaId: etapaId(1), data: '2026-11-03', usuario: 'Exemplo' }, { etapaId: etapaId(5), data: '2026-11-12', usuario: 'Exemplo' }], observacoes: '', exemplo: true, origemDado: 'Exemplo', criadoEm: AGORA, atualizadoEm: AGORA });
propostas.push({ id: 'pr_exemplo', codigo: 'EX_000126', categoria: 'Comercial', oportunidadeId: 'op_exemplo', stoId: '', clienteId: 'cl_exemplo', sedeId: 'un_cl_exemplo_1', contatoId: 'ct_cl_exemplo_1', vendedorId: usuarios[1] ? usuarios[1].id : '', responsavelElaboracaoId: usuarios[0] ? usuarios[0].id : '', responsavelAcompId: '', descricao: 'EXEMPLO — Correia transportadora + montagem (linha de teste)', linhas: [P('Fabricação'), P('Obra'), P('Projeto')], valores: { [P('Fabricação')]: 520000, [P('Obra')]: 280000, [P('Projeto')]: 50000 }, moeda: 'BRL', condicoesComerciais: '30/60/90 dias', validadeProposta: '2026-12-31', status: 'Entregue/Enviado', statusElaboracao: 'Concluído', statusCapex: '', dataEntrada: '2026-11-03', dataLimite: '2026-11-14', dataEnvio: '2026-11-12', dataPedido: '', dataDecisao: '', valorFechado: null, valorConsolidado: null, motivoPerdaId: '', margemMeta: 18, margemProposta: 19, margemFechada: null, justificativaMargem: '', revisao: '0', linkProposta: '', linkPasta: '', ocCliente: '', faixaEstimadaId: listas.find(l => l.tipo === 'faixaValor' && l.ordem === 3) ? listas.find(l => l.tipo === 'faixaValor' && l.ordem === 3).id : '', contratoId: '', observacoes: 'Linha de TESTE: demonstra os campos do Controle de Propostas. Não entra nos indicadores. Pode ser excluída.', arquivada: false, exemplo: true, historico: [{ data: AGORA, usuario: 'Sistema', acao: 'Exemplo criado', detalhe: 'Linha de teste' }], origemDado: 'Exemplo', criadoEm: AGORA, atualizadoEm: AGORA });
novaAtv({ categoria: 'Follow-up', tipoAtividadeId: idLista('tipoAtividade', 'E-mail'), titulo: 'EXEMPLO — Cobrar retorno da proposta EX_000126', clienteId: 'cl_exemplo', oportunidadeId: 'op_exemplo', propostaId: 'pr_exemplo', responsavelId: usuarios[1] ? usuarios[1].id : '', data: '2026-11-26', exemplo: true });

/* ---------- Metas e configuração ---------- */
const metas = num(S.config.metaVendas) ? [{ id: 'meta_2026', ano: 2026, vendedorId: '', valor: num(S.config.metaVendas), criadoEm: AGORA, atualizadoEm: AGORA }] : [];
const config = [{ k: 'posVenda', v: S.config.posvenda || (BASE.config.find(c => c.k === 'posVenda') || {}).v }, { k: 'seqProp', v: S.config.seqProp || {} }];

/* Vínculo do histórico pelo código: STO "XX_nnnnaa_STO" sem proposta → proposta "XX_nnnnaa" (se existir). */
stos.filter(t => !t.propostaId && t.numero).forEach(t => {
  const cod = t.numero.replace(/_STO\d*$/i, '').trim().toUpperCase();
  const pr = propostas.find(x => (x.codigo || '').toUpperCase() === cod && !x.stoId);
  if (pr) { t.propostaId = pr.id; pr.stoId = t.id; t.situacao = 'Proposta emitida'; }
});

/* Acompanhamento de proposta (micro gerenciamento): só um exemplo, ligado à proposta de teste. */
const acompanhamentos = [
  { id: 'acp_exemplo_1', propostaId: 'pr_exemplo', descricao: 'EXEMPLO — Acompanhamento do orçamento de elétrica', responsavelId: usuarios[0] ? usuarios[0].id : '', dataLimite: '2026-11-27', concluida: false, dataConclusao: '', exemplo: true, criadoEm: AGORA, atualizadoEm: AGORA },
  { id: 'acp_exemplo_2', propostaId: 'pr_exemplo', descricao: 'EXEMPLO — Mecânica já orçada', responsavelId: usuarios[2] ? usuarios[2].id : '', dataLimite: '2026-11-20', concluida: true, dataConclusao: '2026-11-19', exemplo: true, criadoEm: AGORA, atualizadoEm: AGORA },
];
const stores = { listas, usuarios, equipamentos, clientes, sedes, contatos, metas, config, oportunidades, propostas, stos, prospeccoes, atividades, contratos, acompanhamentos, auditoria: [] };
const seed = {
  schemaVersion: 1, geradoEm: AGORA,
  descricao: 'Base do CRM R17 (clientes, sedes, contatos, propostas 2022–2026, STO, prospecção e contratos). Sem dados da planilha. Inclui 1 proposta de EXEMPLO que não entra nos indicadores.',
  relatorio: { origem: path.basename(arq), contagem: Object.fromEntries(Object.entries(stores).map(([k, v]) => [k, v.length])) },
  stores,
};
const saida = path.join(__dirname, '..', 'data', 'base_estruturacao.js');
fs.writeFileSync(saida, '/* Base de estruturação do CRM I9 TMG — gerada por tools/gerar_base_r17.js a partir do CRM R17. Não editar manualmente. */\nwindow.CRM_SEED = ' + JSON.stringify(seed) + ';\n');
console.log('Gerado', saida); console.log(seed.relatorio.contagem);
