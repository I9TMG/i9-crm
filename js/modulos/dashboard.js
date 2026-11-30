/* =========================================================
   DASHBOARD — visão comercial completa (estrutura de dados do R17)
   Abas: Visão geral · Vendas e projeção · Indicadores comerciais ·
         Análise de propostas · Equipe e agenda · Comparativos
   Os cálculos reproduzem as fórmulas do CRM R17. Todo indicador
   clicável abre a lista (drill-down) e cada linha abre a oportunidade.
   ========================================================= */
(function () {
  const { html } = CRM.U; const U = CRM.U, DB = CRM.DB, R = CRM.R, UI = CRM.UI, G = CRM.G;
  const { useState, useMemo } = React;
  const { Btn, Badge, Card, Status, Icon, Tabs, Modal } = UI;
  const RC = Recharts;
  const PERDA = ['Reprovada', 'Declinada', 'Cancelada'];
  const COR = { navy: G.NAVY, laranja: G.ORANGE, verde: G.VERDE, vermelho: G.VERMELHO, azul: G.AZUL, cinza: '#8A9AA6', ambar: '#B0722A' };
  const SIT_COR = { Ganha: 'green', Perdida: 'red', Aberta: 'blue' };
  /** Conjunto de ids de uma lista de registros (o drill-down reconstrói os registros, então compara por id). */
  const cacheEm = new WeakMap();
  const em = lista => { let st = cacheEm.get(lista); if (!st) { st = new Set(lista.map(r => r.id)); cacheEm.set(lista, st); } return st; };

  /* ---------- Registros comerciais no formato do R17 ----------
     Uma linha por oportunidade (proposta efetiva ou consulta de preço), com os dados
     da proposta principal (a mais recente não arquivada). Linhas de EXEMPLO são excluídas. */
  function montarRegistros() {
    const ix = R.idx();
    const contratos = DB.all('contratos');
    const origens = new Set(contratos.map(c => c.propostaOrigemId).filter(Boolean));
    const fups = U.groupBy(DB.all('atividades').filter(a => a.status === 'A fazer' && a.categoria === 'Follow-up' && a.data), a => a.oportunidadeId || '');
    const feitas = U.groupBy(DB.all('atividades').filter(a => a.status === 'Feito'), a => a.oportunidadeId || '');
    return R.ops().map(op => {
      const ps = (ix.propostasPorOp[op.id] || []).filter(p => !p.arquivada && !p.exemplo)
        .sort((a, b) => U.cmp(b.dataEntrada || b.criadoEm, a.dataEntrada || a.criadoEm));
      const p = ps[0] || null;
      const etapa = DB.get('listas', op.etapaId);
      const estagio = etapa ? Number(etapa.ordem) : 1;
      let sit = R.situacaoOp(op);
      if (sit === 'Aberta' && estagio >= 7 && !(p && PERDA.includes(p.status))) sit = 'Ganha';
      const sede = R.sede(op.sedeId || (p && p.sedeId)); const cli = R.cliente(op.clienteId);
      const proxFup = (fups[op.id] || []).map(a => a.data).sort()[0] || '';
      const ultAtv = (feitas[op.id] || []).map(a => a.dataConclusao || a.data).sort().slice(-1)[0] || '';
      const valorProposto = p ? R.valorTotal(p) : 0;
      const guardaChuva = !!(p && origens.has(p.id));
      const sto = !p && (ix.stosPorOp[op.id] || []).length > 0; // STO ainda sem proposta: o R17 não conta no funil
      const r = {
        id: op.id, op, p, propostas: ps, sto,
        codigo: p ? p.codigo : '', titulo: (p && p.descricao) || op.titulo, clienteId: op.clienteId, cliente: R.nomeCliente(op.clienteId) || '—',
        vendedorId: op.vendedorId, vendedor: R.nomeUsuario(op.vendedorId) || '—', segmentoId: op.segmentoId || (cli && cli.segmentoId) || '',
        uf: (sede && sede.uf) || (cli && cli.uf) || '—', estagio, etapa: etapa ? etapa.nome : '—', status: p ? (p.status || '') : '', sit,
        natureza: op.natureza || 'Proposta efetiva', capex: !!(p && p.categoria === 'CAPEX'), consulta: op.natureza === 'Consulta de preço',
        tipos: p ? (p.linhas || []).map(R.nomeLista).filter(Boolean) : [], prob: R.probOp(op),
        valorProposto, valorEstimado: U.num(op.valorEstimado), valorFechado: p ? U.num(p.valorFechado) : 0, valorConsolidado: p ? U.num(p.valorConsolidado) : 0, guardaChuva,
        contratoId: p ? p.contratoId : '', dataRecebimento: p ? p.dataEntrada : '', dataCriacao: (op.criadoEm || '').slice(0, 10) || (p && p.dataEntrada) || '',
        dataFechamento: p ? (p.dataPedido || p.dataDecisao || '') : '', prazoCliente: p ? p.dataLimite : '', previsaoFechamento: op.previsaoFechamento || '',
        dataEfetivacao: op.dataEfetivacao || '', dataProximaAcao: proxFup, ultimaInteracao: [op.ultimaInteracao, ultAtv, (op.criadoEm || '').slice(0, 10)].filter(Boolean).sort().slice(-1)[0] || '',
        historico: (op.historicoEtapas || []).map(h => ({ estagio: Number((DB.get('listas', h.etapaId) || {}).ordem) || 0, data: (h.data || '').slice(0, 10), usuario: h.usuario || '' })),
        margemMeta: p ? p.margemMeta : null, margemProposta: p ? p.margemProposta : null, motivoPerda: p ? R.nomeLista(p.motivoPerdaId) : '',
      };
      r.tipo = r.tipos.join(', ');
      r.segmento = R.nomeLista(r.segmentoId) || 'Outros Industriais';
      r.valorFunil = r.valorProposto || r.valorEstimado;
      r.valConsolidado = guardaChuva ? r.valorConsolidado : (r.valorConsolidado || r.valorFechado);
      r.valProjetado = r.valorFechado || r.valorConsolidado || r.valorProposto;
      r.ano = String(U.ano(r.sit === 'Ganha' && r.dataFechamento ? r.dataFechamento : (r.dataCriacao || r.dataRecebimento)) || '');
      r.cicloIni = r.dataEfetivacao || r.dataRecebimento;
      return r;
    });
  }
  CRM.registrosComerciais = montarRegistros;

  /* ---------- Calibração da projeção pelo histórico ----------
     P(ganhar | chegou ao estágio s) estimada no recorte mais específico com amostra suficiente:
     1) estágio + segmento + unidade de negócio (tipo principal) → 2) estágio + segmento →
     3) estágio + unidade de negócio → 4) estágio → 5) conversão global. Amostra mínima: 5 decididas. */
  const MIN_AMOSTRA = 5;
  const unidadeDe = r => (r.tipos && r.tipos[0]) || 'Não informado';
  CRM.calibracaoHistorica = histRegs => {
    const dec = histRegs.filter(r => r.sit === 'Ganha' || r.sit === 'Perdida');
    const winHist = dec.length ? dec.filter(r => r.sit === 'Ganha').length / dec.length : 0;
    const atingiu = (r, st) => r.estagio >= st || r.historico.some(h => h.estagio >= st);
    const taxas = {};
    const conta = (k, r) => { const t = taxas[k] || (taxas[k] = { n: 0, g: 0 }); t.n++; if (r.sit === 'Ganha') t.g++; };
    dec.forEach(r => { for (let st = 1; st <= 7; st++) if (atingiu(r, st)) { conta('e' + st, r); conta('es' + st + '|' + r.segmento, r); conta('eu' + st + '|' + unidadeDe(r), r); conta('esu' + st + '|' + r.segmento + '|' + unidadeDe(r), r); } });
    const taxa = k => { const t = taxas[k]; return t && t.n >= MIN_AMOSTRA ? { p: t.g / t.n, n: t.n } : null; };
    const NIVEIS = ['Estágio + segmento + unid. de negócio', 'Estágio + segmento', 'Estágio + unid. de negócio', 'Estágio', 'Conversão global'];
    const detalhe = r => {
      const st = Math.min(Math.max(r.estagio || 1, 1), 7), sg = r.segmento, un = unidadeDe(r);
      const c = [taxa('esu' + st + '|' + sg + '|' + un), taxa('es' + st + '|' + sg), taxa('eu' + st + '|' + un), taxa('e' + st)];
      const i = c.findIndex(Boolean);
      return i >= 0 ? { p: c[i].p, n: c[i].n, nivel: NIVEIS[i] } : { p: winHist, n: dec.length, nivel: NIVEIS[4] };
    };
    const pStage = {}, pAmostra = {};
    for (let st = 1; st <= 7; st++) { const t = taxas['e' + st]; pAmostra[st] = t ? t.n : 0; pStage[st] = t && t.n >= MIN_AMOSTRA ? t.g / t.n : null; }
    return { winHist, p: r => detalhe(r).p, detalhe, pStage, pAmostra, NIVEIS, unidadeDe };
  };

  /* ---------- Componentes locais ---------- */
  const Kpi = ({ label, value, foot, cor, onClick, icon }) => html`<div class=${'card kpi dash-kpi' + (onClick ? ' click' : '')} onClick=${onClick} title=${onClick ? 'Clique para ver a lista' : ''}>
    <div class="lbl">${icon && html`<${Icon} n=${icon} s=${14}/>`}<span>${label}</span>${onClick && html`<span class="spacer"></span><${Icon} n="search" s=${12} c="var(--muted)"/>`}</div>
    <div class="val" style=${{ color: cor || 'var(--navy)' }}>${value}</div>${foot && html`<div class="foot">${foot}</div>`}</div>`;
  /** Lista de barras horizontais (rótulo · barra · valor · qtd), cada linha clicável. */
  const ListaBarras = ({ itens, max, fmt = U.brlK, cor = G.NAVY, larg = 130, onClick, qtd }) => {
    const mx = max || Math.max(1, ...itens.map(i => i.v));
    if (!itens.length) return html`<div class="small muted">Sem dados no recorte.</div>`;
    return html`<div class="dash-bars">${itens.map(x => html`<div key=${x.k} class=${'dash-bar' + (onClick ? ' click' : '')} onClick=${() => onClick && onClick(x)}>
      <span class="ellipsis" style=${{ width: larg }} title=${x.k}>${x.k}</span>
      <div class="trk"><i style=${{ width: Math.max(1, x.v / mx * 100) + '%', background: x.cor || cor }}></i></div>
      <b class="num" style=${{ width: 92, textAlign: 'right' }}>${fmt(x.v)}</b>${qtd !== false && x.n !== undefined && html`<span class="num muted" style=${{ width: 30, textAlign: 'right' }}>${x.n}</span>`}</div>`)}</div>`;
  };
  const Mini = ({ l, v, cor }) => html`<div class="dash-mini"><div class="small muted">${l}</div><b class="num" style=${{ color: cor || 'var(--navy)' }}>${v}</b></div>`;
  const pctTxt = v => (v === null || v === undefined ? '—' : Math.round(v) + '%');
  const kfmt = v => U.oculto ? '' : U.axisK(v);
  const eixo = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: '#7A8792' } };

  /* ---------- Drill-down (lista → oportunidade) ---------- */
  function Drill({ titulo, filtro, valorFn, valorLabel, valorFmt, onClose }) {
    DB.useDB();
    const regs = useMemo(() => montarRegistros(), [DB.version]);
    const fmt = valorFmt || U.brl;
    const rows = regs.filter(filtro).sort((a, b) => (U.num(valorFn(b)) - U.num(valorFn(a))));
    const total = U.sum(rows, valorFn);
    const exportar = () => U.exportarExcel('Dashboard_' + U.norm(titulo).slice(0, 30) + '_' + U.hoje() + '.xlsx', [{ nome: 'Lista', linhas: rows, colunas: [
      { t: 'Código', v: r => r.codigo }, { t: 'Cliente', v: r => r.cliente }, { t: 'Título', v: r => r.titulo }, { t: 'Etapa do funil', v: r => r.etapa }, { t: 'Status', v: r => r.status },
      { t: 'Situação', v: r => r.sit }, { t: 'Vendedor', v: r => r.vendedor }, { t: 'Segmento', v: r => r.segmento }, { t: 'UF', v: r => r.uf }, { t: valorLabel, v: r => valorFn(r) }] }]);
    return html`<${Modal} size="xl" icon="search" title=${titulo} sub=${rows.length + ' registro(s) · clique na linha para abrir a oportunidade completa'} onClose=${onClose}
      footer=${html`<${Btn} icon="download" onClick=${exportar}>Excel</${Btn}><div class="spacer"></div><span class="muted">${valorLabel}:</span> <b class="num" style=${{ fontSize: 15, color: 'var(--navy)' }}>${fmt(total)}</b>`}>
      <${UI.Table} rows=${rows} pageSize=${25} compact onRow=${r => CRM.abrir('oportunidade', { id: r.id })} vazio="Nenhum registro." cols=${[
        { k: 'codigo', t: 'Código', r: r => html`<span class="num small muted">${r.codigo || '—'}</span>` },
        { k: 'cliente', t: 'Cliente / título', v: r => r.cliente, r: r => html`<div><a href="#" class="strong" onClick=${e => { e.preventDefault(); CRM.abrir('clienteFicha', { id: r.clienteId }); }} title="Abrir ficha do cliente">${r.cliente}</a>${r.capex && html` <${Badge} c="violet">Capex</${Badge}>`}${r.consulta && html` <${Badge}>consulta</${Badge}>`}<div class="small muted ellipsis" style=${{ maxWidth: 380 }}>${r.titulo}</div></div>` },
        { k: 'estagio', t: 'Etapa do funil', v: r => r.estagio, r: r => html`<span class="small">${r.etapa}</span>` },
        { k: 'status', t: 'Status', r: r => r.status ? html`<${Status} s=${r.status}/>` : html`<span class="muted small">sem proposta</span>` },
        { k: 'sit', t: 'Situação', r: r => html`<${Badge} c=${SIT_COR[r.sit]}>${r.sit}</${Badge}>` },
        { k: 'vend', t: 'Vendedor', v: r => r.vendedor, r: r => html`<span class="small">${R.curtoUsuario(r.vendedorId)}</span>` },
        { k: 'valor', t: valorLabel, al: 'r', v: r => U.num(valorFn(r)), r: r => html`<b class="num">${fmt(valorFn(r))}</b>` },
        { k: 'acoes', t: '', nosort: true, r: r => html`<div class="row" style=${{ gap: 4, flexWrap: 'nowrap' }}>${r.p && html`<${Btn} sm v="ghost" icon="file" title="Abrir proposta" onClick=${() => CRM.abrir('propostaDetalhe', { id: r.p.id })}/>`}<${Btn} sm v="ghost" icon="building" title="Ficha do cliente" onClick=${() => CRM.abrir('clienteFicha', { id: r.clienteId })}/></div>` },
      ]}/>
    </${Modal}>`;
  }
  CRM.MODAIS.dashDrill = Drill;
  const drill = (titulo, filtro, valorFn, valorLabel, valorFmt) => CRM.abrir('dashDrill', { titulo, filtro, valorFn: valorFn || (r => r.valorFunil), valorLabel: valorLabel || 'Valor', valorFmt });
  const abrirOp = r => CRM.abrir('oportunidade', { id: r.id });

  /* ---------- Cálculos (fórmulas do R17) ---------- */
  function calcular(regsTodos, ano) {
    const t = U.hoje();
    const regs = regsTodos.filter(r => R.doUsuario(r.op));
    const base = ano ? regs.filter(r => r.ano === ano) : regs;
    const consultas = base.filter(r => r.consulta);
    const promovidas = base.filter(r => !r.consulta && r.dataEfetivacao);
    const convConsulta = promovidas.length + consultas.length ? promovidas.length / (promovidas.length + consultas.length) * 100 : null;
    const capexList = base.filter(r => !r.consulta && !r.sto && r.capex);
    const scoped = base.filter(r => !r.consulta && !r.capex && !r.sto);
    const abertas = scoped.filter(r => r.sit === 'Aberta'), ganhas = scoped.filter(r => r.sit === 'Ganha'), perdidas = scoped.filter(r => r.sit === 'Perdida');
    const pondFn = r => r.valorFunil * (r.prob || 0) / 100;
    const pond = U.sum(abertas, pondFn), bruto = U.sum(abertas, r => r.valorFunil);
    // mix por segmento (ponderado)
    const segs = R.lista('segmento', true);
    const segMap = U.groupBy(abertas, r => r.segmento);
    const mix = Object.entries(segMap).map(([nome, l]) => ({ nome, valor: U.sum(l, pondFn), cor: (segs.find(s => s.nome === nome) || {}).cor })).filter(x => x.valor > 0).sort((a, b) => b.valor - a.valor);
    // funil
    const funil = R.etapas().filter(e => e.ordem <= 8).map(e => { const l = scoped.filter(r => r.estagio === e.ordem && r.sit !== 'Perdida'); return { id: e.ordem, nome: e.nome, qtd: l.length, valor: U.sum(l, r => r.valorFunil) }; });
    // grupos
    const grupo = U.groupBy(abertas, r => r.cliente);
    const grupoRank = Object.entries(grupo).map(([nome, l]) => { const v = U.sum(l, pondFn); return { nome, v, pct: pond ? v / pond * 100 : 0 }; }).sort((a, b) => b.v - a.v);
    const winRate = ganhas.length + perdidas.length ? ganhas.length / (ganhas.length + perdidas.length) * 100 : null;
    const fechadoConsolidado = U.sum(ganhas, r => r.valConsolidado), fechadoProjetado = U.sum(ganhas, r => r.valProjetado);
    // alertas
    const atrasados = [], prazos = [], margens = []; let semFollow = 0, semInter = 0, enviadasParadas = 0;
    abertas.forEach(r => {
      const ref = r.cliente + ' · ' + r.titulo;
      if (r.dataProximaAcao && r.dataProximaAcao < t) atrasados.push({ r, d: ref + ' — venceu ' + U.data(r.dataProximaAcao) }); else if (!r.dataProximaAcao) semFollow++;
      if (U.dias(r.ultimaInteracao || r.dataCriacao, t) > 14) semInter++;
      const ult = r.historico.length ? r.historico[r.historico.length - 1].data : r.dataCriacao;
      if (r.status === 'Entregue/Enviado' && U.dias(ult, t) > 21) enviadasParadas++;
      if (r.estagio === 3 && r.prazoCliente && r.prazoCliente >= t && U.dias(t, r.prazoCliente) <= 3) prazos.push({ r, d: ref + ' — ainda em Elaboração' });
      if (r.margemProposta !== null && r.margemProposta !== undefined && r.margemProposta !== '' && r.margemMeta !== null && r.margemMeta !== '' && Number(r.margemProposta) < Number(r.margemMeta)) margens.push({ r, d: ref });
    });
    const prioridade = [...atrasados.map(x => ({ ...x, t: 'Follow-up atrasado', c: 'var(--red)' })), ...prazos.map(x => ({ ...x, t: 'Prazo do cliente < 3d', c: 'var(--red)' })), ...margens.map(x => ({ ...x, t: 'Margem abaixo da meta', c: 'var(--orange)' })),
      ...grupoRank.filter(g => g.pct > 30).map(g => ({ t: 'Concentração', d: g.nome + ' = ' + g.pct.toFixed(0) + '% do pipeline', c: 'var(--orange)', grupo: g.nome }))];
    const resumoAlertas = [
      { l: 'Sem follow-up', n: semFollow, f: r => r.sit === 'Aberta' && !r.dataProximaAcao },
      { l: 'Sem interação > 14d', n: semInter, f: r => r.sit === 'Aberta' && U.dias(r.ultimaInteracao || r.dataCriacao, t) > 14 },
      { l: 'Enviadas paradas > 21d', n: enviadasParadas, f: r => r.sit === 'Aberta' && r.status === 'Entregue/Enviado' && U.dias(r.historico.length ? r.historico[r.historico.length - 1].data : r.dataCriacao, t) > 21 }].filter(x => x.n > 0);
    // ciclo
    const ciclos = ganhas.map(r => r.cicloIni && r.dataFechamento ? U.dias(r.cicloIni, r.dataFechamento) : null).filter(x => x !== null && x >= 0);
    const cicloMedio = ciclos.length ? Math.round(ciclos.reduce((a, b) => a + b, 0) / ciclos.length) : null;
    // por vendedor
    const porResp = R.usuarios(true).map(u => {
      const gg = ganhas.filter(r => r.vendedorId === u.id), pp = perdidas.filter(r => r.vendedorId === u.id), aa = abertas.filter(r => r.vendedorId === u.id);
      const consV = base.filter(r => r.consulta && r.vendedorId === u.id).length, promV = base.filter(r => !r.consulta && r.dataEfetivacao && r.vendedorId === u.id).length;
      return { id: u.id, nome: u.nome, g: gg.length, p: pp.length, ab: aa.length, wr: gg.length + pp.length ? gg.length / (gg.length + pp.length) * 100 : null, fch: U.sum(gg, r => r.valConsolidado), pipe: U.sum(aa, r => r.valorFunil), convC: promV + consV ? promV / (promV + consV) * 100 : null };
    }).filter(x => x.g + x.p + x.ab > 0).sort((a, b) => b.fch - a.fch);
    // fechado por mês
    const mesOpps = U.MESES.map(() => []);
    ganhas.forEach(r => { if (r.dataFechamento) { const mi = U.mes(r.dataFechamento) - 1; if (mi >= 0 && mi < 12) mesOpps[mi].push(r); } });
    const fechadoMes = U.MESES.map((m, i) => ({ nome: m, v: U.sum(mesOpps[i], r => r.valConsolidado), i }));
    const motivos = {}; perdidas.forEach(r => { if (r.motivoPerda) motivos[r.motivoPerda] = (motivos[r.motivoPerda] || 0) + 1; });
    const perdaStatus = {}; perdidas.forEach(r => { const s = r.status || 'Perdida'; perdaStatus[s] = (perdaStatus[s] || 0) + 1; });
    const ticketGanho = ganhas.length ? fechadoConsolidado / ganhas.length : 0;
    // análise de propostas
    const statusCards = ['Recebida', 'Entregue/Enviado', 'Aprovada', 'Reprovada', 'Declinada', 'Cancelada'].map(st => ({ st, n: scoped.filter(r => r.status === st).length })).filter(x => x.n > 0);
    const tipoDe = r => r.tipo || 'Não informado';
    const porTipo = Object.entries(U.groupBy(scoped, tipoDe)).map(([k, l]) => ({ k, n: l.length, v: U.sum(l, r => r.valorFunil) })).sort((a, b) => b.v - a.v);
    const porUF = Object.entries(U.groupBy(scoped, r => r.uf)).map(([k, l]) => ({ k, n: l.length, v: U.sum(l, r => r.valorFunil) })).sort((a, b) => b.v - a.v).slice(0, 14);
    const porEmpresa = Object.entries(U.groupBy(scoped, r => r.cliente)).map(([k, l]) => ({ k, n: l.length, v: U.sum(l, r => r.valorFunil) })).sort((a, b) => b.n - a.n).slice(0, 15);
    const propAll = regs.filter(r => !r.consulta && !r.sto);
    const porAno = Object.entries(U.groupBy(propAll.filter(r => r.ano), r => r.ano)).map(([k, l]) => ({ nome: k, v: U.sum(l, r => r.valorFunil) })).sort((a, b) => U.cmp(a.nome, b.nome));
    const matrizTipos = porTipo.map(x => x.k);
    const matriz = ['Recebida', 'Entregue/Enviado', 'Aprovada', 'Reprovada', 'Declinada', 'Cancelada'].map(st => { const row = { st, cells: {}, tot: 0 }; matrizTipos.forEach(tp => { const v = U.sum(scoped.filter(r => r.status === st && tipoDe(r) === tp), r => r.valorFunil); row.cells[tp] = v; row.tot += v; }); return row; }).filter(r => r.tot > 0);
    // equipe: atividades da semana (segunda-feira até hoje)
    const semIni = (() => { const d = U.parse(t); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return U.iso(d); })();
    const naSemana = s => !!s && s.slice(0, 10) >= semIni && s.slice(0, 10) <= t;
    const ativs = R.reais('atividades');
    const ativSemana = R.usuarios(true).map(u => {
      const inter = ativs.filter(a => a.status === 'Feito' && a.responsavelId === u.id && naSemana(a.dataConclusao || a.data)).length;
      const movs = regsTodos.reduce((a, r) => a + r.historico.filter(h => naSemana(h.data) && U.norm(h.usuario) === U.norm(u.nome)).length, 0);
      const novas = regsTodos.filter(r => r.vendedorId === u.id && naSemana(r.dataCriacao)).length;
      const agendadas = ativs.filter(a => a.status === 'A fazer' && a.responsavelId === u.id && naSemana(a.data)).length;
      return { id: u.id, nome: u.nome, inter, movs, novas, agendadas, tot: inter + movs + novas + agendadas };
    }).filter(x => x.tot > 0).sort((a, b) => b.tot - a.tot);
    // contratos guarda-chuva (resumo)
    const contr = DB.all('contratos').filter(c => R.doUsuario(c)).map(c => {
      const legacy = U.sum(c.demandasLegado || [], d => d.valor);
      const filhas = U.sum(regsTodos.filter(r => r.contratoId === c.id && !(r.p && r.p.id === c.propostaOrigemId)), r => r.sit === 'Ganha' ? r.valConsolidado : r.valorFunil);
      return { c, teto: U.num(c.teto), cons: legacy + filhas };
    });
    // prioridade de envio
    const aEnviar = abertas.filter(r => r.status === 'Recebida').map(r => ({ r, prazo: r.prazoCliente || '', atrasado: !!(r.prazoCliente && r.prazoCliente < t), dias: r.prazoCliente ? U.dias(t, r.prazoCliente) : null }))
      .sort((a, b) => { const ap = a.prazo || '9999', bp = b.prazo || '9999'; return ap !== bp ? (ap < bp ? -1 : 1) : b.r.valorFunil - a.r.valorFunil; });
    // projeção calibrada pelo histórico (todos os anos)
    const histAll = regs.filter(r => !r.consulta && !r.capex && !r.sto);
    const ganhasAll = histAll.filter(r => r.sit === 'Ganha'), perdidasAll = histAll.filter(r => r.sit === 'Perdida');
    const cal = CRM.calibracaoHistorica(histAll);
    const winHist = cal.winHist, pStage = cal.pStage, pAmostra = cal.pAmostra, pHist = cal.p;
    // quebra da projeção por segmento e por unidade de negócio, e nível de calibração usado
    const quebra = chave => Object.entries(U.groupBy(abertas, chave)).map(([k, l]) => ({ k, n: l.length, aberto: U.sum(l, r => r.valorFunil), proj: U.sum(l, r => r.valorFunil * pHist(r)) })).sort((x, y) => y.proj - x.proj);
    const projSeg = quebra(r => r.segmento), projUn = quebra(cal.unidadeDe);
    const niveis = cal.NIVEIS.map(nv => ({ nv, n: abertas.filter(r => cal.detalhe(r).nivel === nv).length })).filter(x => x.n);
    const projHist = U.sum(abertas, r => r.valorFunil * pHist(r));
    const expectedWins = abertas.reduce((a, r) => a + pHist(r), 0);
    const ticketHist = ganhasAll.length ? U.sum(ganhasAll, r => r.valConsolidado) / ganhasAll.length : 0;
    const projMap = {}; abertas.forEach(r => { if (r.previsaoFechamento) { const k = r.previsaoFechamento.slice(0, 7); projMap[k] = (projMap[k] || 0) + r.valorFunil * pHist(r); } });
    const projMeses = Object.entries(projMap).sort().map(([k, v]) => ({ nome: k.slice(5, 7) + '/' + k.slice(2, 4), v, k }));
    // LTV, unidades de negócio e faixas
    const clientesGanho = new Set(ganhas.map(r => r.clienteId));
    const segUnid = Object.entries(U.groupBy(ganhas.concat(perdidas), r => r.segmento)).map(([nome, l]) => { const g = l.filter(r => r.sit === 'Ganha'), p = l.filter(r => r.sit === 'Perdida'); const fch = U.sum(g, r => r.valConsolidado); return { nome, cor: (segs.find(s => s.nome === nome) || {}).cor, g: g.length, p: p.length, tk: g.length ? fch / g.length : 0, wr: g.length + p.length ? g.length / (g.length + p.length) * 100 : null, fch }; }).sort((a, b) => b.fch - a.fch);
    const faixasDef = [['< R$ 50 mil', 0, 5e4], ['R$ 50–200 mil', 5e4, 2e5], ['R$ 200 mil–1 mi', 2e5, 1e6], ['R$ 1–10 mi', 1e6, 1e7], ['R$ 10–20 mi', 1e7, 2e7], ['> R$ 20 mi', 2e7, Infinity]];
    const convFaixa = faixasDef.map(([l, lo, hi]) => { const inR = r => r.valorFunil >= lo && r.valorFunil < hi; const g = ganhas.filter(inR).length, p = perdidas.filter(inR).length; return { l, lo, hi, g, p, wr: g + p ? g / (g + p) * 100 : null, n: g + p }; }).filter(x => x.n > 0);
    return { t, regs, base, scoped, consultas, convConsulta, capexList, abertas, ganhas, perdidas, pondFn, pond, bruto, mix, funil, grupoRank, winRate, fechadoConsolidado, fechadoProjetado,
      prioridade, resumoAlertas, cicloMedio, porResp, fechadoMes, mesOpps, motivos, perdaStatus, ticketGanho, statusCards, porTipo, porUF, porEmpresa, porAno, matriz, matrizTipos, tipoDe,
      semIni, ativSemana, contr, aEnviar, projHist, expectedWins, ticketHist, projPond: pond, projVolume: expectedWins * ticketHist, projMeses, winHist, pStage, pAmostra, pHist, cal, projSeg, projUn, niveis,
      ltv: clientesGanho.size ? fechadoConsolidado / clientesGanho.size : 0, nClientesGanho: clientesGanho.size, segUnid, convFaixa,
      temGuardaChuva: ganhas.some(r => r.guardaChuva) };
  }

  /* ================= ABAS ================= */
  /* ---------- Funil do pipeline (acumulado) com filtro de segmento e tipo ---------- */
  CRM.funilAcumulado = (regs, etapas) => etapas.map(e => { const l = regs.filter(r => r.estagio >= e.ordem); return { id: e.ordem, nome: e.nome, qtd: l.length, valor: U.sum(l, r => r.valorFunil) }; });
  function FunilDash({ d }) {
    const F = UI.useFiltros({ seg: '', tipo: '', modo: 'acum' }, 'dashFunil');
    const { seg, tipo, modo } = F.f;
    const filtra = r => r.sit !== 'Perdida' && (!seg || r.segmentoId === seg) && (!tipo || (r.p && (r.p.linhas || []).includes(tipo)));
    const regs = d.scoped.filter(filtra);
    const etapas = R.etapas().filter(e => e.ordem <= 8);
    const data = modo === 'acum' ? CRM.funilAcumulado(regs, etapas) : etapas.map(e => { const l = regs.filter(r => r.estagio === e.ordem); return { id: e.ordem, nome: e.nome, qtd: l.length, valor: U.sum(l, r => r.valorFunil) }; });
    const rot = [seg && R.nomeLista(seg), tipo && R.nomeLista(tipo)].filter(Boolean).join(' · ');
    return html`<${Card} title="Funil do pipeline" sub=${(modo === 'acum' ? 'Acumulado: cada etapa soma as propostas que chegaram até ela ou além' : 'Propostas paradas em cada etapa') + ' · perdidas fora · clique para listar'}
      right=${html`<${UI.Seg} value=${modo} onChange=${v => F.set('modo', v)} options=${[{ v: 'acum', l: 'Acumulado' }, { v: 'etapa', l: 'Por etapa' }]}/>`}>
      <div class="row mb dash-funil-f">
        <${UI.Sel} value=${seg} onChange=${v => F.set('seg', v)} options=${R.opts('segmento')} placeholder="Todos os segmentos" style=${{ width: 190 }}/>
        <${UI.Sel} value=${tipo} onChange=${v => F.set('tipo', v)} options=${R.opts('produto')} placeholder="Todos os tipos (unid. de negócio)" style=${{ width: 230 }}/>
        ${(seg || tipo) && html`<${Btn} sm v="ghost" icon="x" onClick=${() => F.setF({ ...F.f, seg: '', tipo: '' })}>Limpar</${Btn}>`}
      </div>
      <${G.Funil} data=${data} onClick=${x => drill(x.nome + (modo === 'acum' ? ' (acumulado)' : '') + (rot ? ' — ' + rot : ''), r => em(d.scoped).has(r.id) && filtra(r) && (modo === 'acum' ? r.estagio >= x.id : r.estagio === x.id))}/>
    </${Card}>`;
  }

  function AbaGeral({ d }) {
    const clientes = R.reais('clientes').filter(c => R.doUsuario(c));
    const nSedes = R.reais('sedes').filter(s => clientes.some(c => c.id === s.clienteId)).length;
    const g0 = d.grupoRank[0];
    const top10 = d.abertas.slice().sort((a, b) => b.valorFunil - a.valorFunil).slice(0, 10);
    return html`<div>
      ${(d.prioridade.length > 0 || d.resumoAlertas.length > 0) && html`<div class="card dash-alertas mb"><div class="card-b">
        <div class="row" style=${{ gap: 8 }}><${Icon} n="alert" s=${16} c="var(--orange)"/><b>Alertas</b>
          ${d.resumoAlertas.map(a => html`<button key=${a.l} class="chip" onClick=${() => drill(a.l, a.f)}>${a.l}: <b>${a.n}</b></button>`)}</div>
        ${d.prioridade.length > 0 && html`<div class="dash-alerta-lista">${d.prioridade.slice(0, 40).map((a, i) => html`<div key=${i} class="dash-alerta" onClick=${() => a.r ? abrirOp(a.r) : drill(a.grupo + ' — abertas', r => r.sit === 'Aberta' && !r.consulta && !r.capex && r.cliente === a.grupo, d.pondFn, 'Ponderado')}>
          <span class="dot" style=${{ background: a.c }}></span><span><b style=${{ color: a.c }}>${a.t}:</b> <span class="muted">${a.d}</span></span></div>`)}</div>`}
      </div></div>`}
      <div class="grid dash-kpis">
        <${Kpi} label="Pipeline ponderado" icon="columns" value=${U.brlK(d.pond)} foot=${'de ' + U.brlK(d.bruto) + ' bruto · ' + d.abertas.length + ' abertas'} onClick=${() => drill('Pipeline ponderado — abertas', r => em(d.abertas).has(r.id), d.pondFn, 'Ponderado')}/>
        <${Kpi} label="Fechado consolidado" icon="check" cor="var(--green)" value=${U.brlK(d.fechadoConsolidado)} foot=${'firme · ' + d.ganhas.length + ' ganhas'} onClick=${() => drill('Fechado consolidado — ganhas', r => em(d.ganhas).has(r.id), r => r.valConsolidado, 'Consolidado')}/>
        <${Kpi} label="Fechado projetado (máx.)" icon="trending" value=${U.brlK(d.fechadoProjetado)} foot=${d.temGuardaChuva ? 'inclui teto de guarda-chuva' : '= consolidado'} onClick=${() => drill('Fechado projetado — ganhas', r => em(d.ganhas).has(r.id), r => r.valProjetado, 'Projetado')}/>
        <${Kpi} label="Ciclo médio de vendas" icon="clock" value=${d.cicloMedio !== null ? d.cicloMedio + ' dias' : '—'} foot="efetivação → fechamento" onClick=${() => drill('Ciclo de vendas — ganhas', r => em(d.ganhas).has(r.id) && r.cicloIni && r.dataFechamento, r => U.dias(r.cicloIni, r.dataFechamento), 'Ciclo', v => U.int(v) + ' dias')}/>
        <${Kpi} label="Taxa de conversão" icon="target" cor="var(--green)" value=${pctTxt(d.winRate)} foot=${d.ganhas.length + ' ganhas · ' + d.perdidas.length + ' perdidas'} onClick=${() => drill('Decididas (ganhas + perdidas)', r => em(d.ganhas).has(r.id) || em(d.perdidas).has(r.id))}/>
        <${Kpi} label="Grupos / sedes" icon="building" value=${U.int(clientes.length)} foot=${U.int(nSedes) + ' sedes'} onClick=${() => CRM.irPara('clientes/lista')}/>
        <${Kpi} label="Maior grupo" icon="alert" cor=${g0 && g0.pct > 30 ? 'var(--orange)' : ''} value=${g0 ? g0.pct.toFixed(0) + '%' : '0%'} foot=${g0 ? g0.nome : '—'} onClick=${g0 ? () => drill(g0.nome + ' — abertas', r => em(d.abertas).has(r.id) && r.cliente === g0.nome, d.pondFn, 'Ponderado') : null}/>
        <${Kpi} label="Consultas de preço" icon="file" cor="var(--muted)" value=${U.int(d.consultas.length)} foot=${d.convConsulta !== null ? d.convConsulta.toFixed(0) + '% viram efetiva' : 'fora do funil'} onClick=${() => drill('Consultas de preço', r => em(d.consultas).has(r.id), r => r.valorFunil, 'Estimado')}/>
        <${Kpi} label="Capex (prospecção futura)" icon="trending" cor="var(--orange)" value=${U.int(d.capexList.length)} foot=${U.brlK(U.sum(d.capexList, r => r.valorFunil)) + ' · detalhe no módulo CAPEX'} onClick=${() => drill('Capex — prospecção futura', r => em(d.capexList).has(r.id), r => r.valorFunil, 'Estimado')}/>
      </div>
      <div class="grid g21 mt">
        <${FunilDash} d=${d}/>
        <${Card} title="Mix por segmento" sub="Pipeline ponderado por segmento · clique para listar">
          ${d.mix.length ? html`<div class="dash-mix">
            <${RC.ResponsiveContainer} width="100%" height=${170}><${RC.PieChart}><${RC.Pie} data=${d.mix} dataKey="valor" nameKey="nome" innerRadius="58%" outerRadius="92%" paddingAngle=${1} stroke="#fff" cursor="pointer" onClick=${x => { const m = x.payload || x; drill(m.nome + ' — abertas', r => em(d.abertas).has(r.id) && r.segmento === m.nome, d.pondFn, 'Ponderado'); }}>
              ${d.mix.map((m, i) => html`<${RC.Cell} key=${i} fill=${m.cor || G.CORES[i % G.CORES.length]}/>`)}</${RC.Pie}><${RC.Tooltip} formatter=${v => U.brl(v)}/></${RC.PieChart}></${RC.ResponsiveContainer}>
            <div class="dash-bars mt">${d.mix.map((m, i) => html`<div key=${m.nome} class="dash-bar click" onClick=${() => drill(m.nome + ' — abertas', r => em(d.abertas).has(r.id) && r.segmento === m.nome, d.pondFn, 'Ponderado')}>
              <span class="dot" style=${{ background: m.cor || G.CORES[i % G.CORES.length] }}></span><span class="ellipsis" style=${{ flex: 1 }}>${m.nome}</span><b class="num">${U.brlK(m.valor)}</b><span class="muted num" style=${{ width: 38, textAlign: 'right' }}>${d.pond ? Math.round(m.valor / d.pond * 100) : 0}%</span></div>`)}</div></div>`
          : html`<div class="small muted">Sem pipeline aberto no recorte.</div>`}</${Card}>
      </div>
      <${Card} className="mt" title="Top 10 oportunidades abertas" sub="Por valor estimado · clique para abrir" pad=${false} right=${html`<${Btn} sm v="ghost" icon="columns" onClick=${() => CRM.irPara('funil/kanban')}>Funil de vendas</${Btn}>`}>
        <${UI.Table} rows=${top10} pageSize=${10} compact onRow=${abrirOp} cols=${[
          { k: 'codigo', t: 'Código', nosort: true, r: r => html`<span class="num small muted">${r.codigo || '—'}</span>` },
          { k: 'cli', t: 'Cliente / título', nosort: true, r: r => html`<div><b style=${{ fontWeight: 600 }}>${r.cliente}</b><div class="small muted ellipsis" style=${{ maxWidth: 420 }}>${r.titulo}</div></div>` },
          { k: 'etapa', t: 'Etapa', nosort: true, r: r => html`<span class="small">${r.etapa}</span>` }, { k: 'vend', t: 'Vendedor', nosort: true, r: r => html`<span class="small">${R.curtoUsuario(r.vendedorId)}</span>` },
          { k: 'prob', t: 'Prob.', al: 'r', nosort: true, r: r => r.prob + '%' }, { k: 'valor', t: 'Valor', al: 'r', nosort: true, r: r => html`<b class="num">${U.brl(r.valorFunil)}</b>` }]}/></${Card}>
    </div>`;
  }

  function AbaVendas({ d, ano }) {
    const anoMeta = ano ? Number(ano) : new Date().getFullYear();
    const vc = R.vendoComo();
    const meta = DB.all('metas').find(x => Number(x.ano) === anoMeta && (vc ? x.vendedorId === vc : !x.vendedorId));
    const metaV = meta ? U.num(meta.valor) : 0;
    const ganhasMeta = ano ? d.ganhas : d.ganhas.filter(r => r.ano === String(anoMeta));
    const realizado = U.sum(ganhasMeta, r => r.valConsolidado);
    const pctMeta = metaV ? realizado / metaV * 100 : 0;
    let acc = 0; const metaData = U.MESES.map((m, i) => { acc += U.sum(ganhasMeta.filter(r => U.mes(r.dataFechamento) === i + 1), r => r.valConsolidado); return { nome: m, Realizado: acc, Meta: metaV / 12 * (i + 1) }; });
    // evolução vs ano anterior (aprovado por mês de fechamento)
    const anoEv = anoMeta; const regsUs = d.regs.filter(r => !r.consulta && !r.capex && !r.sto);
    const evol = U.MESES.map((nome, i) => ({ nome,
      proposto: U.sum(regsUs.filter(r => U.ano(r.dataRecebimento) === anoEv && U.mes(r.dataRecebimento) === i + 1), r => r.valorFunil),
      atual: U.sum(regsUs.filter(r => r.sit === 'Ganha' && U.ano(r.dataFechamento) === anoEv && U.mes(r.dataFechamento) === i + 1), r => r.valConsolidado),
      anterior: U.sum(regsUs.filter(r => r.sit === 'Ganha' && U.ano(r.dataFechamento) === anoEv - 1 && U.mes(r.dataFechamento) === i + 1), r => r.valConsolidado) }));
    const contrTeto = U.sum(d.contr, c => c.teto), contrCons = U.sum(d.contr, c => c.cons), contrPct = contrTeto ? contrCons / contrTeto * 100 : 0;
    const corMeta = pctMeta >= 100 ? 'var(--green)' : pctMeta >= 70 ? '#B0722A' : 'var(--orange)';
    return html`<div>
      <div class="grid g2">
        <${Card} title="Acompanhamento da meta de vendas" sub=${metaV ? 'Meta ' + anoMeta + ' · realizado (fechado consolidado) × meta, acumulado mês a mês' : ''} right=${html`<${Btn} sm v="ghost" onClick=${() => CRM.irPara('cadastros/metas')}>Metas</${Btn}>`}>
          ${metaV ? html`<div>
            <div class="row" style=${{ gap: 18, alignItems: 'baseline' }}><span class="small">Meta: <b class="num">${U.brlK(metaV)}</b></span><span class="small">Realizado: <b class="num" style=${{ color: 'var(--green)' }}>${U.brlK(realizado)}</b></span>
              <span class="spacer"></span><b class="num" style=${{ fontSize: 18, color: corMeta }}>${pctMeta.toFixed(0)}% da meta</b></div>
            <div class="mt"><${UI.Bar} v=${pctMeta / 100} cor=${corMeta}/></div>
            <${RC.ResponsiveContainer} width="100%" height=${200}><${RC.BarChart} data=${metaData} margin=${{ top: 10, right: 6, left: 0, bottom: 0 }}>
              <${RC.CartesianGrid} stroke="#EEF1F4" vertical=${false}/><${RC.XAxis} dataKey="nome" ...${eixo}/><${RC.YAxis} ...${eixo} tickFormatter=${kfmt} width=${56}/>
              <${RC.Tooltip} formatter=${v => U.brl(v)}/><${RC.Legend} iconType="circle" iconSize=${8}/>
              <${RC.Bar} dataKey="Meta" fill="#D9E3E9" radius=${[3, 3, 0, 0]} maxBarSize=${22}/><${RC.Bar} dataKey="Realizado" fill=${G.VERDE} radius=${[3, 3, 0, 0]} maxBarSize=${22}/>
            </${RC.BarChart}></${RC.ResponsiveContainer}>
            <div class="small muted">Meta distribuída linearmente por mês (acumulada).${!ano ? ' Com "Todos" selecionado, considera o ano corrente.' : ''}</div></div>`
          : html`<div class="small muted">Nenhuma meta cadastrada para ${anoMeta}. <a href="#/cadastros/metas">Cadastrar meta</a>.</div>`}
        </${Card}>
        <${Card} title="Fechado consolidado por mês" sub="Receita firme por mês de fechamento (respeita o filtro de ano) · clique na barra">
          <${RC.ResponsiveContainer} width="100%" height=${270}><${RC.BarChart} data=${d.fechadoMes} margin=${{ top: 10, right: 6, left: 0, bottom: 0 }}>
            <${RC.CartesianGrid} stroke="#EEF1F4" vertical=${false}/><${RC.XAxis} dataKey="nome" ...${eixo}/><${RC.YAxis} ...${eixo} tickFormatter=${kfmt} width=${56}/>
            <${RC.Tooltip} formatter=${v => [U.brl(v), 'Fechado']}/>
            <${RC.Bar} dataKey="v" fill=${G.VERDE} radius=${[3, 3, 0, 0]} maxBarSize=${30} cursor="pointer" onClick=${x => { const i = (x.payload || x).i; if (d.mesOpps[i].length) drill('Fechado em ' + U.MESES_LONGOS[i] + (ano ? ' de ' + ano : ''), r => em(d.mesOpps[i]).has(r.id), r => r.valConsolidado, 'Consolidado'); }}/>
          </${RC.BarChart}></${RC.ResponsiveContainer}></${Card}>
      </div>
      <div class="grid g2 mt">
        <${Card} title="Projeção de vendas (calibrada pelo histórico)" sub="Cada proposta aberta × conversão real da I9 TMG no estágio em que está, ponderada por segmento e unidade de negócio (todo o histórico)">
          <div class="row" style=${{ alignItems: 'baseline', gap: 10 }}><b class="num" style=${{ fontSize: 26, color: 'var(--orange)' }}>${U.brlK(d.projHist)}</b><span class="small muted">projeção histórica · de ${U.brlK(d.bruto)} em aberto</span></div>
          <div class="small muted">≈ <b>${d.expectedWins.toFixed(1)}</b> fechamentos esperados · conversão histórica global <b>${(d.winHist * 100).toFixed(0)}%</b> · ticket médio <b class="num">${U.brlK(d.ticketHist)}</b></div>
          <div class="row mt" style=${{ gap: 6 }}>
            <span class="badge">Valor × conversão: <b class="num">${U.brlK(d.projHist)}</b></span><span class="badge">Nº esperado × ticket: <b class="num">${U.brlK(d.projVolume)}</b></span><span class="badge">Prob. de estágio: <b class="num">${U.brlK(d.projPond)}</b></span></div>
          ${d.projMeses.length ? html`<div class="section-title">Por previsão de fechamento</div>
            <${RC.ResponsiveContainer} width="100%" height=${140}><${RC.BarChart} data=${d.projMeses} margin=${{ top: 6, right: 6, left: 0, bottom: 0 }}><${RC.XAxis} dataKey="nome" ...${eixo}/><${RC.YAxis} ...${eixo} tickFormatter=${kfmt} width=${52}/><${RC.Tooltip} formatter=${v => U.brl(v)}/>
              <${RC.Bar} dataKey="v" name="Projeção" fill=${G.AZUL} radius=${[3, 3, 0, 0]} maxBarSize=${30} cursor="pointer" onClick=${x => { const k = (x.payload || x).k; drill('Previsão de fechamento ' + (x.payload || x).nome, r => em(d.abertas).has(r.id) && (r.previsaoFechamento || '').slice(0, 7) === k, r => r.valorFunil * d.pHist(r), 'Projeção'); }}/></${RC.BarChart}></${RC.ResponsiveContainer}>`
          : html`<div class="small muted mt">Preencha a "Previsão de fechamento" nas oportunidades para distribuir a projeção por mês. (${d.abertas.filter(r => !r.previsaoFechamento).length} sem previsão)</div>`}
          <div class="grid g2 mt dash-proj-q">
            <div><div class="section-title" style=${{ marginTop: 0 }}>Por segmento</div>
              ${d.projSeg.slice(0, 8).map(x => html`<div key=${x.k} class="dash-bar click" onClick=${() => drill('Projeção — ' + x.k, r => em(d.abertas).has(r.id) && r.segmento === x.k, r => r.valorFunil * d.pHist(r), 'Projeção')}><span class="ellipsis" style=${{ flex: 1 }}>${x.k} <span class="muted">(${x.n})</span></span><b class="num">${U.brlK(x.proj)}</b><span class="muted num small" style=${{ width: 44, textAlign: 'right' }}>${x.aberto ? Math.round(x.proj / x.aberto * 100) : 0}%</span></div>`)}</div>
            <div><div class="section-title" style=${{ marginTop: 0 }}>Por unidade de negócio</div>
              ${d.projUn.slice(0, 8).map(x => html`<div key=${x.k} class="dash-bar click" onClick=${() => drill('Projeção — ' + x.k, r => em(d.abertas).has(r.id) && d.cal.unidadeDe(r) === x.k, r => r.valorFunil * d.pHist(r), 'Projeção')}><span class="ellipsis" style=${{ flex: 1 }}>${x.k} <span class="muted">(${x.n})</span></span><b class="num">${U.brlK(x.proj)}</b><span class="muted num small" style=${{ width: 44, textAlign: 'right' }}>${x.aberto ? Math.round(x.proj / x.aberto * 100) : 0}%</span></div>`)}</div>
          </div>
          <details class="mt small"><summary class="muted" style=${{ cursor: 'pointer' }}>Como a conversão foi calculada (base da projeção)</summary>
            <div class="mt">Cada proposta aberta usa a conversão histórica do recorte mais específico que tenha ao menos ${MIN_AMOSTRA} propostas decididas:</div>
            ${d.niveis.map(x => html`<div key=${x.nv} class="row" style=${{ justifyContent: 'space-between' }}><span class="muted">${x.nv}</span><span class="num">${x.n} proposta(s)</span></div>`)}
            <div class="section-title">Conversão por estágio (todas as unidades)</div>
            ${[1, 2, 3, 4, 5, 6].map(st => html`<div key=${st} class="row" style=${{ justifyContent: 'space-between' }}><span class="muted">${(R.etapas().find(e => e.ordem === st) || {}).nome}</span><span class="num">${d.pStage[st] !== null ? (d.pStage[st] * 100).toFixed(0) + '%' : 'amostra baixa → ' + (d.winHist * 100).toFixed(0) + '%'} <span class="muted">(n=${d.pAmostra[st]})</span></span></div>`)}
            <div class="muted mt">Projeção = Σ (valor da proposta aberta × conversão histórica do seu estágio, segmento e unidade de negócio). A % ao lado de cada linha é a conversão média aplicada.</div></details>
        </${Card}>
        <${Card} title="Evolução mensal" sub=${'Linhas: fechado consolidado em ' + anoEv + ' e ' + (anoEv - 1) + ' (eixo esquerdo) · barras: valor proposto em ' + anoEv + ' (eixo direito)'}>
          <${RC.ResponsiveContainer} width="100%" height=${300}><${RC.ComposedChart} data=${evol} margin=${{ top: 6, right: 6, left: 0, bottom: 0 }}>
            <${RC.CartesianGrid} stroke="#EEF1F4" vertical=${false}/><${RC.XAxis} dataKey="nome" ...${eixo}/><${RC.YAxis} yAxisId="f" ...${eixo} tickFormatter=${kfmt} width=${56}/><${RC.YAxis} yAxisId="p" orientation="right" ...${eixo} tickFormatter=${kfmt} width=${56}/>
            <${RC.Tooltip} formatter=${(v, n) => [U.brl(v), n]}/><${RC.Legend} iconType="circle" iconSize=${8}/>
            <${RC.Bar} yAxisId="p" dataKey="proposto" name="Proposto (eixo direito)" fill="#D9E3E9" radius=${[3, 3, 0, 0]} maxBarSize=${26}/>
            <${RC.Line} yAxisId="f" type="monotone" dataKey="atual" name=${'Fechado ' + anoEv} stroke=${G.NAVY} strokeWidth=${2.2} dot=${{ r: 2.5 }}/>
            <${RC.Line} yAxisId="f" type="monotone" dataKey="anterior" name=${'Fechado ' + (anoEv - 1)} stroke=${G.ORANGE} strokeDasharray="5 4" strokeWidth=${1.8} dot=${false}/>
          </${RC.ComposedChart}></${RC.ResponsiveContainer}></${Card}>
      </div>
      ${d.contr.length > 0 && html`<${Card} className="mt" title="Consumo de contratos (guarda-chuva)" sub=${d.contr.length + ' contrato(s) · detalhe no módulo Contratos'} right=${html`<${Btn} sm v="ghost" icon="contract" onClick=${() => CRM.irPara('contratos/lista')}>Contratos</${Btn}>`}>
        <div class="row" style=${{ gap: 18 }}><span class="small">Teto: <b class="num">${U.brlK(contrTeto)}</b></span><span class="small">Consumido: <b class="num" style=${{ color: 'var(--orange)' }}>${U.brlK(contrCons)}</b></span><span class="small">Saldo: <b class="num" style=${{ color: 'var(--green)' }}>${U.brlK(contrTeto - contrCons)}</b></span><span class="spacer"></span><b class="num">${contrPct.toFixed(0)}% do teto consumido</b></div>
        <div class="mt"><${UI.Bar} v=${contrPct / 100} cor=${contrPct >= 90 ? 'var(--red)' : contrPct >= 70 ? '#B0722A' : 'var(--orange)'}/></div>
        <div class="dash-bars mt">${d.contr.map(x => html`<div key=${x.c.id} class="dash-bar click" onClick=${() => CRM.abrir('contrato', { id: x.c.id })}><span class="ellipsis" style=${{ width: 220 }}><b>${x.c.numero}</b> · ${R.nomeCliente(x.c.clienteId)}</span><div class="trk"><i style=${{ width: Math.min(100, x.teto ? x.cons / x.teto * 100 : 0) + '%', background: G.ORANGE }}></i></div><span class="num small" style=${{ width: 200, textAlign: 'right' }}>${U.brlK(x.cons)} de ${U.brlK(x.teto)}</span></div>`)}</div>
      </${Card}>`}
    </div>`;
  }

  function AbaIndicadores({ d }) {
    const maxFch = Math.max(1, ...d.porResp.map(r => r.fch));
    const dec = r => em(d.ganhas).has(r.id) || em(d.perdidas).has(r.id);
    return html`<div>
      <div class="small muted mb">Decididas no período (ganhas + perdidas), sem consultas de preço e sem Capex.</div>
      <div class="grid g3">
        <${Kpi} label="LTV médio por cliente" icon="building" cor="var(--orange)" value=${U.brlK(d.ltv)} foot=${d.nClientesGanho + ' cliente(s) com fechamento'} onClick=${() => drill('Ganhas — clientes com fechamento', r => em(d.ganhas).has(r.id), r => r.valConsolidado, 'Consolidado')}/>
        <${Kpi} label="Ticket médio total" icon="tag" cor="var(--green)" value=${U.brlK(d.ticketGanho)} foot=${d.ganhas.length + ' ganhas'} onClick=${() => drill('Ganhas', r => em(d.ganhas).has(r.id), r => r.valConsolidado, 'Consolidado')}/>
        <${Kpi} label="Taxa de conversão" icon="target" value=${pctTxt(d.winRate)} foot=${d.ganhas.length + 'G · ' + d.perdidas.length + 'P'} onClick=${() => drill('Decididas', dec)}/>
      </div>
      <div class="grid g2 mt">
        <${Card} title="Conversão e ticket por unidade de negócio" sub="Win rate e ticket médio por segmento · clique para listar" pad=${false}>
          <${UI.Table} rows=${d.segUnid} pageSize=${20} compact onRow=${s => drill(s.nome + ' — decididas', r => dec(r) && r.segmento === s.nome, r => r.valConsolidado, 'Consolidado')} cols=${[
            { k: 'nome', t: 'Segmento', r: s => html`<span class="row" style=${{ gap: 6, flexWrap: 'nowrap' }}><span class="dot" style=${{ background: s.cor || '#8A9AA6' }}></span>${s.nome}</span>` },
            { k: 'gp', t: 'G/P', al: 'r', v: s => s.g, r: s => s.g + '/' + s.p }, { k: 'wr', t: 'Conv.', al: 'r', v: s => s.wr, r: s => html`<b class="num" style=${{ color: s.wr >= 50 ? 'var(--green)' : '' }}>${pctTxt(s.wr)}</b>` },
            { k: 'tk', t: 'Ticket médio', al: 'r', r: s => html`<span class="num">${U.brlK(s.tk)}</span>` }, { k: 'fch', t: 'Fechado', al: 'r', r: s => html`<b class="num">${U.brlK(s.fch)}</b>` }]}/></${Card}>
        <${Card} title="Conversão por faixa de venda" sub="Win rate por tamanho da proposta · clique para listar">
          ${d.convFaixa.map(x => html`<div key=${x.l} class="dash-faixa" onClick=${() => drill('Faixa ' + x.l + ' — decididas', r => dec(r) && r.valorFunil >= x.lo && r.valorFunil < x.hi)}>
            <div class="row" style=${{ justifyContent: 'space-between' }}><span class="small">${x.l}</span><span class="small"><b class="num">${pctTxt(x.wr)}</b> <span class="muted">· ${x.g}G/${x.p}P</span></span></div>
            <${UI.Bar} v=${(x.wr || 0) / 100} cor=${(x.wr || 0) >= 50 ? 'var(--green)' : 'var(--navy-2)'}/></div>`)}
          ${!d.convFaixa.length && html`<div class="small muted">Sem decididas no período.</div>`}</${Card}>
      </div>
      <div class="grid g21 mt">
        <${Card} title="Vendas por vendedor" sub="Fechado consolidado · win rate · conversão consulta → efetiva · pipeline aberto" pad=${false}>
          <${UI.Table} rows=${d.porResp} pageSize=${20} compact onRow=${v => drill(v.nome + ' — propostas', r => em(d.scoped).has(r.id) && r.vendedorId === v.id)} cols=${[
            { k: 'nome', t: 'Vendedor', r: v => html`<b style=${{ fontWeight: 600 }}>${v.nome}</b>` }, { k: 'ab', t: 'Abertas', al: 'r' }, { k: 'gp', t: 'G/P', al: 'r', v: v => v.g, r: v => v.g + '/' + v.p },
            { k: 'wr', t: 'Win', al: 'r', r: v => pctTxt(v.wr) }, { k: 'convC', t: 'C→E', al: 'r', r: v => html`<span class="muted" title="Conversão consulta de preço → proposta efetiva">${pctTxt(v.convC)}</span>` },
            { k: 'pipe', t: 'Pipeline', al: 'r', r: v => html`<span class="num">${U.brlK(v.pipe)}</span>` },
            { k: 'fch', t: 'Vendas', al: 'r', r: v => html`<div style=${{ minWidth: 110 }}><b class="num">${U.brlK(v.fch)}</b><${UI.Bar} v=${v.fch / maxFch} cor="var(--green)"/></div>` }]}/></${Card}>
        <${Card} title="Perdas e ticket médio">
          <div class="row" style=${{ gap: 6 }}>${Object.entries(d.perdaStatus).sort((a, b) => b[1] - a[1]).map(([s, n]) => html`<button key=${s} class="chip" onClick=${() => drill('Perdidas — ' + s, r => em(d.perdidas).has(r.id) && (r.status || 'Perdida') === s)}><${Status} s=${s}/> <b>${n}</b></button>`)}</div>
          ${Object.keys(d.motivos).length > 0 && html`<div class="section-title">Motivos de perda</div>${Object.entries(d.motivos).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([m, n]) => html`<div key=${m} class="list-item small" style=${{ cursor: 'pointer', padding: '5px 0' }} onClick=${() => drill('Perdidas — ' + m, r => em(d.perdidas).has(r.id) && r.motivoPerda === m)}><span style=${{ flex: 1 }}>${m}</span><b class="num">${n}</b></div>`)}`}
          <div class="list-item mt" style=${{ borderTop: '1px solid var(--line-2)' }}><span class="muted" style=${{ flex: 1 }}>Ticket médio ganho</span><b class="num">${U.brlK(d.ticketGanho)}</b></div>
        </${Card}>
      </div>
    </div>`;
  }

  function AbaPropostas({ d }) {
    const STATUS_COR = { Aprovada: 'var(--green)', Reprovada: 'var(--red)', Declinada: 'var(--red)', Cancelada: 'var(--red)' };
    const maxTipo = Math.max(1, ...d.porTipo.map(x => x.v));
    return html`<div>
      <div class="small muted mb">Universo de propostas efetivas (${U.int(d.scoped.length)}), sem consultas de preço e sem Capex, respeitando o filtro de ano.</div>
      <div class="row dash-status mb">
        <div class="card dash-st total"><div class="small">Propostas</div><b class="num">${U.int(d.scoped.length)}</b></div>
        ${d.statusCards.map(s => html`<div key=${s.st} class="card dash-st click" style=${{ borderLeftColor: STATUS_COR[s.st] || 'var(--navy-2)' }} onClick=${() => drill('Status: ' + s.st, r => em(d.scoped).has(r.id) && r.status === s.st)}>
          <div class="small muted">${s.st}</div><b class="num" style=${{ color: STATUS_COR[s.st] || 'var(--navy)' }}>${U.int(s.n)}</b></div>`)}
      </div>
      <div class="grid g2">
        <${Card} title="Valor por tipo de proposta" sub="Clique para abrir as propostas"><${ListaBarras} itens=${d.porTipo} max=${maxTipo} larg=${150} onClick=${x => drill('Tipo: ' + x.k, r => em(d.scoped).has(r.id) && d.tipoDe(r) === x.k)}/></${Card}>
        <${Card} title="Valor por UF" sub="Top 14"><${ListaBarras} itens=${d.porUF} larg=${40} onClick=${x => drill('UF: ' + x.k, r => em(d.scoped).has(r.id) && r.uf === x.k)}/></${Card}>
      </div>
      <div class="grid g21 mt">
        <${Card} title="Ranking por empresa (quantidade)" sub="Top 15"><${ListaBarras} itens=${d.porEmpresa.map(x => ({ ...x, v: x.n, vv: x.v }))} fmt=${v => U.int(v)} qtd=${false} larg=${180} onClick=${x => drill(x.k, r => em(d.scoped).has(r.id) && r.cliente === x.k)}/></${Card}>
        <${Card} title="Valor por ano" sub="Todos os anos (data de fechamento para ganhas)">
          <${RC.ResponsiveContainer} width="100%" height=${250}><${RC.BarChart} data=${d.porAno} margin=${{ top: 16, right: 6, left: 0, bottom: 0 }}>
            <${RC.CartesianGrid} stroke="#EEF1F4" vertical=${false}/><${RC.XAxis} dataKey="nome" ...${eixo}/><${RC.YAxis} ...${eixo} tickFormatter=${kfmt} width=${56}/><${RC.Tooltip} formatter=${v => [U.brl(v), 'Valor']}/>
            <${RC.Bar} dataKey="v" fill=${G.NAVY} radius=${[3, 3, 0, 0]} maxBarSize=${42} cursor="pointer" onClick=${x => { const a = (x.payload || x).nome; drill('Propostas de ' + a, r => !r.consulta && r.ano === a && R.doUsuario(r.op)); }}/>
          </${RC.BarChart}></${RC.ResponsiveContainer}></${Card}>
      </div>
      <${Card} className="mt" title="Matriz status × tipo (valor)" sub="Onde o dinheiro está · clique numa célula para ver as propostas" pad=${false}>
        <div class="tbl-wrap"><table class="tbl dash-matriz"><thead><tr><th>Status</th>${d.matrizTipos.map(tp => html`<th key=${tp} style=${{ textAlign: 'right' }}>${tp}</th>`)}<th style=${{ textAlign: 'right' }}>Total</th></tr></thead>
          <tbody>${d.matriz.map(r => html`<tr key=${r.st}><td><${Status} s=${r.st}/></td>${d.matrizTipos.map(tp => html`<td key=${tp} class=${'num' + (r.cells[tp] ? ' cel' : ' vazio')} style=${{ textAlign: 'right' }} onClick=${() => r.cells[tp] > 0 && drill(r.st + ' · ' + tp, x => em(d.scoped).has(x.id) && x.status === r.st && d.tipoDe(x) === tp)}>${r.cells[tp] ? U.brlK(r.cells[tp]) : '—'}</td>`)}<td class="num strong" style=${{ textAlign: 'right' }}>${U.brlK(r.tot)}</td></tr>`)}</tbody>
          <tfoot><tr><td class="strong">Total</td>${d.matrizTipos.map(tp => html`<td key=${tp} class="num strong" style=${{ textAlign: 'right' }}>${U.brlK(U.sum(d.matriz, r => r.cells[tp]))}</td>`)}<td class="num strong" style=${{ textAlign: 'right' }}>${U.brlK(U.sum(d.matriz, r => r.tot))}</td></tr></tfoot></table></div>
      </${Card}>
    </div>`;
  }

  function AbaEquipe({ d, ano }) {
    const anoN = ano ? Number(ano) : null;
    const tot = d.ativSemana.reduce((a, x) => ({ inter: a.inter + x.inter, movs: a.movs + x.movs, novas: a.novas + x.novas, agendadas: a.agendadas + x.agendadas }), { inter: 0, movs: 0, novas: 0, agendadas: 0 });
    const ativs = R.reais('atividades').filter(a => R.doUsuario(a, 'responsavelId'));
    const pend = ativs.filter(a => a.status === 'A fazer');
    const atrasFup = pend.filter(a => a.categoria === 'Follow-up' && R.atrasada(a));
    const prox = pend.filter(a => a.data >= U.hoje()).sort((a, b) => U.cmp(a.data + (a.hora || ''), b.data + (b.hora || ''))).slice(0, 8);
    const prosp = R.reais('prospeccoes').filter(p => R.doUsuario(p, 'vendedorIds'));
    const visitas = prosp.filter(p => CRM.prospRealizada && CRM.prospRealizada(p) && (!anoN || U.ano(p.dataRealizada || p.dataPrevista || p.dataAtualizacao) === anoN)).length;
    const cls = R.reais('clientes').filter(c => R.doUsuario(c));
    const novos = cls.filter(c => c.dataCadastro && (!anoN || U.ano(c.dataCadastro) === anoN));
    const novasOps = d.regs.filter(r => !anoN || U.ano(r.dataCriacao) === anoN).length;
    return html`<div>
      <div class="grid g21">
        <${Card} title="Atividades da semana por colaborador" sub=${'Semana de ' + U.data(d.semIni) + ' a ' + U.data(d.t) + ' · interações (atividades feitas), movimentações de etapa, novas propostas e ações agendadas'} pad=${false}>
          ${d.ativSemana.length ? html`<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Colaborador</th><th style=${{ textAlign: 'right' }} title="Atividades concluídas">Inter.</th><th style=${{ textAlign: 'right' }} title="Movimentações de etapa">Mov.</th><th style=${{ textAlign: 'right' }}>Novas</th><th style=${{ textAlign: 'right' }} title="Ações agendadas na semana">Agend.</th><th style=${{ textAlign: 'right' }}>Total</th></tr></thead>
            <tbody>${d.ativSemana.map(r => html`<tr key=${r.id}><td>${r.nome}</td><td class="num" style=${{ textAlign: 'right' }}>${r.inter}</td><td class="num" style=${{ textAlign: 'right' }}>${r.movs}</td><td class="num" style=${{ textAlign: 'right' }}>${r.novas}</td><td class="num" style=${{ textAlign: 'right' }}>${r.agendadas}</td><td class="num strong" style=${{ textAlign: 'right' }}>${r.tot}</td></tr>`)}</tbody>
            <tfoot><tr><td class="strong">Total</td><td class="num strong" style=${{ textAlign: 'right' }}>${tot.inter}</td><td class="num strong" style=${{ textAlign: 'right' }}>${tot.movs}</td><td class="num strong" style=${{ textAlign: 'right' }}>${tot.novas}</td><td class="num strong" style=${{ textAlign: 'right' }}>${tot.agendadas}</td><td></td></tr></tfoot></table></div>`
          : html`<div class="card-b small muted">Nenhuma atividade registrada nesta semana. Interações e movimentações de etapa aparecem aqui conforme a equipe registra no sistema.</div>`}
        </${Card}>
        <${Card} title="Agenda" right=${html`<${Btn} sm v="ghost" icon="calendar" onClick=${() => CRM.irPara('agenda/calendario')}>Abrir</${Btn}>`}>
          <div class="row" style=${{ gap: 18 }}><${Mini} l="Pendentes" v=${pend.length}/><${Mini} l="Follow-ups atrasados" v=${atrasFup.length} cor=${atrasFup.length ? 'var(--red)' : ''}/></div>
          <div class="section-title">Próximos compromissos</div>
          ${prox.length ? prox.map(a => html`<div key=${a.id} class="list-item small" style=${{ cursor: 'pointer', padding: '6px 0' }} onClick=${() => CRM.abrir('atividade', { id: a.id })}><${Badge} c=${a.data === U.hoje() ? 'amber' : 'blue'}>${U.data(a.data).slice(0, 5)}</${Badge}><span class="ellipsis" style=${{ flex: 1 }}>${a.titulo}</span><span class="muted">${R.curtoUsuario(a.responsavelId)}</span></div>`) : html`<div class="small muted">Nenhum compromisso futuro.</div>`}
        </${Card}>
      </div>
      <div class="grid g2 mt">
        <${Card} title="Prioridade de envio" sub="Propostas recebidas ainda não enviadas — ordenadas pelo prazo do cliente" pad=${false}>
          <${UI.Table} rows=${d.aEnviar} pageSize=${12} compact onRow=${x => abrirOp(x.r)} vazio="Nenhuma proposta pendente de envio." cols=${[
            { k: 'i', t: '#', nosort: true, r: x => html`<span class="muted num">${d.aEnviar.indexOf(x) + 1}</span>` },
            { k: 'cli', t: 'Cliente / título', nosort: true, r: x => html`<div><b style=${{ fontWeight: 600 }}>${x.r.cliente}</b><div class="small muted">${x.r.codigo} · ${x.r.etapa}</div></div>` },
            { k: 'prazo', t: 'Prazo', nosort: true, r: x => html`<span class="small" style=${{ color: x.atrasado ? 'var(--red)' : x.dias !== null && x.dias <= 3 ? '#B0722A' : 'var(--muted)' }}>${x.prazo ? (x.atrasado ? 'venceu ' + U.data(x.prazo) : U.data(x.prazo) + ' (' + x.dias + 'd)') : 'sem prazo'}</span>` },
            { k: 'v', t: 'Valor', al: 'r', nosort: true, r: x => html`<b class="num">${U.brlK(x.r.valorFunil)}</b>` }]}/></${Card}>
        <${Card} title="Relacionamento e prospecção" sub=${anoN ? 'No ano de ' + anoN : 'Todos os anos'}>
          <div class="grid g2" style=${{ gap: 10 }}>
            <div class="dash-mini click" onClick=${() => CRM.irPara('clientes/indicadores')}><div class="small muted">Clientes ativos</div><b class="num">${U.int(cls.filter(c => c.status === 'Ativo').length)}</b></div>
            <div class="dash-mini click" onClick=${() => CRM.irPara('clientes/indicadores')}><div class="small muted">Novos clientes</div><b class="num">${U.int(novos.length)}</b></div>
            <div class="dash-mini click" onClick=${() => CRM.irPara('prospeccao/indicadores')}><div class="small muted">Visitas realizadas</div><b class="num">${U.int(visitas)}</b></div>
            <div class="dash-mini click" onClick=${() => CRM.irPara('funil/kanban')}><div class="small muted">Novas oportunidades</div><b class="num">${U.int(novasOps)}</b></div>
          </div>
          <div class="small muted mt">Atividades comerciais concluídas: <b>${U.int(ativs.filter(a => a.status === 'Feito' && (!anoN || U.ano(a.dataConclusao || a.data) === anoN)).length)}</b></div>
        </${Card}>
      </div>
    </div>`;
  }

  /* ---------- Comparativos (R17) ---------- */
  function AbaComparativos({ regsTodos }) {
    const F = UI.useFiltros({ dim: 'ano', ano: '' }, 'dashcomp');
    const { dim, ano } = F.f;
    const anos = U.uniq(regsTodos.map(r => r.ano).filter(Boolean)).sort().reverse();
    const efet = regsTodos.filter(r => !r.consulta && !r.capex && !r.sto && (dim === 'ano' || !ano || r.ano === ano));
    const chave = r => dim === 'ano' ? r.ano : dim === 'vendedor' ? r.vendedor : r.segmento;
    const linhas = Object.entries(U.groupBy(efet, r => chave(r) || '—')).map(([k, l]) => {
      const ab = l.filter(r => r.sit === 'Aberta'), ga = l.filter(r => r.sit === 'Ganha'), pe = l.filter(r => r.sit === 'Perdida');
      const pipe = U.sum(ab, r => r.valorFunil), fech = U.sum(ga, r => r.valConsolidado);
      return { k, n: l.length, ab: ab.length, ga: ga.length, pe: pe.length, wr: ga.length + pe.length ? ga.length / (ga.length + pe.length) * 100 : null, pipe, fech, ticket: ga.length ? fech / ga.length : 0 };
    }).sort((a, b) => dim === 'ano' ? U.cmp(a.k, b.k) : b.fech - a.fech);
    const rot = { ano: 'Ano', vendedor: 'Vendedor', segmento: 'Segmento' }[dim];
    const filtroDe = l => r => em(efet).has(r.id) && (chave(r) || '—') === l.k;
    const graf = linhas.map(l => ({ nome: l.k, Pipeline: l.pipe, Fechado: l.fech }));
    return html`<div>
      <div class="row mb" style=${{ gap: 10 }}><span class="small muted">Comparar por</span><${UI.Seg} value=${dim} onChange=${v => F.set('dim', v)} options=${[{ v: 'ano', l: 'Ano' }, { v: 'vendedor', l: 'Vendedor' }, { v: 'segmento', l: 'Segmento' }]}/>
        ${dim !== 'ano' && html`<${UI.Sel} value=${ano} onChange=${v => F.set('ano', v)} options=${anos} placeholder="Todos os anos" style=${{ width: 150 }}/>`}
        <span class="spacer"></span><span class="small muted">Quadro comparativo: considera todos os vendedores, mesmo com uma "Visão" selecionada.</span></div>
      ${dim === 'ano' && html`<${Card} className="mb" title="Pipeline aberto × fechado por ano">
        <${RC.ResponsiveContainer} width="100%" height=${240}><${RC.BarChart} data=${graf} margin=${{ top: 10, right: 6, left: 0, bottom: 0 }}>
          <${RC.CartesianGrid} stroke="#EEF1F4" vertical=${false}/><${RC.XAxis} dataKey="nome" ...${eixo}/><${RC.YAxis} ...${eixo} tickFormatter=${kfmt} width=${56}/><${RC.Tooltip} formatter=${(v, n) => [U.brl(v), n]}/><${RC.Legend} iconType="circle" iconSize=${8}/>
          <${RC.Bar} dataKey="Pipeline" fill=${G.AZUL} radius=${[3, 3, 0, 0]} maxBarSize=${34}/><${RC.Bar} dataKey="Fechado" fill=${G.VERDE} radius=${[3, 3, 0, 0]} maxBarSize=${34}/>
        </${RC.BarChart}></${RC.ResponsiveContainer}></${Card}>`}
      <div class="grid g2">
        <${Card} title=${'Pipeline aberto por ' + rot.toLowerCase()} sub="Valor em aberto"><${ListaBarras} itens=${linhas.filter(l => l.pipe > 0).sort((a, b) => b.pipe - a.pipe).map(l => ({ k: l.k, v: l.pipe, n: l.ab }))} cor=${G.AZUL} larg=${150} onClick=${x => drill(rot + ': ' + x.k + ' — abertas', r => filtroDe(x)(r) && r.sit === 'Aberta')}/></${Card}>
        <${Card} title=${'Fechado por ' + rot.toLowerCase()} sub="Receita consolidada (ganhas)"><${ListaBarras} itens=${linhas.filter(l => l.fech > 0).sort((a, b) => b.fech - a.fech).map(l => ({ k: l.k, v: l.fech, n: l.ga }))} cor=${G.VERDE} larg=${150} onClick=${x => drill(rot + ': ' + x.k + ' — ganhas', r => filtroDe(x)(r) && r.sit === 'Ganha', r => r.valConsolidado, 'Consolidado')}/></${Card}>
      </div>
      <${Card} className="mt" title=${'Quadro comparativo por ' + rot.toLowerCase()} sub="Propostas, conversão, pipeline e fechado · clique na linha para listar" pad=${false}>
        <${UI.Table} rows=${linhas} pageSize=${30} compact onRow=${l => drill(rot + ': ' + l.k, filtroDe(l))} cols=${[
          { k: 'k', t: rot, r: l => html`<b style=${{ fontWeight: 600 }}>${l.k}</b>` }, { k: 'n', t: 'Propostas', al: 'r' }, { k: 'ab', t: 'Abertas', al: 'r', r: l => html`<span style=${{ color: 'var(--navy-2)' }}>${l.ab}</span>` },
          { k: 'ga', t: 'Ganhas', al: 'r', r: l => html`<span style=${{ color: 'var(--green)' }}>${l.ga}</span>` }, { k: 'pe', t: 'Perdidas', al: 'r', r: l => html`<span style=${{ color: 'var(--red)' }}>${l.pe}</span>` },
          { k: 'wr', t: 'Win rate', al: 'r', r: l => pctTxt(l.wr) }, { k: 'pipe', t: 'Pipeline', al: 'r', r: l => html`<span class="num">${U.brlK(l.pipe)}</span>` },
          { k: 'fech', t: 'Fechado', al: 'r', r: l => html`<b class="num">${U.brlK(l.fech)}</b>` }, { k: 'ticket', t: 'Ticket médio', al: 'r', r: l => html`<span class="num muted">${U.brlK(l.ticket)}</span>` }]}
          footer=${html`<td class="strong">Total</td><td class="num strong" style=${{ textAlign: 'right' }}>${U.int(efet.length)}</td><td></td><td class="num strong" style=${{ textAlign: 'right' }}>${U.sum(linhas, l => l.ga)}</td><td class="num strong" style=${{ textAlign: 'right' }}>${U.sum(linhas, l => l.pe)}</td><td></td><td class="num strong" style=${{ textAlign: 'right' }}>${U.brlK(U.sum(linhas, l => l.pipe))}</td><td class="num strong" style=${{ textAlign: 'right' }}>${U.brlK(U.sum(linhas, l => l.fech))}</td><td></td>`}/></${Card}>
    </div>`;
  }

  /* ================= Página ================= */
  const ABAS = [
    { v: 'geral', l: 'Visão geral' }, { v: 'vendas', l: 'Vendas e projeção' }, { v: 'indicadores', l: 'Indicadores comerciais' },
    { v: 'propostas', l: 'Análise de propostas' }, { v: 'equipe', l: 'Equipe e agenda' }, { v: 'comparativos', l: 'Comparativos' },
  ];
  function Dashboard() {
    DB.useDB();
    const F = UI.useFiltros({ ano: '', aba: 'geral' }, 'dash2');
    const regsTodos = useMemo(() => montarRegistros(), [DB.version]);
    const anos = useMemo(() => U.uniq(regsTodos.map(r => r.ano).filter(Boolean)).sort(), [regsTodos]);
    const d = useMemo(() => calcular(regsTodos, F.f.ano), [regsTodos, F.f.ano, R.vendoComo()]);
    const aba = F.f.aba;
    return html`<div class="dash">
      <div class="dash-head">
        <${Tabs} value=${aba} onChange=${v => F.set('aba', v)} options=${ABAS}/>
      </div>
      <div class="dash-sub">
        <span class="small muted">${R.vendoComo() ? 'Visão: ' + R.nomeUsuario(R.vendoComo()) : 'Visão de gestão (todos os vendedores)'}${aba !== 'comparativos' ? ' · clique nos indicadores para ver a lista de clientes com valor e etapa do funil' : ''}</span>
        <div class="spacer"></div>
        ${aba !== 'comparativos' && html`<div class="row" style=${{ gap: 8, flexWrap: 'nowrap' }}><span class="small muted nowrap" title="Ganhas contam no ano do fechamento; as demais, no ano de criação">Ano</span>
          <${UI.Seg} value=${F.f.ano} onChange=${v => F.set('ano', v)} options=${[{ v: '', l: 'Todos' }].concat(anos.slice(-5).map(a => ({ v: a, l: a })))}/>
          ${anos.length > 5 && html`<${UI.Sel} value=${anos.slice(-5).includes(F.f.ano) ? '' : F.f.ano} onChange=${v => F.set('ano', v)} options=${anos.slice(0, -5)} placeholder="Anteriores" style=${{ width: 110 }}/>`}</div>`}
      </div>
      ${aba === 'geral' && html`<${AbaGeral} d=${d}/>`}
      ${aba === 'vendas' && html`<${AbaVendas} d=${d} ano=${F.f.ano}/>`}
      ${aba === 'indicadores' && html`<${AbaIndicadores} d=${d}/>`}
      ${aba === 'propostas' && html`<${AbaPropostas} d=${d}/>`}
      ${aba === 'equipe' && html`<${AbaEquipe} d=${d} ano=${F.f.ano}/>`}
      ${aba === 'comparativos' && html`<${AbaComparativos} regsTodos=${regsTodos}/>`}
    </div>`;
  }
  CRM.ROTAS['dashboard'] = Dashboard;
})();
