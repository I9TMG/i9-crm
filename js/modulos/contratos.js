/* =========================================================
   CONTRATOS — guarda-chuva (por demanda), vinculados a propostas
   Mesmos números e gráficos da aba "Contratos" do CRM R17.
   ========================================================= */
(function () {
  const { html } = CRM.U; const U = CRM.U, DB = CRM.DB, R = CRM.R, UI = CRM.UI, G = CRM.G;
  const { useState, useMemo } = React;
  const { Field, Inp, Sel, Txt, Btn, Modal, Check, Money, Badge, Icon, Card, Table, Filtros, FSel, FBusca, Status, Kpi, Seg } = UI;

  /* ---------- Consumo (regra do R17) ----------
     R17 (ContratosView): consumido = Σ demandas filhas + Σ demandas legadas.
       · demanda filha "Ganha" (status Aprovada)  → valor consolidado (ou, se vazio, valor fechado);
       · demais demandas filhas (abertas e perdidas) → valor proposto (ou, se vazio, estimativa da oportunidade);
       · demandas legadas (lista "demandas" da proposta-mãe) → valor informado.
     % consumido é limitado a 100%. Difere de R.consumoContrato (que soma só as aprovadas pelo valor aprovado). */
  const valorDemanda = p => {
    if (R.resultado(p) === 'ganha') return U.num(p.valorConsolidado) || U.num(p.valorFechado);
    return R.valorTotal(p) || U.num((DB.get('oportunidades', p.oportunidadeId) || {}).valorEstimado);
  };
  const consumo = ct => {
    const filhas = (R.idx().propostasPorContrato[ct.id] || []).filter(p => !p.arquivada && !p.exemplo && p.id !== ct.propostaOrigemId)
      .sort((a, b) => U.cmp(b.dataPedido || b.dataDecisao || b.dataEntrada || '', a.dataPedido || a.dataDecisao || a.dataEntrada || ''));
    const legado = ct.demandasLegado || [];
    const consFilhas = U.sum(filhas, valorDemanda), consLegado = U.sum(legado, d => U.num(d.valor));
    const teto = U.num(ct.teto), consumido = consFilhas + consLegado, saldo = teto - consumido;
    const pct = teto ? Math.min(1, consumido / teto) : 0;
    const h = U.hoje(); const vencido = !!(ct.vigenciaFim && ct.vigenciaFim < h);
    const diasRest = ct.vigenciaFim ? U.dias(h, ct.vigenciaFim) : null;
    return { demandas: filhas, filhas, legado, consFilhas, consLegado, consumido, teto, saldo, pct, vencido, diasRest, nDemandas: filhas.length + legado.length };
  };
  CRM.consumoContratoR17 = consumo;
  CRM.valorDemandaContrato = valorDemanda;
  const corPct = p => p >= .9 ? 'var(--red)' : p >= .7 ? 'var(--amber)' : 'var(--orange)';
  const nomeCt = c => R.nomeCliente(c.clienteId) || c.descricao || c.numero || '—';

  const filtrar = f => R.reais('contratos').filter(c => {
    const sit = R.situacaoContrato(c); const h = U.hoje();
    return (!f.cli || c.clienteId === f.cli) && (!f.resp || c.vendedorId === f.resp) && (!f.sit || sit === f.sit) && (!f.cat || c.categoriaId === f.cat) && R.doUsuario(c)
      && (!f.q || U.normTxt([c.numero, c.descricao, R.nomeCliente(c.clienteId)].join(' ')).includes(U.normTxt(f.q)))
      && (!f.venc || (f.venc === 'vencidos' ? sit === 'Vencido' : c.vigenciaFim && c.vigenciaFim >= h && c.vigenciaFim <= U.addDias(h, Number(f.venc))));
  });

  /** Totais e alertas na mesma conta do R17 (todos os contratos do recorte). */
  const resumo = cts => {
    const k = cts.map(c => ({ c, k: consumo(c) })).sort((a, b) => b.k.teto - a.k.teto);
    const teto = U.sum(k, x => x.k.teto), cons = U.sum(k, x => x.k.consumido);
    const esgotando = k.filter(x => x.k.pct >= .8 && x.k.saldo > 0), vencSaldo = k.filter(x => x.k.vencido && x.k.saldo > 0);
    return { k, teto, cons, saldo: teto - cons, pct: U.div(cons, teto), esgotando, vencSaldo };
  };

  const KpisContratos = ({ r }) => html`<div class="grid g4 ct-kpis">
    <${Kpi} icon="contract" label="Contratos ativos" value=${U.int(r.k.length)} foot=${r.k.filter(x => R.situacaoContrato(x.c) === 'Vigente').length + ' vigente(s) · ' + r.k.filter(x => x.k.vencido).length + ' vencido(s)'}/>
    <${Kpi} label="Teto total" value=${U.brlK(r.teto)} small foot="soma dos tetos contratados"/>
    <${Kpi} label="Consumido" value=${html`<span style=${{ color: 'var(--orange)' }}>${U.brlK(r.cons)}</span>`} small accent foot=${U.pct(r.pct, 0) + ' do teto total'}/>
    <${Kpi} label="Saldo disponível" value=${html`<span style=${{ color: r.saldo < 0 ? 'var(--red)' : 'var(--green)' }}>${U.brlK(r.saldo)}</span>`} small foot=${r.saldo < 0 ? 'consumo acima do teto' : 'teto − consumido'}/>
  </div>`;

  const AlertaContratos = ({ r }) => (r.esgotando.length || r.vencSaldo.length) ? html`<div class="ct-alerta">
    <span class="ct-alerta-t"><${Icon} n="alert" s=${15}/>Atenção</span>
    ${r.esgotando.length > 0 && html`<span>${r.esgotando.length} contrato(s) com ≥80% do teto consumido</span>`}
    ${r.vencSaldo.length > 0 && html`<span>${r.vencSaldo.length} contrato(s) vencido(s) ainda com saldo</span>`}
  </div>` : null;

  const GraficoConsumo = ({ r }) => {
    const dados = r.k.slice(0, 12).map(x => ({ nome: nomeCt(x.c).slice(0, 22) + ' · ' + (x.c.numero || ''), id: x.c.id, consumido: x.k.consumido, saldo: Math.max(0, x.k.saldo) }));
    return html`<${Card} title="Consumo por contrato" sub="Laranja = consumido · cinza = saldo · 12 maiores tetos · clique para abrir">
      <${G.Barras} horizontal empilhado data=${dados} series=${[{ k: 'consumido', l: 'Consumido', cor: G.ORANGE }, { k: 'saldo', l: 'Saldo', cor: G.CINZA }]} fmt="brl" legenda larguraEixo=${190}
        h=${Math.max(170, dados.length * 38 + 60)} onClick=${d => CRM.abrir('contrato', { id: d.id })}/></${Card}>`;
  };

  /** Cartão de contrato (mesmas informações do R17). */
  const CartaoContrato = ({ c, k }) => {
    const sit = R.situacaoContrato(c);
    return html`<div class=${'ct-card' + (k.vencido && k.saldo > 0 ? ' alerta' : '')} onClick=${() => CRM.abrir('contrato', { id: c.id })}>
      <div class="ct-card-h">
        <b class="ct-cli">${R.nomeCliente(c.clienteId) || '—'}</b><span class="num small muted">${c.numero}</span><span class="small muted ellipsis ct-desc" title=${c.descricao}>${c.descricao}</span>
        ${(c.vigenciaInicio || c.vigenciaFim) ? html`<${Badge} c=${k.vencido ? 'red' : 'navy'}>vigência ${c.vigenciaInicio ? U.data(c.vigenciaInicio) : '—'} a ${c.vigenciaFim ? U.data(c.vigenciaFim) : '—'}</${Badge}>` : html`<${Badge}>vigência não informada</${Badge}>`}
        ${k.vencido ? html`<${Badge} c="red">Vencido</${Badge}>` : k.diasRest !== null ? html`<${Badge} c=${k.diasRest <= 30 ? 'amber' : 'green'}>${k.diasRest}d restantes</${Badge}>` : null}
        ${sit === 'Encerrado' && html`<${Status} s=${sit}/>`}
        <span class="ct-ndem num">${k.nDemandas} demanda(s)</span>
      </div>
      <div class="ct-nums">
        <span>Teto <b class="num">${U.brl(k.teto)}</b></span>
        <span>Consumido <b class="num" style=${{ color: 'var(--orange)' }}>${U.brl(k.consumido)}</b> <span class="muted">(${U.pct(k.pct, 0)})</span></span>
        <span>Saldo <b class="num" style=${{ color: k.saldo < 0 ? 'var(--red)' : 'var(--green)' }}>${U.brl(k.saldo)}</b></span>
        ${R.curtoUsuario(c.vendedorId) && html`<span class="muted">Responsável ${R.curtoUsuario(c.vendedorId)}</span>`}
      </div>
      <div class="ct-barra"><i style=${{ width: (k.pct * 100) + '%', background: corPct(k.pct) }}></i></div>
      ${(k.filhas.length > 0 || k.legado.length > 0) && html`<div class="ct-dem" onClick=${e => e.stopPropagation()}>
        <div class="ct-dem-t">Demandas vinculadas (propostas)</div>
        <table><tbody>
          ${k.filhas.map(p => html`<tr key=${p.id} onClick=${() => CRM.abrir('propostaDetalhe', { id: p.id })}>
            <td class="num muted">${p.codigo}</td><td>${p.descricao}</td><td class="muted">${R.localSede(p.sedeId) || '—'}</td>
            <td><${Status} s=${p.status}/></td><td class="num right-t strong">${U.brlK(valorDemanda(p))}</td></tr>`)}
          ${k.legado.map((d, i) => html`<tr key=${'l' + i} class="leg"><td class="num muted">${d.codigo || d.numero || '—'}</td><td>${d.descricao || d.titulo || 'Demanda registrada no CRM anterior'}</td><td class="muted">${d.data ? U.data(d.data) : '—'}</td><td><${Badge}>Legado</${Badge}></td><td class="num right-t strong">${U.brlK(d.valor)}</td></tr>`)}
        </tbody></table></div>`}
    </div>`;
  };

  function ContratosLista() {
    DB.useDB();
    const { f, set, limpar, ativos } = UI.useFiltros({ q: '', cli: '', resp: '', sit: '', venc: '', cat: '' }, 'contratos');
    const [modo, setModo] = useState(() => sessionStorage.getItem('ct:modo') || 'cartoes');
    const trocaModo = v => { setModo(v); sessionStorage.setItem('ct:modo', v); };
    const rows = useMemo(() => filtrar(f), [DB.version, f]);
    const r = useMemo(() => resumo(rows), [rows]);
    const cols = [
      { k: 'numero', t: 'Contrato', r: c => html`<span class="num strong">${c.numero}</span>` }, { k: 'cli', t: 'Cliente', v: c => R.nomeCliente(c.clienteId), r: c => R.nomeCliente(c.clienteId) },
      { k: 'descricao', t: 'Descrição', r: c => html`<span class="ellipsis" style=${{ maxWidth: 220, display: 'inline-block' }}>${c.descricao}</span>` }, { k: 'cat', t: 'Categoria', v: c => R.nomeLista(c.categoriaId), r: c => html`<span class="small">${R.nomeLista(c.categoriaId)}</span>` },
      { k: 'prop', t: 'Proposta de origem', v: c => (DB.get('propostas', c.propostaOrigemId) || {}).codigo, r: c => { const p = DB.get('propostas', c.propostaOrigemId); return p ? html`<a href="#" onClick=${e => { e.preventDefault(); CRM.abrir('propostaDetalhe', { id: p.id }); }}>${p.codigo}</a>` : '—'; } },
      { k: 'vig', t: 'Vigência', v: c => c.vigenciaFim, r: c => html`<span class="small">${U.data(c.vigenciaInicio) || '—'} a ${U.data(c.vigenciaFim) || '—'}</span>` },
      { k: 'dias', t: 'Prazo', v: c => consumo(c).diasRest, r: c => { const k = consumo(c); return k.vencido ? html`<${Badge} c="red">Vencido</${Badge}>` : k.diasRest !== null ? html`<${Badge} c=${k.diasRest <= 30 ? 'amber' : 'green'}>${k.diasRest}d</${Badge}>` : html`<span class="muted">—</span>`; } },
      { k: 'ndem', t: 'Demandas', al: 'r', v: c => consumo(c).nDemandas, r: c => consumo(c).nDemandas },
      { k: 'teto', t: 'Teto', al: 'r', v: c => U.num(c.teto), r: c => U.brlK(c.teto) },
      { k: 'cons', t: 'Consumido', al: 'r', v: c => consumo(c).consumido, r: c => U.brlK(consumo(c).consumido) },
      { k: 'saldo', t: 'Saldo', al: 'r', v: c => consumo(c).saldo, r: c => html`<span class=${consumo(c).saldo < 0 ? 'delta-down' : ''}>${U.brlK(consumo(c).saldo)}</span>` },
      { k: 'pct', t: '% consumido', v: c => consumo(c).pct, r: c => { const p = consumo(c).pct; return html`<div style=${{ minWidth: 110 }}><div class="small num">${U.pct(p, 0)}</div><${UI.Bar} v=${p} cor=${corPct(p)}/></div>`; } },
      { k: 'resp', t: 'Responsável', r: c => R.curtoUsuario(c.vendedorId) }, { k: 'sit', t: 'Situação', v: R.situacaoContrato, r: c => html`<${Status} s=${R.situacaoContrato(c)}/>` },
    ];
    const exportar = () => U.exportarExcel('Contratos_' + U.hoje() + '.xlsx', [{ nome: 'Contratos', linhas: rows, colunas: [{ t: 'Contrato', v: c => c.numero }, { t: 'Cliente', v: c => R.nomeCliente(c.clienteId) }, { t: 'Descrição', v: c => c.descricao }, { t: 'Categoria', v: c => R.nomeLista(c.categoriaId) }, { t: 'Proposta de origem', v: c => (DB.get('propostas', c.propostaOrigemId) || {}).codigo }, { t: 'Início', v: c => c.vigenciaInicio }, { t: 'Término', v: c => c.vigenciaFim }, { t: 'Dias restantes', v: c => consumo(c).diasRest }, { t: 'Demandas', v: c => consumo(c).nDemandas }, { t: 'Teto (R$)', v: c => c.teto }, { t: 'Consumido (R$)', v: c => consumo(c).consumido }, { t: 'Saldo (R$)', v: c => consumo(c).saldo }, { t: '% consumido', v: c => consumo(c).pct }, { t: 'Responsável', v: c => R.nomeUsuario(c.vendedorId) }, { t: 'Situação', v: R.situacaoContrato }, { t: 'OC do cliente', v: c => c.ocCliente }] },
      { nome: 'Demandas', linhas: rows.flatMap(c => consumo(c).filhas), colunas: [{ t: 'Contrato', v: p => (DB.get('contratos', p.contratoId) || {}).numero }, { t: 'Proposta', v: p => p.codigo }, { t: 'Descrição', v: p => p.descricao }, { t: 'Status', v: p => p.status }, { t: 'Valor proposto', v: R.valorTotal }, { t: 'Valor consolidado', v: p => p.valorConsolidado }, { t: 'Valor fechado', v: p => p.valorFechado }, { t: 'Valor debitado do teto', v: valorDemanda }] }]);
    return html`<div>
      <div class="ct-titulo"><span class="ct-traco"></span><h2>Contratos por demanda</h2><span class="small muted">guarda-chuva · cada demanda é uma proposta vinculada que debita o teto do contrato</span></div>
      <${Filtros} ativos=${ativos} limpar=${limpar} right=${html`<${Btn} icon="download" onClick=${exportar}>Excel</${Btn}><${Btn} v="primary" icon="plus" onClick=${() => CRM.abrir('contrato', {})}>Novo contrato</${Btn}>`}>
        <${FBusca} value=${f.q} onChange=${v => set('q', v)} placeholder="Número, descrição ou cliente"/>
        <${Field} label="Cliente" className="wide"><${UI.ClienteSelect} value=${f.cli} onChange=${v => set('cli', v)} inativos=${true}/></${Field}>
        <${FSel} label="Responsável" value=${f.resp} onChange=${v => set('resp', v)} options=${R.optsUsuarios()}/>
        <${FSel} label="Situação" value=${f.sit} onChange=${v => set('sit', v)} options=${['Vigente', 'A iniciar', 'Vencido', 'Encerrado']}/>
        <${FSel} label="Vencimento" value=${f.venc} onChange=${v => set('venc', v)} options=${[{ v: '30', l: 'Vence em 30 dias' }, { v: '60', l: 'Vence em 60 dias' }, { v: '90', l: 'Vence em 90 dias' }, { v: 'vencidos', l: 'Vencidos' }]}/>
        <${FSel} label="Categoria" value=${f.cat} onChange=${v => set('cat', v)} options=${R.opts('categoriaContrato')}/>
      </${Filtros}>
      ${rows.length === 0 ? html`<${Card}><${UI.Empty} icon="contract" title="Nenhum contrato por demanda">Para criar, use "Novo contrato" ou o botão "Gerar contrato" no detalhe de uma proposta aprovada. Depois, em cada nova proposta de execução, selecione o contrato no campo "Demanda de contrato guarda-chuva": o consumo aparece aqui.</${UI.Empty}></${Card}>` : html`
        <${KpisContratos} r=${r}/>
        <${AlertaContratos} r=${r}/>
        <div class="mt"><${GraficoConsumo} r=${r}/></div>
        <div class="row mt mb"><b>${rows.length} contrato(s)</b><span class="small muted">ordenados pelo maior teto · clique para abrir</span><div class="spacer"></div>
          <${Seg} value=${modo} onChange=${trocaModo} options=${[{ v: 'cartoes', l: 'Cartões' }, { v: 'tabela', l: 'Tabela' }]}/></div>
        ${modo === 'cartoes' ? html`<div class="ct-lista">${r.k.map(x => html`<${CartaoContrato} key=${x.c.id} c=${x.c} k=${x.k}/>`)}</div>`
          : html`<${Card} pad=${false}><${Table} rows=${rows} cols=${cols} sortInicial=${{ k: 'teto', d: 'desc' }} onRow=${c => CRM.abrir('contrato', { id: c.id })}/></${Card}>`}`}
    </div>`;
  }

  function Contrato({ id, inicial, onClose }) {
    DB.useDB();
    const orig = id ? DB.get('contratos', id) : null;
    const [f, setF] = useState(() => orig ? { ...orig } : { numero: '', descricao: '', clienteId: '', sedeId: '', propostaOrigemId: '', categoriaId: R.lista('categoriaContrato')[0] ? R.lista('categoriaContrato')[0].id : '', vigenciaInicio: U.hoje(), vigenciaFim: '', teto: null, ocCliente: '', vendedorId: R.vendoComo() || '', encerrado: false, observacoes: '', ...(inicial || {}) });
    const [err, setErr] = useState({}); const [vinc, setVinc] = useState('');
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const cons = orig ? consumo(orig) : { demandas: [], filhas: [], legado: [], consumido: 0, teto: U.num(f.teto), saldo: U.num(f.teto), pct: 0, nDemandas: 0, diasRest: null, vencido: false };
    const propsCli = f.clienteId ? (R.idx().propostasPorCliente[f.clienteId] || []).filter(p => !p.arquivada && p.categoria === 'Comercial') : [];
    const salvar = () => {
      const e = {};
      if (!f.clienteId) e.clienteId = 'Obrigatório'; if (!(f.numero || '').trim()) e.numero = 'Obrigatório'; if (!f.teto) e.teto = 'Informe o teto';
      if (f.vigenciaFim && f.vigenciaInicio && f.vigenciaFim < f.vigenciaInicio) e.vigenciaFim = 'Término anterior ao início';
      if (DB.all('contratos').some(c => c.id !== id && (c.numero || '').toUpperCase() === (f.numero || '').trim().toUpperCase())) e.numero = 'Número já utilizado';
      setErr(e); if (Object.keys(e).length) { UI.toast('Verifique os campos.', 'err'); return; }
      DB.save('contratos', { ...f, numero: f.numero.trim() }, { resumo: (orig ? 'Contrato alterado ' : 'Contrato incluído ') + f.numero }); UI.toast('Contrato salvo.', 'ok'); onClose();
    };
    const vincular = () => { const p = DB.get('propostas', vinc); if (!p) return; DB.save('propostas', { ...p, contratoId: id, historico: (p.historico || []).concat({ data: U.agora(), usuario: DB.usuarioAtual(), acao: 'Vinculada ao contrato ' + f.numero }) }, { resumo: 'Demanda vinculada ao contrato ' + f.numero }); setVinc(''); UI.toast('Proposta vinculada como demanda.', 'ok'); };
    const desvincular = async p => { if (await UI.confirmar(`Desvincular a proposta ${p.codigo} deste contrato?`)) DB.save('propostas', { ...p, contratoId: '' }, { resumo: 'Demanda desvinculada' }); };
    const excluir = async () => { if (cons.filhas.length) return UI.toast('Desvincule as demandas antes de excluir.', 'err'); if (await UI.confirmar('Excluir este contrato?', { perigo: true, ok: 'Excluir' })) { DB.remove('contratos', id, { resumo: 'Contrato excluído ' + f.numero }); UI.toast('Contrato excluído.', 'ok'); onClose(); } };
    return html`<${Modal} size="lg" icon="contract" title=${orig ? 'Contrato ' + orig.numero : 'Novo contrato'} sub=${orig ? R.nomeCliente(orig.clienteId) + ' · ' + R.situacaoContrato(orig) : 'Contrato guarda-chuva (por demanda)'} onClose=${onClose}
      footer=${html`${orig && html`<${Btn} v="danger" icon="trash" onClick=${excluir}>Excluir</${Btn}>`}<div class="spacer"></div>${orig && html`<${Btn} icon="plus" onClick=${() => CRM.abrir('propostaForm', { inicial: { clienteId: f.clienteId, sedeId: f.sedeId, contratoId: id, vendedorId: f.vendedorId, descricao: 'Demanda — contrato ' + f.numero } })}>Nova demanda (proposta)</${Btn}>`}
        <${Btn} onClick=${onClose}>Cancelar</${Btn}><${Btn} v="primary" icon="check" onClick=${salvar}>Salvar</${Btn}>`}>
      ${orig && html`<div class="grid g4 mb"><${Kpi} label="Teto" value=${U.brlK(cons.teto)} small/><${Kpi} label="Consumido" value=${U.brlK(cons.consumido)} small foot=${cons.nDemandas + ' demanda(s)'}/><${Kpi} label="Saldo" value=${html`<span style=${{ color: cons.saldo < 0 ? 'var(--red)' : 'var(--green)' }}>${U.brlK(cons.saldo)}</span>`} small accent/><${Kpi} label="% consumido" value=${U.pct(cons.pct, 0)} small foot=${cons.pct >= .8 ? '⚠ ≥ 80% do teto' : cons.vencido ? 'contrato vencido' : cons.diasRest !== null ? cons.diasRest + ' dias restantes' : ''}/></div>
        <div class="ct-barra mb"><i style=${{ width: (cons.pct * 100) + '%', background: corPct(cons.pct) }}></i></div>
        ${cons.saldo < 0 && html`<div class="notice err mb"><${Icon} n="alert" s=${15}/>As demandas excederam o teto do contrato.</div>`}
        ${cons.vencido && cons.saldo > 0 && html`<div class="notice warn mb"><${Icon} n="alert" s=${15}/>Contrato vencido ainda com saldo de ${U.brl(cons.saldo)}.</div>`}`}
      <div class="form-section"><h4>Contrato</h4><div class="form-grid">
        <${Field} c="8" label="Cliente" req err=${err.clienteId}><${UI.ClienteSelect} value=${f.clienteId} onChange=${v => setF(x => ({ ...x, clienteId: v, sedeId: ((R.idx().sedesPorCliente[v] || [])[0] || {}).id || '' }))} err=${err.clienteId}/></${Field}>
        <${Field} c="4" label="Número do contrato" req err=${err.numero}><${Inp} value=${f.numero} onChange=${v => set('numero', v)} err=${err.numero}/></${Field}>
        <${Field} c="8" label="Descrição"><${Inp} value=${f.descricao} onChange=${v => set('descricao', v)}/></${Field}>
        <${Field} c="4" label="Categoria"><${Sel} value=${f.categoriaId} onChange=${v => set('categoriaId', v)} options=${R.opts('categoriaContrato', f.categoriaId)} vazio=${false}/></${Field}>
        <${Field} c="6" label="Proposta de origem"><${Sel} value=${f.propostaOrigemId} onChange=${v => { const p = DB.get('propostas', v); setF(x => ({ ...x, propostaOrigemId: v, teto: x.teto || (p ? R.valorAprovado(p) || R.valorTotal(p) : null) })); }} options=${propsCli.map(p => ({ v: p.id, l: p.codigo + ' — ' + p.descricao }))} placeholder=${f.clienteId ? 'Selecione…' : 'Selecione o cliente'}/></${Field}>
        <${Field} c="3" label="Teto do contrato (R$)" req err=${err.teto}><${Money} value=${f.teto} onChange=${v => set('teto', v)} err=${err.teto}/></${Field}>
        <${Field} c="3" label="Nº OC / contrato do cliente"><${Inp} value=${f.ocCliente} onChange=${v => set('ocCliente', v)}/></${Field}>
        <${Field} c="3" label="Vigência — início"><${Inp} type="date" value=${f.vigenciaInicio} onChange=${v => set('vigenciaInicio', v)}/></${Field}>
        <${Field} c="3" label="Vigência — término" err=${err.vigenciaFim}><${Inp} type="date" value=${f.vigenciaFim} onChange=${v => set('vigenciaFim', v)} err=${err.vigenciaFim}/></${Field}>
        <${Field} c="3" label="Responsável"><${Sel} value=${f.vendedorId} onChange=${v => set('vendedorId', v)} options=${R.optsUsuarios(f.vendedorId)}/></${Field}>
        <div class="field c3" style=${{ justifyContent: 'flex-end' }}><${Check} checked=${f.encerrado} onChange=${v => set('encerrado', v)} label="Contrato encerrado"/></div>
        <${Field} c="12" label="Observações"><${Txt} value=${f.observacoes} onChange=${v => set('observacoes', v)} rows=${2}/></${Field}>
      </div></div>
      ${orig && html`<${Card} title=${'Demandas vinculadas (' + cons.nDemandas + ')'} sub="Aprovadas debitam o valor consolidado/fechado; as demais, o valor proposto (regra do R17)" pad=${false}
        right=${html`<${Sel} value=${vinc} onChange=${setVinc} options=${propsCli.filter(p => !p.contratoId && p.id !== f.propostaOrigemId).map(p => ({ v: p.id, l: p.codigo + ' — ' + p.descricao }))} placeholder="Vincular proposta existente…" style=${{ width: 280 }}/><${Btn} sm disabled=${!vinc} onClick=${vincular}>Vincular</${Btn}>`}>
        <${Table} rows=${cons.filhas} pageSize=${20} onRow=${p => CRM.abrir('propostaDetalhe', { id: p.id })} vazio="Nenhuma demanda vinculada." cols=${[{ k: 'codigo', t: 'Proposta' }, { k: 'dataEntrada', t: 'Entrada', r: p => U.data(p.dataEntrada) }, { k: 'descricao', t: 'Descrição' }, { k: 'local', t: 'Unidade', v: p => R.localSede(p.sedeId), r: p => html`<span class="small muted">${R.localSede(p.sedeId) || '—'}</span>` }, { k: 'status', t: 'Status', r: p => html`<${Status} s=${p.status}/>` }, { k: 'valor', t: 'Valor proposto', al: 'r', v: R.valorTotal, r: p => U.brl(R.valorTotal(p)) }, { k: 'deb', t: 'Debitado do teto', al: 'r', v: valorDemanda, r: p => html`<b>${U.brl(valorDemanda(p))}</b>` }, { k: 'acoes', t: '', nosort: true, r: p => html`<${Btn} sm v="ghost" icon="x" title="Desvincular" onClick=${() => desvincular(p)}/>` }]}/>
        ${cons.legado.length > 0 && html`<div class="card-b"><div class="small strong mb">Demandas registradas no CRM anterior (legado)</div>
          ${cons.legado.map((d, i) => html`<div key=${i} class="list-item small"><span class="num muted">${d.codigo || d.numero || '—'}</span><span style=${{ flex: 1 }}>${d.descricao || d.titulo || 'Demanda'}</span><span class="muted">${d.data ? U.data(d.data) : ''}</span><b class="num">${U.brl(d.valor)}</b></div>`)}</div>`}
      </${Card}>`}
    </${Modal}>`;
  }
  CRM.MODAIS.contrato = Contrato;

  function ContratosIndicadores() {
    DB.useDB();
    const cts = R.reais('contratos').filter(c => R.doUsuario(c)); const h = U.hoje();
    const r = useMemo(() => resumo(cts), [DB.version]);
    const vencendo = r.k.filter(x => !x.k.vencido && x.c.vigenciaFim && x.c.vigenciaFim <= U.addDias(h, 90));
    const atencao = vencendo.concat(r.esgotando, r.vencSaldo).filter((x, i, a) => a.indexOf(x) === i);
    const porSit = ['Vigente', 'A iniciar', 'Vencido', 'Encerrado'].map(s => { const l = r.k.filter(x => R.situacaoContrato(x.c) === s); return { nome: s, valor: U.sum(l, x => x.k.teto), qtd: l.length, cor: { Vigente: G.VERDE, 'A iniciar': G.AZUL, Vencido: G.VERMELHO, Encerrado: '#B8C4CC' }[s] }; });
    const demTot = U.sum(r.k, x => x.k.nDemandas);
    if (!cts.length) return html`<${Card}><${UI.Empty} icon="contract" title="Nenhum contrato por demanda">Marque uma proposta aprovada como contrato ("Gerar contrato") e vincule as demandas para acompanhar o consumo.</${UI.Empty}></${Card}>`;
    return html`<div>
      <div class="ct-titulo"><span class="ct-traco"></span><h2>Indicadores de contratos</h2><span class="small muted">teto, consumo e saldo de todos os contratos guarda-chuva</span></div>
      <${KpisContratos} r=${r}/>
      <${AlertaContratos} r=${r}/>
      <div class="grid g21 mt">
        <${GraficoConsumo} r=${r}/>
        <div class="col" style=${{ gap: 14 }}>
          <${Card} title="Teto por situação" sub="Quantidade e valor contratado">
            ${porSit.map(s => html`<div key=${s.nome} class="ct-sit"><span class="dot" style=${{ background: s.cor }}></span><span class="ct-sit-n">${s.nome}</span><span class="small muted">${s.qtd} contrato(s)</span><b class="num">${U.brlK(s.valor)}</b>
              <div class="ct-sit-bar"><${UI.Bar} v=${U.div(s.valor, r.teto)} cor=${s.cor}/></div></div>`)}</${Card}>
          <${Card} title="Demandas" sub="Propostas vinculadas e demandas legadas">
            <div class="ct-mini"><div><span class="lbl">Demandas</span><b class="num">${U.int(demTot)}</b></div><div><span class="lbl">Ticket médio por demanda</span><b class="num">${U.brlK(U.div(r.cons, demTot))}</b></div></div></${Card}>
        </div>
      </div>
      <div class="grid g2 mt">
        <${Card} title="Atenção" sub="Vencimento em 90 dias, consumo ≥ 80% e vencidos com saldo">
          ${atencao.map(x => html`<div key=${x.c.id} class="list-item" style=${{ cursor: 'pointer' }} onClick=${() => CRM.abrir('contrato', { id: x.c.id })}><${Icon} n="alert" s=${15} c="var(--orange)"/><div style=${{ flex: 1 }}><b>${x.c.numero}</b> — ${R.nomeCliente(x.c.clienteId)}<div class="small muted">Término ${U.data(x.c.vigenciaFim) || '—'} · consumido ${U.pct(x.k.pct, 0)} · saldo ${U.brlK(x.k.saldo)}</div></div><${Status} s=${R.situacaoContrato(x.c)}/></div>`)}
          ${!atencao.length && html`<div class="small muted">Nenhum alerta.</div>`}</${Card}>
        <${Card} title="Consumo por contrato" sub="Teto, consumido, saldo e prazo" pad=${false}>
          <${Table} rows=${r.k.map(x => ({ id: x.c.id, c: x.c, ...x.k }))} pageSize=${20} onRow=${x => CRM.abrir('contrato', { id: x.id })} sortInicial=${{ k: 'teto', d: 'desc' }} cols=${[
            { k: 'nome', t: 'Contrato', v: x => nomeCt(x.c), r: x => html`<div><b>${nomeCt(x.c)}</b><div class="small muted num">${x.c.numero}</div></div>` },
            { k: 'teto', t: 'Teto', al: 'r', r: x => U.brlK(x.teto) }, { k: 'consumido', t: 'Consumido', al: 'r', r: x => U.brlK(x.consumido) },
            { k: 'saldo', t: 'Saldo', al: 'r', r: x => html`<span style=${{ color: x.saldo < 0 ? 'var(--red)' : 'var(--green)' }}>${U.brlK(x.saldo)}</span>` },
            { k: 'pct', t: '%', r: x => html`<div style=${{ minWidth: 80 }}><div class="small num">${U.pct(x.pct, 0)}</div><${UI.Bar} v=${x.pct} cor=${corPct(x.pct)}/></div>` },
            { k: 'diasRest', t: 'Prazo', r: x => x.vencido ? html`<${Badge} c="red">Vencido</${Badge}>` : x.diasRest !== null ? html`<${Badge} c=${x.diasRest <= 30 ? 'amber' : 'green'}>${x.diasRest}d</${Badge}>` : html`<span class="muted">—</span>` }]}/></${Card}>
      </div></div>`;
  }

  // Contratos fica numa aba única (sem subpastas); os indicadores gerais estão no Dashboard.
  Object.assign(CRM.ROTAS, { 'contratos/lista': ContratosLista });
  CRM.ContratosIndicadores = ContratosIndicadores;
})();
