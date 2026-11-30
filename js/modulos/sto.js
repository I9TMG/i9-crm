/* =========================================================
   STO — Solicitação Técnica de Orçamento
   Vinculada ao cadastro de clientes, de equipamentos e à proposta.
   A STO é o PRECURSOR da proposta: o vendedor abre a STO e, ao salvar
   uma STO nova, a linha correspondente é criada automaticamente no
   Controle de Propostas (ou no Controle CAPEX, se marcada como CAPEX).
   O histórico do R17 já vem vinculado pelo código (ex.: EU_080526_STO →
   EU_080526); STO antigas sem código ficam só como histórico.
   Mantém: pendências de STO, revisões automáticas e checklist ISO 9001.
   ========================================================= */
(function () {
  const { html } = CRM.U; const U = CRM.U, DB = CRM.DB, R = CRM.R, UI = CRM.UI;
  const { useState, useMemo } = React;
  const { Field, Inp, Sel, Txt, Btn, Modal, Check, Chips, Badge, Icon, Card, Table, Filtros, FSel, FBusca, Status, Kpi, Tabs } = UI;

  const tem = (s, nome) => (s.tipos || []).includes(R.idLista('produto', nome));
  const idCapex = () => R.idLista('produto', 'Capex');
  /** Capex deixou de ser "tipo de orçamento" na STO: agora é a marcação "Esta proposta é CAPEX". */
  const ehCapex = s => !!s.capex || (s.tipos || []).includes(idCapex());
  const optsTipos = () => R.opts('produto').filter(o => o.v !== idCapex());
  /** Pendências obrigatórias (ISO 9001) para emitir proposta — regra herdada do CRM R17. */
  R.stoFaltando = s => {
    const m = [];
    if (!(s.atividade || '').trim()) m.push('atividade');
    if (!(s.tipos || []).length && !s.capex) m.push('tipo de orçamento');
    if (tem(s, 'Fabricação') && !(s.equipamentos || []).length) m.push('equipamentos (fabricação)');
    if (tem(s, 'Projeto') && !(s.projeto || {}).tipoId) m.push('tipo de projeto');
    const c = s.condicoes || {}; if (!(c.financeira || c.fabril || c.qualidade || c.legal)) m.push('condições de atender');
    if (!(s.revisoes || []).length) m.push('revisão');
    return m;
  };
  /** Nº no padrão do R17: código da próxima proposta do cliente + "_STO" (ex.: AM_340126_STO). */
  const novoNumero = (clienteId, dataRef) => {
    const usados = new Set(DB.all('stos').map(s => (s.numero || '').toUpperCase()));
    let num = R.novoCodigoProposta(clienteId, dataRef) + '_STO';
    for (let n = 2; usados.has(num.toUpperCase()); n++) num = R.novoCodigoProposta(clienteId, dataRef) + '_STO' + String(n).padStart(2, '0');
    return num;
  };
  const rev2 = r => 'Rev. ' + String(Number(r) || 0).padStart(2, '0');
  const revAtual = s => { const l = s.revisoes || []; return l.length ? l[l.length - 1] : null; };
  const segDe = s => (R.cliente(s.clienteId) || {}).segmentoId || '';
  const propDe = s => DB.get('propostas', s.propostaId);
  /** Fase no sentido do R17: STO ainda em preenchimento × já originou proposta. */
  const faseDe = s => s.propostaId ? 'Proposta emitida' : 'Em preenchimento';

  /** Propostas em aberto sem STO (passivo do Excel antigo) — "Pendências de STO" do R17. */
  const pendenciasSto = () => {
    const comSto = new Set(DB.all('stos').map(s => s.propostaId).filter(Boolean));
    return R.propostasAtivas().filter(p => !p.stoId && !comSto.has(p.id) && R.resultado(p) === 'aberta');
  };
  /** Abre uma STO nova já preenchida a partir de uma proposta sem STO. */
  const criarStoPara = p => CRM.abrir('stoForm', { inicial: { capex: p.categoria === 'CAPEX', clienteId: p.clienteId, sedeId: p.sedeId, oportunidadeId: p.oportunidadeId, propostaId: p.id, atividade: p.descricao || '', responsavelId: p.responsavelElaboracaoId || p.vendedorId || '', numero: p.codigo ? p.codigo + '_STO' : '', situacao: 'Proposta emitida', tipos: (p.linhas || []).filter(x => x && x !== 'nd' && x !== idCapex()), consulta: (DB.get('oportunidades', p.oportunidadeId) || {}).natureza === 'Consulta de preço' } });
  CRM.criarStoParaProposta = criarStoPara;

  /* ---------- Lista de STO ---------- */
  function StoLista() {
    DB.useDB();
    const { f, set, limpar, ativos } = UI.useFiltros({ q: '', cli: '', seg: '', tipo: '', equip: '', resp: '', sit: '', fase: '', comp: '', ini: '', fim: '' }, 'sto');
    const [aba, setAba] = useState('sto');
    const t = U.normTxt(f.q);
    const rows = useMemo(() => DB.all('stos').filter(s => (!t || U.normTxt([s.numero, s.atividade, R.nomeCliente(s.clienteId), (propDe(s) || {}).codigo, s.local].join(' ')).includes(t))
      && (!f.cli || s.clienteId === f.cli) && (!f.seg || segDe(s) === f.seg) && (!f.tipo || (s.tipos || []).includes(f.tipo))
      && (!f.equip || (s.equipamentos || []).some(e => e.equipamentoId === f.equip)) && (!f.resp || s.responsavelId === f.resp) && (!f.sit || s.situacao === f.sit) && (!f.fase || faseDe(s) === f.fase)
      && (!f.comp || (f.comp === 'ok' ? !R.stoFaltando(s).length : R.stoFaltando(s).length > 0)) && (!(f.ini || f.fim) || U.noPeriodo(s.dataAbertura, f.ini, f.fim)) && R.doUsuario(s, 'responsavelId')), [DB.version, f]);
    const pend = useMemo(() => pendenciasSto().filter(p => (!t || U.normTxt([p.codigo, p.descricao, R.nomeCliente(p.clienteId)].join(' ')).includes(t))
      && (!f.cli || p.clienteId === f.cli) && (!f.seg || ((R.cliente(p.clienteId) || {}).segmentoId) === f.seg) && (!f.resp || p.vendedorId === f.resp || p.responsavelElaboracaoId === f.resp) && R.doUsuario(p)), [DB.version, f]);
    const reais = rows.filter(s => !s.exemplo);
    const incompletas = reais.filter(s => R.stoFaltando(s).length && s.situacao !== 'Cancelada');
    const cols = [
      { k: 'numero', t: 'Nº STO', r: s => { const rv = revAtual(s); return html`<div><span class="small num strong">${s.numero || '—'}</span>${rv && html`<div class="small muted">${rev2(rv.rev)}</div>`}</div>`; } },
      { k: 'dataAbertura', t: 'Abertura', r: s => U.data(s.dataAbertura) },
      { k: 'cli', t: 'Cliente', v: s => R.nomeCliente(s.clienteId), r: s => html`<div><div class="strong">${R.nomeCliente(s.clienteId)}</div><div class="small muted" title=${R.nomeLista(segDe(s))}>${R.localSede(s.sedeId)}</div></div>` },
      { k: 'atividade', t: 'Atividade', r: s => html`<div class="sto-ativ"><span class="ellipsis" title=${s.atividade}>${s.atividade || html`<span class="muted">—</span>`}</span>${s.consulta && html` <${Badge}>consulta</${Badge}>`}${ehCapex(s) && html` <${Badge} c="violet">CAPEX</${Badge}>`}</div>` },
      { k: 'tipos', t: 'Tipo / equipamentos', v: s => (s.tipos || []).map(R.nomeLista).join(', '), r: s => html`<div><span class="small">${(s.tipos || []).map(R.nomeLista).join(', ') || html`<span class="muted">—</span>`}</span>${(s.equipamentos || []).length > 0 && html`<div class="small muted ellipsis sto-eqs" title=${s.equipamentos.map(e => e.nome).join(', ')}>${s.equipamentos.map(e => e.nome).join(', ')}</div>`}</div>` },
      { k: 'resp', t: 'Responsável', v: s => R.nomeUsuario(s.responsavelId), r: s => R.curtoUsuario(s.responsavelId) },
      { k: 'comp', t: 'ISO 9001', v: s => R.stoFaltando(s).length, r: s => { const m = R.stoFaltando(s); return m.length ? html`<${Badge} c="amber" title=${'Falta: ' + m.join(', ')}>Incompleta (${m.length})</${Badge}>` : html`<${Badge} c="green">Completa</${Badge}>`; } },
      { k: 'situacao', t: 'Situação', r: s => html`<${Status} s=${s.situacao}/>` },
      { k: 'prop', t: 'Proposta', v: s => (propDe(s) || {}).codigo, r: s => { const p = propDe(s); return p ? html`<a href="#" class="num small" onClick=${e => { e.preventDefault(); CRM.abrir('propostaDetalhe', { id: p.id }); }}>${p.codigo}</a>` : html`<span class="muted">—</span>`; } },
    ];
    const colsPend = [
      { k: 'codigo', t: 'Código', r: p => html`<span class="small num strong">${p.codigo || '—'}</span>` },
      { k: 'cli', t: 'Cliente', v: p => R.nomeCliente(p.clienteId), r: p => html`<b class="strong">${R.nomeCliente(p.clienteId)}</b>` },
      { k: 'descricao', t: 'Título / descrição', r: p => html`<span class="ellipsis sto-ativ" title=${p.descricao}>${p.descricao || '—'}</span>` },
      { k: 'cat', t: 'Categoria', v: p => p.categoria, r: p => html`<${Badge} c=${p.categoria === 'CAPEX' ? 'violet' : ''}>${p.categoria}</${Badge}>` },
      { k: 'etapa', t: 'Estágio', v: p => R.ordemEtapa(R.etapaDaProposta(p)), r: p => html`<span class="small">${R.nomeLista(R.etapaDaProposta(p)) || '—'}</span>` },
      { k: 'vend', t: 'Vendedor', v: p => R.nomeUsuario(p.vendedorId), r: p => R.curtoUsuario(p.vendedorId) },
      { k: 'dataEntrada', t: 'Entrada', r: p => U.data(p.dataEntrada) },
      { k: 'acoes', t: '', nosort: true, r: p => html`<${Btn} sm icon="plus" onClick=${() => criarStoPara(p)}>Criar STO</${Btn}>` },
    ];
    const exportar = () => U.exportarExcel('STO_' + U.hoje() + '.xlsx', [{ nome: 'STO', linhas: rows, colunas: [{ t: 'Nº STO', v: s => s.numero }, { t: 'Abertura', v: s => s.dataAbertura }, { t: 'Cliente', v: s => R.nomeCliente(s.clienteId) }, { t: 'Sede', v: s => R.localSede(s.sedeId) }, { t: 'Segmento', v: s => R.nomeLista(segDe(s)) }, { t: 'Atividade', v: s => s.atividade }, { t: 'Data prevista', v: s => s.dataPrevista }, { t: 'Local', v: s => s.local }, { t: 'Frete', v: s => R.nomeLista(s.freteId) },
      { t: 'Consulta de preço', v: s => s.consulta ? 'Sim' : 'Não' }, { t: 'CAPEX', v: s => ehCapex(s) ? 'Sim' : 'Não' }, { t: 'Tipo de orçamento', v: s => (s.tipos || []).map(R.nomeLista).join(', ') }, { t: 'Produto', v: s => s.produto }, { t: 'Densidade', v: s => s.densidade }, { t: 'Granulometria', v: s => s.granulometria }, { t: 'Umidade', v: s => s.umidade },
      { t: 'Equipamentos', v: s => (s.equipamentos || []).map(e => e.nome).join(', ') }, { t: 'Escopo incluso', v: s => (s.escopo || []).map(k => (R.ESCOPO_STO.find(x => x[0] === k) || [k, k])[1]).join(', ') },
      { t: 'Responsável', v: s => R.nomeUsuario(s.responsavelId) }, { t: 'Situação', v: s => s.situacao }, { t: 'Fase', v: faseDe }, { t: 'Pendências ISO', v: s => R.stoFaltando(s).join(', ') }, { t: 'Revisão atual', v: s => revAtual(s) ? rev2(revAtual(s).rev) : '' }, { t: 'Proposta', v: s => (propDe(s) || {}).codigo }] },
      { nome: 'Pendências de STO', linhas: pend, colunas: [{ t: 'Código', v: p => p.codigo }, { t: 'Cliente', v: p => R.nomeCliente(p.clienteId) }, { t: 'Descrição', v: p => p.descricao }, { t: 'Categoria', v: p => p.categoria }, { t: 'Estágio', v: p => R.nomeLista(R.etapaDaProposta(p)) }, { t: 'Vendedor', v: p => R.nomeUsuario(p.vendedorId) }, { t: 'Entrada', v: p => p.dataEntrada }] }]);
    const segs = R.opts('segmento');
    return html`<div class="sto-lista">
      <${Filtros} ativos=${ativos} limpar=${limpar} right=${html`<${Btn} icon="download" onClick=${exportar}>Excel</${Btn}><${Btn} v="primary" icon="plus" onClick=${() => CRM.abrir('stoForm', {})}>Nova STO</${Btn}>`}>
        <${FBusca} value=${f.q} onChange=${v => set('q', v)} placeholder="Nº, código, cliente, atividade ou local"/>
        <${Field} label="Cliente" className="wide"><${UI.ClienteSelect} value=${f.cli} onChange=${v => set('cli', v)} inativos=${true}/></${Field}>
        <${FSel} label="Segmento" value=${f.seg} onChange=${v => set('seg', v)} options=${segs}/>
        <${FSel} label="Responsável" value=${f.resp} onChange=${v => set('resp', v)} options=${R.optsUsuarios()}/>
        ${aba === 'sto' && html`
          <${FSel} label="Tipo de orçamento" value=${f.tipo} onChange=${v => set('tipo', v)} options=${optsTipos()}/>
          <${FSel} label="Equipamento" value=${f.equip} onChange=${v => set('equip', v)} options=${DB.all('equipamentos').slice().sort((a, b) => U.cmp(a.nome, b.nome)).map(e => ({ v: e.id, l: e.nome }))}/>
          <${FSel} label="Fase" value=${f.fase} onChange=${v => set('fase', v)} options=${['Em preenchimento', 'Proposta emitida']} todos="Todas"/>
          <${FSel} label="Situação" value=${f.sit} onChange=${v => set('sit', v)} options=${R.SITUACOES_STO} todos="Todas"/>
          <${FSel} label="Completude ISO" value=${f.comp} onChange=${v => set('comp', v)} options=${[{ v: 'ok', l: 'Completas' }, { v: 'pend', l: 'Incompletas' }]} todos="Completas e incompletas"/>
          <${UI.FPeriodo} label="Período (abertura)" ini=${f.ini} fim=${f.fim} onIni=${v => set('ini', v)} onFim=${v => set('fim', v)}/>`}
      </${Filtros}>
      <div class="grid g4 mb">
        <${Kpi} icon="wrench" label="STO no filtro" value=${U.int(reais.length)} foot=${U.int(reais.filter(s => s.consulta).length) + ' consulta(s) de preço'}/>
        <${Kpi} icon="edit" label="Em preenchimento" value=${U.int(reais.filter(s => !s.propostaId && s.situacao !== 'Cancelada').length)} foot="ainda sem proposta emitida"/>
        <${Kpi} icon="file" label="Com proposta emitida" value=${U.int(reais.filter(s => s.propostaId).length)} foot=${U.pct(U.div(reais.filter(s => s.propostaId).length, reais.length)) + ' do total'}/>
        <${Kpi} icon="alert" label="Pendências ISO 9001" value=${U.int(incompletas.length)} foot="obrigatório antes de emitir proposta" accent/>
      </div>
      <div class="sto-abas"><${Tabs} value=${aba} onChange=${setAba} options=${[{ v: 'sto', l: 'Solicitações técnicas', n: rows.length }, { v: 'pend', l: 'Pendências de STO', n: pend.length }]}/></div>
      ${aba === 'sto'
        ? html`<${Card} pad=${false} title="Solicitações Técnicas de Orçamento" sub="Registro técnico que origina a proposta (ISO 9001). Cada STO fica aqui para auditoria — inclusive depois de virar proposta.">
            <${Table} cols=${cols} rows=${rows} sortInicial=${{ k: 'dataAbertura', d: 'desc' }} onRow=${s => CRM.abrir('stoForm', { id: s.id })} vazio=${ativos ? 'Nenhuma STO no filtro atual.' : 'Nenhuma STO. Crie uma nova ou abra a partir da Prospecção.'}/></${Card}>`
        : html`<${Card} pad=${false} title="Pendências de STO" sub="Propostas em aberto que ainda não têm STO (passivo do Excel antigo). Clique para criar a STO já preenchida e vinculada à proposta, sem duplicar.">
            <${Table} cols=${colsPend} rows=${pend} sortInicial=${{ k: 'dataEntrada', d: 'desc' }} onRow=${criarStoPara} vazio=${ativos ? 'Nenhuma pendência no filtro atual.' : 'Nenhuma pendência — toda proposta em aberto tem STO.'}/></${Card}>`}
    </div>`;
  }

  /* ---------- Formulário de STO ---------- */
  const VAZIA = () => ({ numero: '', oportunidadeId: '', propostaId: '', clienteId: '', sedeId: '', responsavelId: R.vendoComo() || '', dataAbertura: U.hoje(), dataPrevista: '', atividade: '', local: '', freteId: '', tipos: [], consulta: false, capex: false, produto: '', densidade: '', granulometria: '', umidade: '', info: '', equipamentos: [], peca: { equipamentos: '', itens: '' }, manutencao: { equipamentos: [], itens: '', itensIds: [] }, aluguel: { itemId: '', obs: '' }, obra: { inicio: '', fim: '', infra: [], obs: '' }, projeto: { tipoId: '', premissa: '' }, treinamentos: '', maoObra: { funcoes: '', periodo: '' }, escopo: [], escopoObs: '', condicoes: { financeira: false, fabril: false, qualidade: false, legal: false, outros: '' }, revisoes: [], situacao: 'Aberta', atualizacoes: [], observacoes: '' });
  /** Garante a estrutura completa (registros antigos podem não ter todos os subobjetos). */
  const normalizar = s => { const b = VAZIA(); const o = { ...b, ...s }; ['peca', 'manutencao', 'aluguel', 'obra', 'projeto', 'maoObra', 'condicoes'].forEach(k => { o[k] = { ...b[k], ...(s[k] || {}) }; }); o.manutencao.equipamentos = o.manutencao.equipamentos || [];
    if ((o.tipos || []).includes(idCapex())) { o.capex = true; o.tipos = o.tipos.filter(t => t !== idCapex()); } return o; };
  const semMeta = s => { const { revisoes, atualizacoes, atualizadoEm, atualizadoPor, ...r } = s || {}; return JSON.stringify(r); };

  function StoForm({ id, inicial, onClose }) {
    DB.useDB();
    const orig = id ? DB.get('stos', id) : null;
    const [f, setF] = useState(() => { if (orig) return normalizar(JSON.parse(JSON.stringify(orig))); const n = { ...VAZIA(), ...(inicial || {}) }; if (!n.responsavelId && n.clienteId) n.responsavelId = (R.cliente(n.clienteId) || {}).vendedorId || ''; if (n.clienteId && !n.sedeId) { const s0 = (R.idx().sedesPorCliente[n.clienteId] || [])[0]; n.sedeId = s0 ? s0.id : ''; } return normalizar(n); });
    const [err, setErr] = useState({}); const [todosEq, setTodosEq] = useState(false); const [nota, setNota] = useState(''); const [revObs, setRevObs] = useState('');
    const [verRevs, setVerRevs] = useState(false);
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const setSub = (o, k, v) => setF(x => ({ ...x, [o]: { ...(x[o] || {}), [k]: v } }));
    const cli = R.cliente(f.clienteId);
    const salvo = id ? DB.get('stos', id) : null;
    // A revisão é registrada automaticamente ao salvar (como no R17): para o aviso, considera a próxima revisão.
    const falta = R.stoFaltando({ ...f, revisoes: (f.revisoes || []).length ? f.revisoes : [{ rev: 0 }] });
    const eqTodos = DB.all('equipamentos').filter(e => e.ativo !== false).sort((a, b) => U.cmp(a.nome, b.nome));
    const eqSeg = cli ? eqTodos.filter(e => (e.segmentoIds || []).includes(cli.segmentoId)) : [];
    const eqDisp = todosEq || !eqSeg.length ? eqTodos : eqSeg;
    const prop = DB.get('propostas', f.propostaId);
    const op = DB.get('oportunidades', f.oportunidadeId);

    /** Grava a STO (com revisão automática) e mantém proposta/oportunidade coerentes. */
    const persistir = (base, msg) => {
      const e = {};
      if (!base.clienteId) e.clienteId = 'Selecione o cliente';
      if (!(base.atividade || '').trim()) e.atividade = 'Obrigatório';
      if (!base.responsavelId) e.responsavelId = 'Obrigatório';
      if (!base.dataAbertura) e.dataAbertura = 'Obrigatório';
      setErr(e); if (Object.keys(e).length) { UI.toast('Preencha os campos obrigatórios.', 'err'); return null; }
      const p = DB.get('propostas', base.propostaId);
      let rec = { ...base };
      if (p && !rec.oportunidadeId) rec.oportunidadeId = p.oportunidadeId;
      if (!rec.numero) rec.numero = p && p.codigo ? p.codigo + '_STO' : novoNumero(rec.clienteId, rec.dataAbertura);
      const c = R.cliente(rec.clienteId);
      if (!rec.oportunidadeId) {
        const etapa = R.idLista('etapa', 'Diagnóstico e visita técnica') || R.etapas()[0].id;
        const nova = DB.save('oportunidades', { titulo: rec.atividade, clienteId: rec.clienteId, sedeId: rec.sedeId, contatoId: '', vendedorId: (c && c.vendedorId) || rec.responsavelId, segmentoId: c ? c.segmentoId : '', origemId: c ? c.origemId : '', etapaId: etapa, probabilidade: null, valorEstimado: null, natureza: rec.consulta ? 'Consulta de preço' : 'Proposta efetiva', qualificacao: { escopo: false, demanda: false, decisor: false, pedido: false }, perdida: false, historicoEtapas: [{ etapaId: etapa, data: U.hoje(), usuario: DB.usuarioAtual() }] }, { resumo: 'Oportunidade criada pela STO ' + rec.numero, silencioso: true });
        rec.oportunidadeId = nova.id;
      }
      const agora = U.agora(), usu = DB.usuarioAtual();
      const atual = rec.id ? DB.get('stos', rec.id) : null;
      const mudou = !atual || !(rec.revisoes || []).length || semMeta(atual) !== semMeta(rec) || revObs.trim();
      if (mudou) {
        const rs = rec.revisoes || [];
        rec.revisoes = rs.concat({ rev: rs.length ? Math.max(...rs.map(r => Number(r.rev) || 0)) + 1 : 0, data: U.hoje(), usuario: usu, obs: revObs.trim() });
      }
      if (nota.trim()) rec.atualizacoes = (rec.atualizacoes || []).concat({ data: agora, usuario: usu, texto: nota.trim() });
      if (atual && atual.situacao !== rec.situacao) rec.atualizacoes = (rec.atualizacoes || []).concat({ data: agora, usuario: usu, texto: 'Situação: ' + atual.situacao + ' → ' + rec.situacao });
      if (msg) rec.atualizacoes = (rec.atualizacoes || []).concat({ data: agora, usuario: usu, texto: msg });
      if (!atual) rec.atualizacoes = (rec.atualizacoes || []).concat({ data: agora, usuario: usu, texto: 'STO aberta' });
      let s = DB.save('stos', rec, { resumo: (atual ? 'STO alterada ' : 'STO aberta ') + rec.numero });
      // STO nova → cria automaticamente a linha no Controle de Propostas (ou CAPEX)
      if (!atual && !p && !s.propostaId) {
        let codigo = (s.numero || '').replace(/_STO\d*$/i, '');
        if (!codigo || R.codigoDuplicado(codigo)) codigo = R.novoCodigoProposta(s.clienteId, s.dataAbertura);
        const capex = ehCapex(s);
        const linhas = (s.tipos || []).slice(); if (capex && !linhas.length && idCapex()) linhas.push(idCapex());
        const nova = DB.save('propostas', { categoria: capex ? 'CAPEX' : 'Comercial', codigo, oportunidadeId: s.oportunidadeId, stoId: s.id, clienteId: s.clienteId, sedeId: s.sedeId, contatoId: '', vendedorId: (c && c.vendedorId) || s.responsavelId, responsavelElaboracaoId: '', responsavelAcompId: '', descricao: s.atividade, linhas, valores: {}, moeda: 'BRL', condicoesComerciais: '', validadeProposta: '', status: 'Recebida', statusElaboracao: 'Não iniciado', statusCapex: capex ? 'Não iniciado' : '', dataEntrada: s.dataAbertura || U.hoje(), dataLimite: s.dataPrevista || '', dataEnvio: '', dataPedido: '', valorFechado: null, motivoPerdaId: '', margemMeta: null, margemProposta: null, margemFechada: null, justificativaMargem: '', revisao: '', linkProposta: '', linkPasta: '', ocCliente: '', faixaEstimadaId: '', contratoId: '', observacoes: '', arquivada: false, historico: [{ data: agora, usuario: usu, acao: 'Criada pela STO', detalhe: s.numero }] }, { resumo: 'Proposta ' + codigo + ' criada pela STO ' + s.numero, silencioso: true });
        s = DB.save('stos', { ...s, propostaId: nova.id, atualizacoes: (s.atualizacoes || []).concat({ data: agora, usuario: usu, texto: 'Linha criada no Controle de Propostas' + (capex ? ' CAPEX' : '') + ': ' + codigo }) }, { semAuditoria: true });
        UI.toast('Linha ' + codigo + ' criada no Controle de Propostas' + (capex ? ' CAPEX' : '') + '.', 'ok');
      } else if (s.propostaId) {
        // mantém a proposta coerente com a STO (CAPEX × Comercial)
        const pp = DB.get('propostas', s.propostaId); const capex = ehCapex(s);
        if (pp && (pp.categoria === 'CAPEX') !== capex && R.resultado(pp) === 'aberta') DB.save('propostas', { ...pp, categoria: capex ? 'CAPEX' : 'Comercial', statusCapex: capex ? (pp.statusCapex || 'Não iniciado') : pp.statusCapex }, { resumo: 'Proposta ' + pp.codigo + (capex ? ' movida para o Controle CAPEX' : ' movida para o Controle de Propostas'), silencioso: true });
      }
      const opS = DB.get('oportunidades', s.oportunidadeId); const natS = s.consulta ? 'Consulta de preço' : 'Proposta efetiva';
      if (opS && opS.natureza !== natS) DB.save('oportunidades', { ...opS, natureza: natS }, { silencioso: true });
      // vínculo bidirecional com a proposta
      if (atual && atual.propostaId && atual.propostaId !== s.propostaId) { const ant = DB.get('propostas', atual.propostaId); if (ant && ant.stoId === s.id) DB.save('propostas', { ...ant, stoId: '' }, { resumo: 'STO ' + s.numero + ' desvinculada', silencioso: true }); }
      if (p && p.stoId !== s.id) DB.save('propostas', { ...p, stoId: s.id }, { resumo: 'STO ' + s.numero + ' vinculada à proposta ' + p.codigo, silencioso: true });
      // oportunidade criada só para a STO avulsa fica órfã ao vincular a outra proposta: remove (como o R17 removia o STO avulso)
      if (atual && atual.oportunidadeId && atual.oportunidadeId !== s.oportunidadeId) {
        const o = DB.get('oportunidades', atual.oportunidadeId); const ix = R.idx();
        if (o && !(ix.propostasPorOp[o.id] || []).length && !(ix.stosPorOp[o.id] || []).some(x => x.id !== s.id) && !DB.all('atividades').some(a => a.oportunidadeId === o.id) && !DB.all('prospeccoes').some(x => x.oportunidadeId === o.id)) DB.remove('oportunidades', o.id, { resumo: 'Oportunidade avulsa da STO ' + s.numero + ' incorporada à proposta', silencioso: true });
      }
      setNota(''); setRevObs('');
      return s;
    };
    const salvar = (fechar = true) => {
      const s = persistir(f); if (!s) return null;
      const rv = revAtual(s);
      UI.toast((f.id ? 'STO ' + s.numero + ' salva' : 'STO criada: ' + s.numero) + (rv ? ' — ' + rev2(rv.rev) + '.' : '.'), 'ok');
      if (fechar) onClose(); else setF(normalizar(JSON.parse(JSON.stringify(s))));
      return s;
    };
    /** Aprovar p/ elaboração: exige STO completa (ISO 9001); libera a linha do controle para o orçamentista. */
    const aprovar = () => {
      const s = persistir(f); if (!s) return;
      const m = R.stoFaltando(s);
      if (m.length) { setF(normalizar(JSON.parse(JSON.stringify(s)))); return UI.toast('STO salva, mas incompleta (ISO 9001) — falta: ' + m.join(', '), 'err'); }
      const s2 = DB.save('stos', { ...s, situacao: 'Em elaboração', atualizacoes: (s.atualizacoes || []).concat({ data: U.agora(), usuario: DB.usuarioAtual(), texto: 'Aprovada para elaboração' }) }, { resumo: 'STO ' + s.numero + ' aprovada para elaboração' });
      const o = DB.get('oportunidades', s2.oportunidadeId); const e3 = R.etapas().find(e => e.ordem === 3);
      if (o && e3 && R.ordemEtapa(o.etapaId) < 3) DB.save('oportunidades', { ...o, etapaId: e3.id, historicoEtapas: (o.historicoEtapas || []).concat({ etapaId: e3.id, data: U.hoje(), usuario: DB.usuarioAtual() }) }, { resumo: 'Etapa: ' + e3.nome + ' (STO aprovada)', silencioso: true });
      const pp = DB.get('propostas', s2.propostaId);
      if (pp) DB.save('propostas', { ...pp, historico: (pp.historico || []).concat({ data: U.agora(), usuario: DB.usuarioAtual(), acao: 'STO aprovada para elaboração', detalhe: s2.numero }) }, { resumo: 'Proposta ' + pp.codigo + ' liberada para elaboração' });
      UI.toast((s2.consulta ? 'Consulta de preço' : 'Proposta') + ' ' + (pp ? pp.codigo : '') + ' liberada para elaboração no Controle de Propostas' + (ehCapex(s2) ? ' CAPEX' : '') + '.', 'ok');
      onClose(); CRM.irPara(ehCapex(s2) ? 'capex/controle' : 'propostas/controle');
      if (pp) setTimeout(() => CRM.abrir('propostaForm', { id: pp.id }), 150);
    };
    const excluir = async () => {
      if (prop) return UI.toast('STO vinculada à proposta ' + prop.codigo + '. Para descartar, altere a situação para "Cancelada".', 'err');
      if (!await UI.confirmar('Excluir esta STO?', { perigo: true, ok: 'Excluir' })) return;
      DB.remove('stos', f.id, { resumo: 'STO excluída: ' + f.numero }); UI.toast('STO excluída.', 'ok'); onClose();
    };
    const addEq = eid => { const e = DB.get('equipamentos', eid); if (!e) return; setF(x => ({ ...x, equipamentos: (x.equipamentos || []).concat({ equipamentoId: e.id, nome: e.nome, premissas: {}, obs: '' }) })); };
    const setEq = (i, k, v) => setF(x => ({ ...x, equipamentos: x.equipamentos.map((e, j) => j === i ? { ...e, premissas: { ...e.premissas, [k]: v } } : e) }));
    const setEqObs = (i, v) => setF(x => ({ ...x, equipamentos: x.equipamentos.map((e, j) => j === i ? { ...e, obs: v } : e) }));
    const manEq = f.manutencao.equipamentos || [];
    const setManEq = l => setSub('manutencao', 'equipamentos', l);
    const addManEq = eid => { const e = DB.get('equipamentos', eid); if (e) setManEq(manEq.concat({ equipamentoId: e.id, nome: e.nome, itensIds: [] })); };
    const rv = revAtual(f);
    const segNome = cli ? R.nomeLista(cli.segmentoId) : '';
    const eqOpts = eqDisp.map(e => ({ v: e.id, l: e.nome }));
    const sec = (titulo, icon, corpo, extra) => html`<div class="form-section sto-sec"><h4><${Icon} n=${icon} s=${14}/>${titulo}${extra}</h4>${corpo}</div>`;

    return html`<${Modal} size="lg" icon="wrench" title=${f.id ? 'STO ' + (f.numero || '') : 'Nova STO'} sub=${(cli ? cli.nomeFantasia + ' · ' : '') + 'Solicitação Técnica de Orçamento'} onClose=${onClose}
      footer=${html`${f.id && html`<${Btn} v="danger" icon="trash" onClick=${excluir}>Excluir</${Btn}>`}<div class="spacer"></div>
        ${prop && html`<${Btn} icon="file" onClick=${() => CRM.abrir('propostaDetalhe', { id: prop.id })}>Ver linha ${prop.codigo}</${Btn}>`}
        ${(!f.id || (prop && f.situacao === 'Aberta')) && html`<${Btn} v="accent" icon="right" onClick=${aprovar} title="Salva a STO e libera a linha no Controle de Propostas para o orçamentista. Exige STO completa (ISO 9001).">${f.consulta ? 'Aprovar consulta de preço' : 'Aprovar p/ elaboração'}</${Btn}>`}
        <${Btn} onClick=${onClose}>Cancelar</${Btn}><${Btn} v="primary" icon="check" onClick=${() => salvar(true)}>Salvar STO</${Btn}>`}>
      <div class="sto-form">
        <div class="sto-resumo">
          <div><span>Nº da STO</span><b class="num">${f.numero || (prop && prop.codigo ? prop.codigo + '_STO' : 'automático')}</b></div>
          <div><span>Revisão atual</span><b class="num">${rv ? rev2(rv.rev) : 'Rev. 00 ao salvar'}</b>${rv && html`<small>${[rv.data && U.data(rv.data), rv.usuario].filter(Boolean).join(' · ')}</small>`}</div>
          <div><span>Fase</span><b>${faseDe(f)}</b><small>${f.situacao}</small></div>
          <div><span>Proposta</span>${prop ? html`<b class="num"><a href="#" onClick=${e => { e.preventDefault(); CRM.abrir('propostaDetalhe', { id: prop.id }); }}>${prop.codigo}</a></b><small>${prop.status}</small>` : html`<b class="muted">${f.id ? '—' : 'criada ao salvar'}</b><small>${f.id ? 'STO histórica sem proposta' : 'linha automática no controle'}</small>`}</div>
        </div>

        ${falta.length > 0
          ? html`<div class="notice warn mb sto-iso"><${Icon} n="alert" s=${16}/><div><b>STO incompleta — obrigatório (ISO 9001) para emitir proposta.</b><div class="chips mt-xs">${falta.map(x => html`<span key=${x} class="badge b-amber">${x}</span>`)}</div></div></div>`
          : html`<div class="notice mb sto-iso ok"><${Icon} n="check" s=${16} c="var(--green)"/><div><b>STO completa</b> — apta para emissão de proposta.</div></div>`}

        ${sec('Identificação', 'building', html`<div class="form-grid">
          <${Field} c="8" label="Cliente" req err=${err.clienteId}><${UI.ClienteSelect} value=${f.clienteId} onChange=${v => { const s = (R.idx().sedesPorCliente[v] || [])[0]; const c = R.cliente(v); setF(x => ({ ...x, clienteId: v, sedeId: s ? s.id : '', responsavelId: x.responsavelId || (c && c.vendedorId) || '' })); }} err=${err.clienteId} disabled=${!!prop}/></${Field}>
          <${Field} c="4" label="Nº da STO" hint="Gerado automaticamente (código da proposta + _STO)"><${Inp} value=${f.numero} onChange=${v => set('numero', v)} placeholder="automático"/></${Field}>
          <${Field} c="4" label="Sede"><${Sel} value=${f.sedeId} onChange=${v => set('sedeId', v)} options=${R.optsSedes(f.clienteId)} placeholder=${f.clienteId ? '—' : 'Selecione o cliente'}/></${Field}>
          <${Field} c="4" label="Responsável" req err=${err.responsavelId}><${Sel} value=${f.responsavelId} onChange=${v => set('responsavelId', v)} options=${R.optsUsuarios(f.responsavelId)} err=${err.responsavelId}/></${Field}>
          <${Field} c="2" label="Abertura" req err=${err.dataAbertura}><${Inp} type="date" value=${f.dataAbertura} onChange=${v => set('dataAbertura', v)}/></${Field}>
          <${Field} c="2" label="Situação"><${Sel} value=${f.situacao} onChange=${v => set('situacao', v)} options=${R.SITUACOES_STO} vazio=${false}/></${Field}>
        </div>`)}

        ${sec('Atividade', 'clock', html`<div class="form-grid">
          <${Field} c="8" label="Atividade / descrição da solicitação" req err=${err.atividade}><${Inp} value=${f.atividade} onChange=${v => set('atividade', v)} err=${err.atividade} placeholder="ex.: Fabricação de moega dosadora"/></${Field}>
          <${Field} c="4" label="Data prevista"><${Inp} type="date" value=${f.dataPrevista} onChange=${v => set('dataPrevista', v)}/></${Field}>
          <${Field} c="8" label="Local da atividade"><${Inp} value=${f.local} onChange=${v => set('local', v)} placeholder="ex.: planta do cliente, fábrica I9"/></${Field}>
          <${Field} c="4" label="Tipo de frete"><${Sel} value=${f.freteId} onChange=${v => set('freteId', v)} options=${R.opts('tipoFrete', f.freteId)}/></${Field}>
          <div class="field c12 sto-consulta"><${Check} checked=${f.consulta} onChange=${v => set('consulta', v)} label=${html`<span>Esta STO é uma <b>consulta de preço</b> — gera consulta (fora do funil), não proposta efetiva.</span>`} disabled=${!!prop && R.resultado(prop) !== 'aberta'}/></div>
          <div class="field c12 sto-consulta sto-capex-flag"><${Check} checked=${!!f.capex} onChange=${v => set('capex', v)} label=${html`<span>Esta proposta é <b>CAPEX</b> — a linha vai direto para o <b>Controle de propostas CAPEX</b> (fora dos índices comerciais).</span>`} disabled=${!!prop && R.resultado(prop) !== 'aberta'}/></div>
        </div>`)}

        ${sec('Tipo de orçamento (vertical)', 'tag', html`<${Chips} value=${f.tipos} onChange=${v => set('tipos', v)} options=${optsTipos()}/>
          ${f.capex && html`<div class="notice mt sto-capex"><${Icon} n="archive" s=${15} c="var(--violet)"/><div><b>CAPEX marcado.</b> A linha fica no Controle de propostas CAPEX e não compõe os índices comerciais. Marque acima os tipos de orçamento normalmente.</div></div>`}
          ${!(f.tipos || []).length && html`<div class="small sto-aviso mt">Marque ao menos um tipo — as seções específicas (equipamentos, obra, projeto…) aparecem conforme a seleção.</div>`}`)}

        ${sec('Contexto do produto', 'box', html`<div class="form-grid">
          <${Field} c="3" label="Produto"><${Inp} value=${f.produto} onChange=${v => set('produto', v)}/></${Field}><${Field} c="3" label="Densidade"><${Inp} value=${f.densidade} onChange=${v => set('densidade', v)}/></${Field}>
          <${Field} c="3" label="Granulometria"><${Inp} value=${f.granulometria} onChange=${v => set('granulometria', v)}/></${Field}><${Field} c="3" label="Umidade"><${Inp} value=${f.umidade} onChange=${v => set('umidade', v)}/></${Field}></div>`)}

        ${(tem(f, 'Fabricação') || (f.equipamentos || []).length > 0) && sec(tem(f, 'Fabricação') ? 'Fabricação — equipamentos' : 'Equipamentos', 'wrench', html`
          ${(f.equipamentos || []).map((e, i) => { const cat = DB.get('equipamentos', e.equipamentoId); const prem = (cat && cat.premissas) || []; return html`<div key=${i} class="sto-eq">
            <div class="sto-eq-h"><b>${e.nome}</b>${!cat && html`<${Badge} c="amber">fora do catálogo</${Badge}>`}<span class="small muted">${prem.length ? prem.length + ' premissa(s) do catálogo' : ''}</span><div class="spacer"></div><${Btn} sm v="ghost" icon="trash" title="Remover equipamento" onClick=${() => setF(x => ({ ...x, equipamentos: x.equipamentos.filter((_, j) => j !== i) }))}/></div>
            <div class="form-grid">${prem.map(p => html`<${Field} key=${p.k} c="4" label=${p.l}>${p.t === 's' ? html`<${Sel} value=${(e.premissas || {})[p.k]} onChange=${v => setEq(i, p.k, v)} options=${p.o || []}/>` : html`<${Inp} type=${p.t === 'n' ? 'number' : 'text'} value=${(e.premissas || {})[p.k]} onChange=${v => setEq(i, p.k, v)}/>`}</${Field}>`)}
              ${!prem.length && html`<${Field} c="12" label="Premissas (texto livre)"><${Inp} value=${(e.premissas || {}).obs || (e.premissas || {}).texto} onChange=${v => setEq(i, (e.premissas || {}).texto !== undefined ? 'texto' : 'obs', v)}/></${Field}>`}
              ${Object.keys(e.premissas || {}).filter(k => !['texto', 'obs'].includes(k) && !prem.some(p => p.k === k)).map(k => html`<${Field} key=${k} c="4" label=${k + ' (anterior)'}><${Inp} value=${e.premissas[k]} onChange=${v => setEq(i, k, v)}/></${Field}>`)}
              <${Field} c="12" label="Observações do equipamento"><${Inp} value=${e.obs} onChange=${v => setEqObs(i, v)}/></${Field}></div></div>`; })}
          ${!(f.equipamentos || []).length && html`<div class="sto-vazio">Nenhum equipamento. ${tem(f, 'Fabricação') ? html`<b>Obrigatório para Fabricação (ISO 9001).</b>` : ''}</div>`}
          <div class="row sto-add"><${Sel} value="" onChange=${addEq} options=${eqOpts} placeholder="+ Adicionar equipamento do catálogo…" style=${{ maxWidth: 360 }}/>
            <span class="small muted">${todosEq || !eqSeg.length ? 'todos os equipamentos' : 'filtrado pelo segmento ' + segNome}</span></div>`,
          html`<span class="spacer"></span><${Check} checked=${todosEq} onChange=${setTodosEq} label="ver todos os segmentos"/>`)}

        ${tem(f, 'Obra') && sec('Obra', 'building', html`<div class="form-grid">
          <${Field} c="3" label="Início previsto"><${Inp} type="date" value=${f.obra.inicio} onChange=${v => setSub('obra', 'inicio', v)}/></${Field}><${Field} c="3" label="Fim previsto"><${Inp} type="date" value=${f.obra.fim} onChange=${v => setSub('obra', 'fim', v)}/></${Field}>
          <div class="field c6 sto-periodo">${f.obra.inicio && f.obra.fim ? html`<span class="small muted">Período: <b>${U.int(U.dias(f.obra.inicio, f.obra.fim))} dia(s)</b></span>` : ''}</div>
          <${Field} c="12" label="Infraestrutura necessária"><${Chips} value=${f.obra.infra || []} onChange=${v => setSub('obra', 'infra', v)} options=${R.INFRA_OBRA.map(([v, l]) => ({ v, l }))}/></${Field}>
          <${Field} c="12" label="Observações da obra"><${Txt} value=${f.obra.obs} onChange=${v => setSub('obra', 'obs', v)} rows=${2}/></${Field}></div>`)}

        ${tem(f, 'Projeto') && sec('Projeto', 'file', html`<div class="form-grid">
          <${Field} c="4" label="Tipo de projeto" req><${Sel} value=${f.projeto.tipoId} onChange=${v => setSub('projeto', 'tipoId', v)} options=${R.opts('tipoProjeto', f.projeto.tipoId)}/></${Field}>
          <${Field} c="8" label="Premissa para proposta técnica e comercial"><${Inp} value=${f.projeto.premissa} onChange=${v => setSub('projeto', 'premissa', v)}/></${Field}></div>`)}

        ${tem(f, 'Peça de Reposição') && sec('Peça de reposição', 'box', html`<div class="form-grid">
          <${Field} c="4" label="Equipamento"><${Inp} value=${f.peca.equipamentos} onChange=${v => setSub('peca', 'equipamentos', v)} list="sto-eq-nomes" placeholder="Selecione ou digite"/></${Field}>
          <${Field} c="8" label="Itens a substituir"><${Inp} value=${f.peca.itens} onChange=${v => setSub('peca', 'itens', v)} placeholder="ex.: canecas, correia, mancais…"/></${Field}></div>
          <datalist id="sto-eq-nomes">${eqDisp.map(e => html`<option key=${e.id} value=${e.nome}/>`)}</datalist>`)}

        ${tem(f, 'Manutenção') && sec('Manutenção', 'life', html`
          ${manEq.map((e, i) => html`<div key=${i} class="sto-eq">
            <div class="sto-eq-h"><b>${e.nome}</b><div class="spacer"></div><${Btn} sm v="ghost" icon="trash" title="Remover" onClick=${() => setManEq(manEq.filter((_, j) => j !== i))}/></div>
            <${Chips} value=${e.itensIds || []} onChange=${v => setManEq(manEq.map((x, j) => j === i ? { ...x, itensIds: v } : x))} options=${R.opts('itemManutencao')}/></div>`)}
          ${!manEq.length && html`<div class="sto-vazio">Adicione os equipamentos e marque os itens de manutenção de cada um.</div>`}
          <div class="row sto-add"><${Sel} value="" onChange=${addManEq} options=${eqOpts} placeholder="+ Equipamento…" style=${{ maxWidth: 360 }}/></div>
          ${(f.manutencao.itensIds || []).length > 0 && html`<div class="mt"><${Field} label="Itens gerais (registro anterior)"><${Chips} value=${f.manutencao.itensIds} onChange=${v => setSub('manutencao', 'itensIds', v)} options=${R.opts('itemManutencao')}/></${Field}></div>`}
          <div class="mt"><${Field} label="Detalhes da manutenção"><${Inp} value=${f.manutencao.itens} onChange=${v => setSub('manutencao', 'itens', v)}/></${Field}></div>`)}

        ${tem(f, 'Aluguel') && sec('Aluguel', 'calendar', html`<div class="form-grid">
          <${Field} c="4" label="Item a alugar"><${Sel} value=${f.aluguel.itemId} onChange=${v => setSub('aluguel', 'itemId', v)} options=${R.opts('itemAluguel', f.aluguel.itemId)}/></${Field}><${Field} c="8" label="Especificação / período"><${Inp} value=${f.aluguel.obs} onChange=${v => setSub('aluguel', 'obs', v)}/></${Field}></div>`)}

        ${tem(f, 'Treinamentos') && sec('Treinamentos', 'users', html`<${Field} label="Treinamentos a ministrar"><${Txt} value=${f.treinamentos} onChange=${v => set('treinamentos', v)} rows=${2}/></${Field}>`)}

        ${tem(f, 'Mão de Obra') && sec('Mão de obra', 'user', html`<div class="form-grid">
          <${Field} c="8" label="Funções a mobilizar"><${Inp} value=${f.maoObra.funcoes} onChange=${v => setSub('maoObra', 'funcoes', v)} placeholder="ex.: soldador, montador, encarregado…"/></${Field}><${Field} c="4" label="Período esperado"><${Inp} value=${f.maoObra.periodo} onChange=${v => setSub('maoObra', 'periodo', v)} placeholder="ex.: 45 dias"/></${Field}></div>`)}

        ${sec('Escopo incluso', 'list', html`<${Chips} value=${f.escopo} onChange=${v => set('escopo', v)} options=${R.ESCOPO_STO.map(([v, l]) => ({ v, l }))}/>
          <div class="mt"><${Field} label="Informações adicionais do escopo"><${Txt} value=${f.info} onChange=${v => set('info', v)} rows=${2}/></${Field}></div>
          ${f.escopoObs && html`<div class="mt"><${Field} label="Observações do escopo"><${Inp} value=${f.escopoObs} onChange=${v => set('escopoObs', v)}/></${Field}></div>`}`)}

        ${sec('Condições de atender o cliente', 'shield', html`<div class="sto-cond">
          <${Check} checked=${f.condicoes.financeira} onChange=${v => setSub('condicoes', 'financeira', v)} label="Capacidade financeira"/><${Check} checked=${f.condicoes.fabril} onChange=${v => setSub('condicoes', 'fabril', v)} label="Fabril e produção"/>
          <${Check} checked=${f.condicoes.qualidade} onChange=${v => setSub('condicoes', 'qualidade', v)} label="Qualidade"/><${Check} checked=${f.condicoes.legal} onChange=${v => setSub('condicoes', 'legal', v)} label="Requisitos legais"/></div>
          <div class="mt"><${Field} label="Outros (qual?)"><${Inp} value=${f.condicoes.outros} onChange=${v => setSub('condicoes', 'outros', v)}/></${Field}></div>`)}

        ${sec('Linha no Controle de Propostas', 'link', prop
          ? html`<div class="sto-vinc ok"><${Icon} n="check" s=${15} c="var(--green)"/><div class="sto-vinc-txt">Esta STO originou a linha <b class="num">${prop.codigo}</b> no <b>Controle de propostas${prop.categoria === 'CAPEX' ? ' CAPEX' : ''}</b> (${CRM.statusExib ? CRM.statusExib(prop) : prop.status}${prop.statusElaboracao ? ' · elaboração: ' + prop.statusElaboracao : ''}).</div>
              <${Btn} sm icon="file" onClick=${() => CRM.abrir('propostaDetalhe', { id: prop.id })}>Ver linha</${Btn}></div>`
          : f.id ? html`<div class="small muted">STO do histórico sem proposta correspondente (sem código no controle antigo). Fica registrada apenas como histórico.</div>`
          : html`<div class="small muted">Ao salvar, a linha desta STO é criada automaticamente no <b>Controle de propostas${f.capex ? ' CAPEX' : ''}</b> com o mesmo código (ex.: <span class="num">${f.numero || 'AB_010126_STO'}</span> → <span class="num">${(f.numero || 'AB_010126_STO').replace(/_STO\d*$/i, '')}</span>), status "Recebida" e elaboração "Não iniciado". O orçamentista completa a proposta a partir dela.</div>`)}

        <div class="grid g2 sto-g2">
          ${sec('Revisões', 'history', html`
            <div class="sto-rev-atual">${rv ? html`Revisão atual: <b class="num">${rev2(rv.rev)}</b> ${rv.data ? ' · ' + U.data(rv.data) : ''}${rv.usuario ? ' · ' + rv.usuario : ''}` : html`<span class="muted">Nenhuma revisão ainda — a <b>Rev. 00</b> é registrada ao salvar.</span>`}</div>
            <div class="small muted mt-xs">A cada salvamento com alteração, uma nova revisão é registrada automaticamente (${(f.revisoes || []).length} até agora).</div>
            <div class="mt"><${Inp} value=${revObs} onChange=${setRevObs} placeholder="Motivo da próxima revisão (opcional)"/></div>
            ${(f.revisoes || []).length > 0 && html`<div class="mt"><a href="#" class="small" onClick=${e => { e.preventDefault(); setVerRevs(!verRevs); }}>${verRevs ? 'Ocultar histórico de revisões' : 'Ver histórico de revisões'}</a>
              ${verRevs && html`<div class="sto-revs">${f.revisoes.slice().reverse().map((r, i) => html`<div key=${i} class="list-item"><${Badge} c="navy">${rev2(r.rev)}</${Badge}><span class="small">${r.data ? U.data(r.data) : 's/ data'} · ${r.usuario || 'registro migrado'}</span>${r.obs && html`<span class="small muted ellipsis" title=${r.obs}>${r.obs}</span>`}</div>`)}</div>`}</div>`}`)}
          ${sec('Atualizações e histórico', 'clock', html`
            <${Inp} value=${nota} onChange=${setNota} placeholder="Registrar atualização (salva com a STO)"/>
            <div class="sto-hist">${(f.atualizacoes || []).length ? f.atualizacoes.slice().reverse().map((a, i) => html`<div key=${i} class="ti"><span class="muted small">${U.dataHora(a.data)} · ${a.usuario}</span><div>${a.texto}</div></div>`) : html`<div class="small muted">Sem atualizações registradas.</div>`}</div>`)}
        </div>

        ${sec('Observações', 'edit', html`<${Txt} value=${f.observacoes} onChange=${v => set('observacoes', v)} rows=${2}/>`)}
      </div>
    </${Modal}>`;
  }
  CRM.MODAIS.stoForm = StoForm;

  CRM.ROTAS['sto'] = StoLista;
})();
