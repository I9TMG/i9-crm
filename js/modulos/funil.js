/* =========================================================
   FUNIL DE VENDAS — Kanban de oportunidades, janela da
   oportunidade e indicadores do funil
   (paridade com o Funil / OppModal do CRM R17)
   ========================================================= */
(function () {
  const { html } = CRM.U; const U = CRM.U, DB = CRM.DB, R = CRM.R, UI = CRM.UI, G = CRM.G;
  const { useState, useMemo } = React;
  const { Field, Inp, Sel, Txt, Btn, Modal, Check, Badge, Icon, Card, Table, FSel, FBusca, Status, Kpi, Seg, Money, Tabs } = UI;

  /* =========================================================
     Auxiliares (dados da oportunidade + proposta vinculada)
     ========================================================= */
  const CONSULTA = 'Consulta de preço';
  const propsOp = o => (R.idx().propostasPorOp[o.id] || []).filter(p => !p.arquivada);
  /** Proposta que representa a oportunidade: a aprovada; senão a mais recente. */
  const propPrincipal = o => {
    const ps = propsOp(o); if (!ps.length) return null;
    return ps.find(p => R.resultado(p) === 'ganha') || ps.slice().sort((a, b) => U.cmp(b.dataEntrada || '', a.dataEntrada || ''))[0];
  };
  const ehCapex = o => { const p = propPrincipal(o); return !!p && p.categoria === 'CAPEX'; };
  const stosOp = o => {
    const out = (R.idx().stosPorOp[o.id] || []).slice(); const ids = new Set(out.map(s => s.id));
    propsOp(o).forEach(p => { if (p.stoId && !ids.has(p.stoId)) { const s = DB.get('stos', p.stoId); if (s) { ids.add(s.id); out.push(s); } } });
    return out;
  };
  const stoPrincipal = o => {
    const l = stosOp(o).filter(s => s.situacao !== 'Cancelada'); if (!l.length) return null;
    const p = propPrincipal(o); return (p && l.find(s => s.id === p.stoId)) || l[l.length - 1];
  };
  // Regra ISO 9001 do R17 (usa a de sto.js quando disponível)
  const temTipo = (s, nome) => (s.tipos || []).includes(R.idLista('produto', nome));
  const faltaNaSto = s => {
    if (R.stoFaltando) return R.stoFaltando(s);
    const m = []; if (!s.atividade) m.push('atividade'); if (!(s.tipos || []).length) m.push('tipo de orçamento');
    if (temTipo(s, 'Fabricação') && !(s.equipamentos || []).length) m.push('equipamentos (fabricação)');
    if (temTipo(s, 'Projeto') && !(s.projeto || {}).tipoId) m.push('tipo de projeto');
    const c = s.condicoes || {}; if (!(c.financeira || c.fabril || c.qualidade || c.legal)) m.push('condições de atender');
    if (!(s.revisoes || []).length) m.push('revisão'); return m;
  };
  const stoFaltando = o => { const s = stoPrincipal(o); return s ? faltaNaSto(s).map(x => 'STO: ' + x) : ['STO não cadastrada']; };
  const localOp = o => {
    const s = R.sede(o.sedeId), c = R.cliente(o.clienteId);
    const uf = ((s && s.uf) || (c && c.uf) || '').toUpperCase();
    return { cidade: (s && s.cidade) || (c && c.cidade) || '', uf, regiao: U.regiao(uf) };
  };
  /** Ano contábil (R17): ano do fechamento para ganhas; senão, ano de criação. */
  const anoContabil = o => {
    const p = propPrincipal(o);
    if (R.situacaoOp(o) === 'Ganha' && p && p.dataPedido) return U.ano(p.dataPedido);
    return U.ano((o.criadoEm || '').slice(0, 10)) || (p ? R.anoProposta(p) : null);
  };
  const diasNaEtapa = op => { const h = op.historicoEtapas || []; const d = h.length ? h[h.length - 1].data : (op.criadoEm || '').slice(0, 10); return d ? U.dias(d.slice(0, 10), U.hoje()) : null; };
  const contratoOrigem = p => p ? DB.all('contratos').find(c => c.propostaOrigemId === p.id) || null : null;
  const corSit = { Aberta: 'blue', Ganha: 'green', Perdida: 'red' };
  const rotuloStatus = p => p ? (p.categoria === 'CAPEX' ? (p.statusCapex || 'Capex · ' + R.ROTULO_RESULTADO[R.resultado(p)].toLowerCase()) : (p.status || '—')) : 'sem proposta';
  const tiposProposta = p => p ? (p.linhas || []).map(R.nomeLista).filter(Boolean).join(', ') : '';
  const abaixoMeta = p => !!p && p.margemProposta !== null && p.margemProposta !== undefined && p.margemProposta !== '' && p.margemMeta !== null && p.margemMeta !== undefined && p.margemMeta !== '' && Number(p.margemProposta) < Number(p.margemMeta);
  const pct = v => (v === null || v === undefined || v === '' ? '—' : String(v).replace('.', ',') + '%');
  const linkExt = (url, txt) => url ? html`<a href=${url} target="_blank" rel="noopener" class="fn-link">${txt || 'Abrir'} <${Icon} n="external" s=${12}/></a>` : html`<span class="muted">—</span>`;

  /* ---------- Regras de mudança de etapa (validarEstagio / aplicarEstagio do R17) ---------- */
  const validarEtapa = (o, ordem) => {
    const f = []; const p = propPrincipal(o);
    if (ordem >= 3) f.push(...stoFaltando(o));
    if (ordem === 3 && !(p && p.responsavelElaboracaoId)) f.push('responsável pela elaboração');
    if (ordem === 5) {
      if (!p || !p.dataEnvio) f.push('data de envio');
      if (!p || !R.valorTotal(p)) f.push('valor proposto');
      if (abaixoMeta(p) && !p.justificativaMargem) f.push('justificativa de desvio de margem');
    }
    if (ordem === 7 && !(p && U.num(p.valorFechado))) f.push('valor fechado');
    return f;
  };
  const histProposta = (p, acao, detalhe) => (p.historico || []).concat({ data: U.agora(), usuario: DB.usuarioAtual(), acao, detalhe });
  const aplicarEtapa = (o, e) => {
    const atual = DB.get('oportunidades', o.id) || o;
    DB.save('oportunidades', { ...atual, etapaId: e.id, probabilidade: null, historicoEtapas: (atual.historicoEtapas || []).concat({ etapaId: e.id, data: U.hoje(), usuario: DB.usuarioAtual() }) }, { resumo: `Etapa: ${R.nomeLista(atual.etapaId)} → ${e.nome}` });
    const p = propPrincipal(atual);
    if (p && p.categoria !== 'CAPEX') {
      let st = p.status, extra = {};
      if (e.ordem >= 7 && R.resultado(p) !== 'ganha') { st = 'Aprovada'; extra.dataPedido = p.dataPedido || U.hoje(); }
      else if (e.ordem >= 3 && e.ordem < 7 && (!p.status || p.status === 'Recebida')) st = 'Entregue/Enviado';
      if (st !== p.status) DB.save('propostas', { ...p, ...extra, status: st, historico: histProposta(p, `Status: ${p.status || '—'} → ${st}`, 'Movimento no funil para ' + e.nome) }, { resumo: `Proposta ${p.codigo}: ${st} (funil)` });
    }
  };
  /** Tenta mover; devolve as pendências (vazio = movido). */
  const tentarMover = (o, e) => {
    if (!e || o.etapaId === e.id) return [];
    const falta = validarEtapa(o, e.ordem);
    if (falta.length) { UI.toast(`Para mover para "${e.nome}" faltam: ${falta.join(', ')}.`, 'err'); return falta; }
    aplicarEtapa(o, e); const p = propPrincipal(o);
    UI.toast(`${(p && p.codigo) || o.titulo} → ${e.nome}`, 'ok'); return [];
  };

  /* =========================================================
     Filtros (paridade com a FilterBar do R17)
     ========================================================= */
  const F0 = { q: '', ano: '', vend: '', seg: '', sit: '', consultas: false, perdidas: false, reg: '', uf: '', cidade: '', tipo: '', nat: '', orig: '', vmin: null, vmax: null, ini: '', fim: '' };
  const AVANCADOS = ['reg', 'uf', 'cidade', 'nat', 'orig', 'vmin', 'vmax', 'ini', 'fim'];
  /** modo 'kanban': consultas/perdidas são visões exclusivas (como no R17); 'ind': são inclusões. */
  const filtrarOps = (f, modo = 'kanban') => {
    const t = U.normTxt(f.q || ''), cid = U.normTxt(f.cidade || ''), capexId = R.idLista('produto', 'Capex');
    const vmin = U.numOrNull(f.vmin), vmax = U.numOrNull(f.vmax);
    return R.ops().filter(o => {
      if (!R.doUsuario(o)) return false;
      const sit = R.situacaoOp(o), cons = o.natureza === CONSULTA;
      if (modo === 'kanban') {
        const verPerd = f.perdidas || f.sit === 'Perdida';
        if (verPerd ? sit !== 'Perdida' : sit === 'Perdida') return false;
        const verCons = f.consultas || f.nat === CONSULTA;
        if (verCons ? !cons : cons) return false;
      } else {
        if (cons && !f.consultas && f.nat !== CONSULTA) return false;
        if (!f.capex && f.tipo !== capexId && ehCapex(o)) return false;
      }
      if (f.sit && sit !== f.sit) return false;
      if (f.nat && (o.natureza || 'Proposta efetiva') !== f.nat) return false;
      if (f.ano && anoContabil(o) !== Number(f.ano)) return false;
      if (f.vend && o.vendedorId !== f.vend) return false;
      if (f.seg && o.segmentoId !== f.seg) return false;
      if (f.orig && o.origemId !== f.orig) return false;
      const ps = (f.tipo || t) ? propsOp(o) : null;
      if (f.tipo && !ps.some(p => (p.linhas || []).includes(f.tipo) || (f.tipo === capexId && p.categoria === 'CAPEX'))) return false;
      if (f.reg || f.uf || cid) { const l = localOp(o); if (f.reg && l.regiao !== f.reg) return false; if (f.uf && l.uf !== f.uf) return false; if (cid && !U.normTxt(l.cidade).includes(cid)) return false; }
      if (vmin !== null || vmax !== null) { const v = R.valorOp(o); if (vmin !== null && v < vmin) return false; if (vmax !== null && v > vmax) return false; }
      if (f.ini || f.fim) { const d = (o.criadoEm || '').slice(0, 10); if (f.ini && d < f.ini) return false; if (f.fim && d > f.fim) return false; }
      if (t && !U.normTxt([o.titulo, R.nomeCliente(o.clienteId), ...ps.map(p => p.codigo)].join(' ')).includes(t)) return false;
      return true;
    });
  };

  function FiltrosFunil({ f, set, limpar, ativos, modo, right }) {
    const nMais = AVANCADOS.filter(k => f[k] !== null && f[k] !== '' && f[k] !== undefined).length;
    const [mais, setMais] = useState(nMais > 0);
    const anos = useMemo(() => U.uniq(R.ops().map(anoContabil).filter(Boolean)).sort((a, b) => b - a), [DB.version]);
    return html`<div class="filters fn-filtros">
      <${FBusca} value=${f.q} onChange=${v => set('q', v)} placeholder="Empresa, título ou código da proposta"/>
      <${FSel} label="Ano" value=${f.ano} onChange=${v => set('ano', v)} options=${anos.map(String)}/>
      <${FSel} label="Responsável" value=${f.vend} onChange=${v => set('vend', v)} options=${R.optsUsuarios()}/>
      <${FSel} label="Segmento" value=${f.seg} onChange=${v => set('seg', v)} options=${R.opts('segmento')}/>
      <${FSel} label="Tipo (unid. de negócio)" value=${f.tipo} onChange=${v => set('tipo', v)} options=${R.opts('produto')}/>
      <${FSel} label="Situação" value=${f.sit} onChange=${v => set('sit', v)} options=${['Aberta', 'Ganha', 'Perdida']} todos="Todas"/>
      <div class="field fn-toggles">
        ${modo === 'kanban' ? html`<${Check} checked=${f.consultas} onChange=${v => set('consultas', v)} label="Ver consultas de preço"/><${Check} checked=${f.perdidas} onChange=${v => set('perdidas', v)} label="Mostrar perdidas"/>`
        : html`<${Check} checked=${f.consultas} onChange=${v => set('consultas', v)} label="Incluir consultas de preço"/><${Check} checked=${f.capex} onChange=${v => set('capex', v)} label="Incluir Capex"/>`}
      </div>
      <div class="spacer"></div>
      ${right}
      <${Btn} sm v=${mais ? '' : 'ghost'} icon="filter" onClick=${() => setMais(!mais)}>Mais filtros${nMais ? ' (' + nMais + ')' : ''}</${Btn}>
      <${Btn} sm v="ghost" icon="x" disabled=${!ativos} onClick=${limpar} title="Limpar filtros">Limpar${ativos ? ' (' + ativos + ')' : ''}</${Btn}>
      ${mais && html`<div class="fn-mais">
        <${FSel} label="Região" value=${f.reg} onChange=${v => set('reg', v)} options=${U.REGIOES} todos="Todas"/>
        <${FSel} label="UF" value=${f.uf} onChange=${v => set('uf', v)} options=${U.UFS} todos="Todas"/>
        <${Field} label="Cidade"><${Inp} value=${f.cidade} onChange=${v => set('cidade', v)} placeholder="Contém…"/></${Field}>
        <${FSel} label="Natureza" value=${f.nat} onChange=${v => set('nat', v)} options=${R.NATUREZAS} todos="Todas"/>
        <${FSel} label="Origem" value=${f.orig} onChange=${v => set('orig', v)} options=${R.opts('origem')} todos="Todas"/>
        <${Field} label="Valor (R$)" className="fn-faixa"><div class="row" style=${{ flexWrap: 'nowrap', gap: 4 }}><${Inp} type="number" value=${f.vmin} onChange=${v => set('vmin', v)} placeholder="mín."/><span class="muted">a</span><${Inp} type="number" value=${f.vmax} onChange=${v => set('vmax', v)} placeholder="máx."/></div></${Field}>
        <${UI.FPeriodo} label="Criada no período" ini=${f.ini} fim=${f.fim} onIni=${v => set('ini', v)} onFim=${v => set('fim', v)}/>
      </div>`}
    </div>`;
  }

  /* =========================================================
     Kanban
     ========================================================= */
  const ORDENS = { envio: 'Envio recente', valor: 'Maior valor', dias: 'Mais tempo na etapa' };
  function Kanban() {
    DB.useDB();
    const { f, set, limpar, ativos } = UI.useFiltros(F0, 'funilK');
    const [ordem, setOrdem] = useState(() => { try { return sessionStorage.getItem('funil:ordem') || 'envio'; } catch (e) { return 'envio'; } });
    const [over, setOver] = useState(null); const [expand, setExpand] = useState({});
    const ops = useMemo(() => filtrarOps(f, 'kanban'), [DB.version, f]);
    const proxAcao = useMemo(() => { const m = {}; DB.all('atividades').forEach(a => { if (a.status === 'A fazer' && a.oportunidadeId && a.data && (!m[a.oportunidadeId] || a.data < m[a.oportunidadeId].data)) m[a.oportunidadeId] = a; }); return m; }, [DB.version]);
    const etapas = R.etapas();
    const porEtapa = U.groupBy(ops, o => o.etapaId);
    const abertas = ops.filter(o => R.situacaoOp(o) === 'Aberta');
    const pipe = U.sum(abertas, R.valorOp), pond = U.sum(abertas, o => R.valorOp(o) * R.probOp(o) / 100);
    const ord = (a, b) => ordem === 'valor' ? R.valorOp(b) - R.valorOp(a) : ordem === 'dias' ? (diasNaEtapa(b) || 0) - (diasNaEtapa(a) || 0) : U.cmp((propPrincipal(b) || {}).dataEnvio || '', (propPrincipal(a) || {}).dataEnvio || '');
    const mudarOrdem = v => { setOrdem(v); try { sessionStorage.setItem('funil:ordem', v); } catch (e) { } };
    const soltar = (opId, e) => { const o = DB.get('oportunidades', opId); if (!o) return; if (tentarMover(o, e).length) CRM.abrir('oportunidade', { id: o.id }); };
    const criarSto = (o, p) => CRM.abrir('stoForm', { inicial: { oportunidadeId: o.id, propostaId: p ? p.id : '', clienteId: o.clienteId, sedeId: o.sedeId, atividade: o.titulo, responsavelId: o.vendedorId, numero: p && p.codigo ? p.codigo + '_STO' : '' } });
    const hoje = U.hoje();
    return html`<div>
      <${FiltrosFunil} f=${f} set=${set} limpar=${limpar} ativos=${ativos} modo="kanban"
        right=${html`<${Btn} sm icon="plus" onClick=${() => CRM.abrir('oportunidade', {})} title="Cadastrar oportunidade sem STO">Oportunidade</${Btn}><${Btn} sm v="primary" icon="wrench" onClick=${() => CRM.abrir('stoForm', {})} title="Fluxo do R17: a oportunidade nasce da STO">Nova oportunidade (via STO)</${Btn}>`}/>
      <div class="fn-resumo">
        <b class="fn-titulo">${f.perdidas || f.sit === 'Perdida' ? 'Oportunidades perdidas' : f.consultas || f.nat === CONSULTA ? 'Consultas de preço' : 'Funil comercial'}</b>
        <span><b class="num">${U.int(ops.length)}</b> oportunidade(s)</span>
        <span>Pipeline aberto <b class="num">${U.brlK(pipe)}</b></span>
        <span>Ponderado <b class="num acc">${U.brlK(pond)}</b></span>
        <span class="spacer"></span>
        <span class="muted small">Ordenar</span><${Seg} value=${ordem} onChange=${mudarOrdem} options=${Object.entries(ORDENS).map(([v, l]) => ({ v, l }))}/>
      </div>
      <div class="kanban fn-kanban">${etapas.map(e => {
        const l = (porEtapa[e.id] || []).slice().sort(ord); const lim = expand[e.id] ? l.length : 60; const vis = l.slice(0, lim);
        return html`<div key=${e.id} class=${'kcol' + (over === e.id ? ' over' : '') + (e.ordem >= 7 ? ' fn-won' : '')}
          onDragOver=${ev => { ev.preventDefault(); if (over !== e.id) setOver(e.id); }} onDragLeave=${() => setOver(null)} onDrop=${ev => { ev.preventDefault(); setOver(null); soltar(ev.dataTransfer.getData('text/plain'), e); }}>
          <div class="kcol-h"><div class="fn-colh"><b>${e.nome}</b><span class="fn-prob">${e.prob}%</span></div><small>${l.length} · ${U.brlK(U.sum(l, R.valorOp))}</small></div>
          <div class="kcol-b">${vis.map(o => {
            const p = propPrincipal(o); const sit = R.situacaoOp(o); const d = diasNaEtapa(o); const lc = localOp(o);
            const gc = contratoOrigem(p); const dem = p && p.contratoId && !gc;
            const ac = proxAcao[o.id]; const dProx = ac ? ac.data : o.dataProximaAcao;
            const temSto = stosOp(o).length > 0;
            return html`<div key=${o.id} class=${'kcard fn-card' + (sit === 'Perdida' ? ' perdida' : '') + (gc ? ' gc' : dem ? ' dem' : '')} draggable="true" onDragStart=${ev => ev.dataTransfer.setData('text/plain', o.id)} onClick=${() => CRM.abrir('oportunidade', { id: o.id })}>
              <div class="m"><span class="fn-cod">${p ? p.codigo : 'sem proposta'}</span><span class="spacer"></span><${Badge} c=${corSit[sit]}>${rotuloStatus(p)}</${Badge}></div>
              ${(gc || dem || o.natureza === CONSULTA) && html`<div class="m fn-tags">${gc && html`<${Badge} c="orange"><${Icon} n="life" s=${11}/>Contrato guarda-chuva</${Badge}>`}${dem && html`<${Badge} c="violet"><${Icon} n="life" s=${11}/>Demanda de contrato</${Badge}>`}${o.natureza === CONSULTA && html`<${Badge}>Consulta</${Badge}>`}</div>`}
              <div class="t">${o.titulo}</div>
              <div class="m ellipsis">${R.nomeCliente(o.clienteId)}${lc.cidade ? ` · ${lc.cidade}/${lc.uf}` : ''}</div>
              <div class="m fn-val"><b class="num">${U.brlK(R.valorOp(o))}</b><span class="spacer"></span><span class="ellipsis" style=${{ maxWidth: 110 }}>${tiposProposta(p)}</span></div>
              <div class="m"><span class="fn-ini" title=${'Comercial: ' + R.nomeUsuario(o.vendedorId)}>${U.iniciais(R.nomeUsuario(o.vendedorId))}</span>${p && p.responsavelElaboracaoId && html`<span class="fn-ini el" title=${'Elaboração: ' + R.nomeUsuario(p.responsavelElaboracaoId)}>${U.iniciais(R.nomeUsuario(p.responsavelElaboracaoId))}</span>`}
                <span class="spacer"></span>${d !== null && html`<span title="dias na etapa" class=${d > 30 && sit === 'Aberta' ? 'delta-down' : ''}>${d}d</span>`}</div>
              ${sit === 'Aberta' && html`<div class=${'fn-follow ' + (!dProx ? 'sem' : dProx < hoje ? 'atr' : 'ok')}><i></i>${!dProx ? 'Sem follow-up' : dProx < hoje ? 'Atrasado ' + U.data(dProx) : 'Próx.: ' + U.data(dProx)}</div>`}
              ${sit !== 'Perdida' && !temSto && html`<button type="button" class="fn-sto" onClick=${ev => { ev.stopPropagation(); criarSto(o, p); }}><${Icon} n="file" s=${12}/> Criar STO</button>`}
            </div>`; })}
            ${l.length > vis.length && html`<button type="button" class="fn-mais-cards" onClick=${() => setExpand(x => ({ ...x, [e.id]: true }))}>Mostrar mais ${l.length - vis.length}</button>`}
            ${!l.length && html`<div class="small muted" style=${{ padding: 8, textAlign: 'center' }}>—</div>`}</div>
        </div>`; })}</div>
      <div class="small muted mt">Arraste os cartões entre as etapas. A partir de "Elaboração e emissão da proposta" a STO precisa estar completa (ISO 9001); a etapa 5 exige data de envio e valor proposto, e a etapa 7 exige valor fechado.</div>
    </div>`;
  }

  /* =========================================================
     Janela da oportunidade (equivalente ao OppModal do R17)
     ========================================================= */
  const PEDIDO_TIPOS = ['Formal (RFQ, e-mail, requisição)', 'Verbal registrado', 'WhatsApp'];
  const KV = ({ itens }) => html`<div class="fn-kv">${itens.filter(Boolean).map(([k, v, cls]) => html`<div key=${k} class=${'fn-kvi ' + (cls || '')}><span>${k}</span><div>${v === '' || v === null || v === undefined ? html`<span class="muted">—</span>` : v}</div></div>`)}</div>`;

  function NovaOportunidade({ inicial, onClose }) {
    const [f, setF] = useState(() => ({ titulo: '', clienteId: '', sedeId: '', contatoId: '', vendedorId: R.vendoComo() || '', segmentoId: '', origemId: '', etapaId: R.etapas()[0] ? R.etapas()[0].id : '', probabilidade: null, valorEstimado: null, previsaoFechamento: '', natureza: CONSULTA, qualificacao: { escopo: false, demanda: false, decisor: false, pedido: false, pedidoTipo: '' }, visitaTecnica: false, reuniao: false, concorrentes: '', perdida: false, motivoPerdaId: '', historicoEtapas: [], observacoes: '', prospeccaoId: '', ...(inicial || {}) }));
    const [err, setErr] = useState({});
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const salvar = () => {
      const e = {};
      if (!(f.titulo || '').trim()) e.titulo = 'Obrigatório'; if (!f.clienteId) e.clienteId = 'Obrigatório'; if (!f.vendedorId) e.vendedorId = 'Obrigatório';
      if (f.clienteId && !f.sedeId && R.optsSedes(f.clienteId).length) e.sedeId = 'Obrigatório'; if (!f.origemId) e.origemId = 'Obrigatório';
      setErr(e); if (Object.keys(e).length) return UI.toast('Preencha os campos obrigatórios.', 'err');
      const o = DB.save('oportunidades', { ...f, historicoEtapas: [{ etapaId: f.etapaId, data: U.hoje(), usuario: DB.usuarioAtual() }] }, { resumo: 'Oportunidade criada: ' + f.titulo });
      UI.toast('Oportunidade criada.', 'ok'); onClose(); CRM.abrir('oportunidade', { id: o.id });
    };
    return html`<${Modal} size="lg" icon="columns" title="Nova oportunidade" sub="Funil de vendas" onClose=${onClose}
      footer=${html`<div class="spacer"></div><${Btn} onClick=${onClose}>Cancelar</${Btn}><${Btn} v="primary" icon="check" onClick=${salvar}>Criar oportunidade</${Btn}>`}>
      <div class="notice mb"><${Icon} n="wrench" s=${15}/><div>No fluxo padrão, a oportunidade nasce da STO (<a href="#" onClick=${ev => { ev.preventDefault(); onClose(); CRM.abrir('stoForm', {}); }}>abrir nova STO</a>). Use esta janela para registrar uma oportunidade antes da STO.</div></div>
      <div class="form-section"><h4>Dados</h4><div class="form-grid">
        <${Field} c="12" label="Título" req err=${err.titulo}><${Inp} value=${f.titulo} onChange=${v => set('titulo', v)} err=${err.titulo}/></${Field}>
        <${Field} c="6" label="Cliente" req err=${err.clienteId}><${UI.ClienteSelect} value=${f.clienteId} onChange=${v => { const c = R.cliente(v); const s = (R.idx().sedesPorCliente[v] || [])[0]; setF(x => ({ ...x, clienteId: v, sedeId: s ? s.id : '', contatoId: '', segmentoId: (c && c.segmentoId) || x.segmentoId, origemId: x.origemId || (c && c.origemId) || '', vendedorId: x.vendedorId || (c && c.vendedorId) || '' })); }} err=${err.clienteId}/></${Field}>
        <${Field} c="3" label="Unidade / sede" req err=${err.sedeId}><${Sel} value=${f.sedeId} onChange=${v => set('sedeId', v)} options=${R.optsSedes(f.clienteId)} err=${err.sedeId}/></${Field}>
        <${Field} c="3" label="Contato principal"><${Sel} value=${f.contatoId} onChange=${v => set('contatoId', v)} options=${R.optsContatos(f.clienteId, f.sedeId)}/></${Field}>
        <${Field} c="3" label="Responsável comercial" req err=${err.vendedorId}><${Sel} value=${f.vendedorId} onChange=${v => set('vendedorId', v)} options=${R.optsUsuarios(f.vendedorId)} err=${err.vendedorId}/></${Field}>
        <${Field} c="3" label="Segmento"><${Sel} value=${f.segmentoId} onChange=${v => set('segmentoId', v)} options=${R.opts('segmento', f.segmentoId)}/></${Field}>
        <${Field} c="3" label="Origem" req err=${err.origemId}><${Sel} value=${f.origemId} onChange=${v => set('origemId', v)} options=${R.opts('origem', f.origemId)} err=${err.origemId}/></${Field}>
        <${Field} c="3" label="Natureza"><${Sel} value=${f.natureza} onChange=${v => set('natureza', v)} options=${R.NATUREZAS} vazio=${false}/></${Field}>
        <${Field} c="4" label="Etapa"><${Sel} value=${f.etapaId} onChange=${v => set('etapaId', v)} options=${R.etapas().filter(e => e.ordem <= 2).map(e => ({ v: e.id, l: e.nome }))} vazio=${false}/></${Field}>
        <${Field} c="4" label="Valor estimado (R$)"><${Money} value=${f.valorEstimado} onChange=${v => set('valorEstimado', v)}/></${Field}>
        <${Field} c="4" label="Previsão de fechamento"><${Inp} type="date" value=${f.previsaoFechamento} onChange=${v => set('previsaoFechamento', v)}/></${Field}>
        <${Field} c="12" label="Concorrentes"><${Inp} value=${f.concorrentes} onChange=${v => set('concorrentes', v)} placeholder="AGI, TMSA…"/></${Field}>
      </div></div>
    </${Modal}>`;
  }

  function Oportunidade(props) {
    DB.useDB();
    if (!props.id) return html`<${NovaOportunidade} ...${props}/>`;
    const orig = DB.get('oportunidades', props.id);
    if (!orig) return html`<${Modal} size="sm" title="Oportunidade não encontrada" onClose=${props.onClose}><div class="muted">O registro pode ter sido excluído.</div></${Modal}>`;
    return html`<${OportunidadeFicha} ...${props} orig=${orig}/>`;
  }

  function OportunidadeFicha({ id, orig, onClose }) {
    const [ed, setEd] = useState({}); // somente os campos alterados (os demais vêm sempre do banco)
    const [tab, setTab] = useState('dados');
    const [err, setErr] = useState({});
    const f = { ...orig, ...ed, qualificacao: { escopo: false, demanda: false, decisor: false, pedido: false, pedidoTipo: '', ...(orig.qualificacao || {}), ...(ed.qualificacao || {}) } };
    const set = (k, v) => setEd(x => ({ ...x, [k]: v }));
    const setQ = (k, v) => setEd(x => ({ ...x, qualificacao: { ...f.qualificacao, [k]: v } }));
    const admin = !!DB.cfg('admin', false);
    const props = propsOp(orig); const p = propPrincipal(orig); const capex = !!p && p.categoria === 'CAPEX';
    const stos = stosOp(orig); const sto = stoPrincipal(orig); const faltaSto = stoFaltando(orig);
    const ativs = DB.all('atividades').filter(a => a.oportunidadeId === id || (a.propostaId && props.some(x => x.id === a.propostaId))).sort((a, b) => U.cmp((b.dataConclusao || b.data || ''), (a.dataConclusao || a.data || '')));
    const prox = ativs.filter(a => a.status === 'A fazer').sort((a, b) => U.cmp(a.data, b.data))[0];
    const interacoes = ativs.filter(a => a.status !== 'A fazer');
    const etapas = R.etapas(); const etapa = DB.get('listas', orig.etapaId) || {}; const ordAtual = etapa.ordem || 0;
    const sit = R.situacaoOp(orig); const dias = diasNaEtapa(orig);
    const q = f.qualificacao; const qn = [q.escopo, q.demanda, q.decisor].filter(Boolean).length; const qOk = !!q.pedido && qn >= 2;
    const gc = contratoOrigem(p); const ctDem = p && p.contratoId && !gc ? DB.get('contratos', p.contratoId) : null;
    const sujo = Object.keys(ed).length > 0;
    const usuario = DB.usuarioAtual();

    /* ---- ações ---- */
    const montar = () => ({ ...DB.get('oportunidades', id), ...ed, qualificacao: f.qualificacao });
    const salvar = (fechar = true) => {
      const e = {};
      if (!(f.titulo || '').trim()) e.titulo = 'Obrigatório'; if (!f.clienteId) e.clienteId = 'Obrigatório'; if (!f.vendedorId) e.vendedorId = 'Obrigatório';
      if (f.perdida && !f.motivoPerdaId) e.motivoPerdaId = 'Informe o motivo';
      setErr(e); if (Object.keys(e).length) { setTab('dados'); UI.toast('Preencha os campos obrigatórios.', 'err'); return null; }
      const o = DB.save('oportunidades', montar(), { resumo: 'Oportunidade alterada: ' + f.titulo });
      setEd({}); UI.toast('Oportunidade salva.', 'ok'); if (fechar) onClose(); return o;
    };
    const mover = e => { if (e.id === orig.etapaId) return; if (sujo && !salvar(false)) return; tentarMover(DB.get('oportunidades', id), e); };
    const promover = () => {
      if (!qOk) return UI.toast('Qualificação insuficiente: pedido de proposta + 2 dos demais critérios.', 'err');
      if (faltaSto.length) return UI.toast('STO obrigatória (ISO 9001) antes de virar proposta — falta: ' + faltaSto.map(x => x.replace('STO: ', '')).join(', '), 'err');
      DB.save('oportunidades', { ...montar(), natureza: 'Proposta efetiva', dataEfetivacao: f.dataEfetivacao || U.hoje() }, { resumo: 'Consulta promovida a proposta efetiva' }); setEd({});
      UI.toast('Promovida a proposta efetiva.', 'ok');
    };
    const reverter = () => { DB.save('oportunidades', { ...montar(), natureza: CONSULTA, dataEfetivacao: '' }, { resumo: 'Voltou para consulta de preço' }); setEd({}); UI.toast('Voltou para consulta de preço.', 'ok'); };
    const desfazer = async () => {
      const h = orig.historicoEtapas || []; if (h.length < 2) return UI.toast('Não há movimento anterior para desfazer.', 'err');
      if (!await UI.confirmar('Desfazer o último movimento de etapa?')) return;
      const nh = h.slice(0, -1); const ult = nh[nh.length - 1]; const ordUlt = R.ordemEtapa(ult.etapaId);
      DB.save('oportunidades', { ...DB.get('oportunidades', id), etapaId: ult.etapaId, probabilidade: null, historicoEtapas: nh }, { resumo: 'Movimento de etapa desfeito' });
      if (p && p.categoria !== 'CAPEX' && ordUlt < 7 && p.status === 'Aprovada') DB.save('propostas', { ...p, status: 'Entregue/Enviado', dataPedido: '', historico: histProposta(p, 'Status: Aprovada → Entregue/Enviado', 'Movimento de etapa desfeito no funil') }, { resumo: 'Proposta ' + p.codigo + ' voltou para Entregue/Enviado' });
      UI.toast('Voltou para ' + R.nomeLista(ult.etapaId) + '.', 'ok');
    };
    const removerHist = async i => {
      if (!await UI.confirmar('Remover este lançamento do histórico de etapas?', { perigo: true, ok: 'Remover' })) return;
      const cur = DB.get('oportunidades', id); DB.save('oportunidades', { ...cur, historicoEtapas: (cur.historicoEtapas || []).filter((_, j) => j !== i) }, { resumo: 'Lançamento do histórico de etapas removido' });
    };
    const excluir = async () => {
      if (props.length || stos.length) return UI.toast('Oportunidade com proposta ou STO vinculada não pode ser excluída. Marque como perdida ou arquive a proposta.', 'err');
      if (!await UI.confirmar('Excluir esta oportunidade?', { perigo: true, ok: 'Excluir' })) return;
      DB.remove('oportunidades', id, { resumo: 'Oportunidade excluída: ' + f.titulo }); UI.toast('Oportunidade excluída.', 'ok'); onClose();
    };
    const abrirSto = () => sto ? CRM.abrir('stoForm', { id: sto.id }) : CRM.abrir('stoForm', { inicial: { oportunidadeId: id, propostaId: p ? p.id : '', clienteId: f.clienteId, sedeId: f.sedeId, atividade: f.titulo, responsavelId: f.vendedorId, numero: p && p.codigo ? p.codigo + '_STO' : '' } });
    const gerarProposta = () => {
      if (faltaSto.length) return UI.toast('STO obrigatória (ISO 9001) antes de gerar a proposta — falta: ' + faltaSto.map(x => x.replace('STO: ', '')).join(', '), 'err');
      const o = sujo ? salvar(false) : orig; if (!o) return;
      CRM.abrir('propostaForm', { inicial: { oportunidadeId: o.id, clienteId: o.clienteId, sedeId: o.sedeId, contatoId: o.contatoId, vendedorId: o.vendedorId, descricao: o.titulo, stoId: sto && !sto.propostaId ? sto.id : '', linhas: sto ? (sto.tipos || []).filter(t => t !== R.idLista('produto', 'Capex')) : [], responsavelElaboracaoId: sto ? sto.responsavelId : '' } });
    };
    const registrarInteracao = () => CRM.abrir('atividade', {
      inicial: { categoria: 'Tarefa', tipoAtividadeId: R.idLista('tipoAtividade', 'Ligação'), titulo: 'Interação — ' + f.titulo, clienteId: f.clienteId, oportunidadeId: id, propostaId: p ? p.id : '', responsavelId: f.vendedorId || R.vendoComo(), data: U.hoje(), status: 'Feito', dataConclusao: U.hoje() },
      onSalvo: a => { const cur = DB.get('oportunidades', id); const d = a.dataConclusao || a.data; if (cur && d && d >= (cur.ultimaInteracao || '')) DB.save('oportunidades', { ...cur, ultimaInteracao: d }, { semAuditoria: true }); },
    });
    const agendar = () => CRM.abrir('atividade', { inicial: { categoria: 'Follow-up', titulo: '', clienteId: f.clienteId, oportunidadeId: id, propostaId: p ? p.id : '', responsavelId: f.vendedorId || R.vendoComo(), data: U.addDias(U.hoje(), 7) } });
    const clonar = async () => {
      if (!await UI.confirmar('Criar uma nova oportunidade copiando esta, com a proposta e a STO (dados técnicos), código novo e ciclo zerado?', { titulo: 'Clonar + STO', ok: 'Clonar' })) return;
      const hoje = U.hoje(); const e1 = etapas[0]; const o = montar();
      const limpa = { id: undefined, criadoEm: undefined, atualizadoEm: undefined, atualizadoPor: undefined, origemDado: undefined, legado: undefined, exemplo: undefined };
      const nova = DB.save('oportunidades', { ...o, ...limpa, titulo: (o.titulo || '') + ' (cópia)', etapaId: e1.id, probabilidade: null, perdida: false, motivoPerdaId: '', previsaoFechamento: '', dataEfetivacao: '', proximaAcao: '', dataProximaAcao: '', ultimaInteracao: hoje, historicoEtapas: [{ etapaId: e1.id, data: hoje, usuario }] }, { resumo: 'Oportunidade clonada de ' + o.titulo, silencioso: true });
      let codigo = '', novaP = null;
      if (p) {
        codigo = R.novoCodigoProposta(p.clienteId, hoje);
        novaP = DB.save('propostas', { ...JSON.parse(JSON.stringify(p)), ...limpa, codigo, oportunidadeId: nova.id, stoId: '', descricao: (p.descricao || '') + ' (cópia)', status: p.categoria === 'CAPEX' ? '' : 'Recebida', statusElaboracao: 'Não iniciado', statusCapex: p.categoria === 'CAPEX' ? 'Não iniciado' : '', dataEntrada: hoje, dataEnvio: '', dataPedido: '', dataDecisao: '', valorFechado: null, valorConsolidado: null, margemFechada: null, ocCliente: '', motivoPerdaId: '', revisao: '', linkProposta: '', arquivada: false, historico: [{ data: U.agora(), usuario, acao: 'Criada por clonagem de ' + p.codigo, detalhe: 'Clonar + STO no funil' }] }, { resumo: 'Proposta clonada de ' + p.codigo, silencioso: true });
      }
      if (sto) {
        const novaS = DB.save('stos', { ...JSON.parse(JSON.stringify(sto)), ...limpa, numero: codigo ? codigo + '_STO' : (sto.numero || 'STO') + '_C', oportunidadeId: nova.id, propostaId: novaP ? novaP.id : '', dataAbertura: hoje, revisoes: [{ rev: 0, data: hoje, usuario }], situacao: novaP ? 'Proposta emitida' : 'Aberta', atualizacoes: [{ data: U.agora(), usuario, texto: 'STO clonada de ' + (sto.numero || '') }] }, { resumo: 'STO clonada de ' + sto.numero, silencioso: true });
        if (novaP) DB.save('propostas', { ...novaP, stoId: novaS.id }, { semAuditoria: true, silencioso: true });
      }
      DB.save('oportunidades', nova, { semAuditoria: true });
      UI.toast(codigo ? `Clonada: ${codigo} (STO ${codigo}_STO). Ajuste e salve.` : 'Oportunidade clonada. Ajuste e salve.', 'ok');
      onClose(); CRM.abrir('oportunidade', { id: nova.id });
    };

    /* ---- blocos ---- */
    const valProposto = p ? R.valorTotal(p) : 0;
    const resumo = html`<div class="fn-head">
      <div class="fn-steps">${etapas.map(e => html`<button type="button" key=${e.id} class=${'fn-step' + (e.id === orig.etapaId ? ' on' : e.ordem < ordAtual ? ' done' : '') + (e.ordem >= 7 ? ' won' : '')} title=${'Mover para ' + e.nome + ' (' + e.prob + '%)'} onClick=${() => mover(e)}><span class="n">${e.ordem}</span><span class="l">${e.nome}</span></button>`)}</div>
      <div class="fn-headrow">
        <${Status} s=${sit}/>${f.natureza === CONSULTA ? html`<${Badge} c="amber">Consulta de preço</${Badge}>` : html`<${Badge} c="navy">Proposta efetiva</${Badge}>`}${capex && html`<${Badge} c="violet">Capex</${Badge}>`}${gc && html`<${Badge} c="orange"><${Icon} n="life" s=${11}/>Contrato guarda-chuva</${Badge}>`}${ctDem && html`<${Badge} c="violet"><${Icon} n="life" s=${11}/>Demanda de ${ctDem.numero}</${Badge}>`}${orig.exemplo && html`<${Badge} c="amber">EXEMPLO — fora dos indicadores</${Badge}>`}
        <span class="small muted">${R.probOp(orig)}% · ${dias === null ? '—' : dias + 'd na etapa'} · última interação ${U.data(orig.ultimaInteracao)}</span>
        <span class="spacer"></span>
        ${p && p.linkProposta && linkExt(p.linkProposta, 'Proposta')}${p && p.linkPasta && linkExt(p.linkPasta, 'Pasta')}
      </div>
      <div class="fn-vals">
        <div><span>Valor estimado</span><b class="num">${U.brl(orig.valorEstimado)}</b></div>
        <div><span>Valor proposto</span><b class="num">${valProposto ? U.brl(valProposto) : '—'}</b></div>
        <div><span>${gc ? 'Fechado / teto' : 'Valor fechado'}</span><b class="num">${p && p.valorFechado ? U.brl(p.valorFechado) : '—'}</b></div>
        <div><span>Ponderado (${R.probOp(orig)}%)</span><b class="num acc">${U.brl(R.valorOp(orig) * R.probOp(orig) / 100)}</b></div>
      </div>
    </div>`;

    const blocoProposta = html`<div class="form-section"><h4>Proposta ${props.length > 1 ? html`<span class="muted small">(${props.length} vinculadas)</span>` : ''}<span class="spacer"></span>
        ${p ? html`<${Btn} sm icon="eye" onClick=${() => CRM.abrir('propostaDetalhe', { id: p.id })}>Ver</${Btn}><${Btn} sm icon="edit" onClick=${() => CRM.abrir('propostaForm', { id: p.id })}>Editar proposta</${Btn}>`
        : html`<${Btn} sm v="primary" icon="file" onClick=${gerarProposta} title="Exige STO completa (ISO 9001)">Gerar proposta</${Btn}>`}</h4>
      ${p ? html`<${KV} itens=${[
        ['Código', html`<a href="#" class="strong" onClick=${e => { e.preventDefault(); CRM.abrir('propostaDetalhe', { id: p.id }); }}>${p.codigo}</a>`],
        ['Tipo de proposta', tiposProposta(p) || (capex ? 'Capex' : '')],
        ['Responsável elaboração', R.nomeUsuario(p.responsavelElaboracaoId)],
        ['Recebimento da solicitação', U.data(p.dataEntrada)],
        ['Prazo do cliente', U.data(p.dataLimite)],
        ['Data de envio', U.data(p.dataEnvio)],
        ['Última revisão enviada', p.revisao],
        ['Proposta enviada (link)', linkExt(p.linkProposta)],
        ['Pasta na nuvem (link)', linkExt(p.linkPasta)],
      ]}/>
      ${props.length > 1 && html`<div class="mt">${props.filter(x => x.id !== p.id).map(x => html`<div key=${x.id} class="list-item fn-click" onClick=${() => CRM.abrir('propostaDetalhe', { id: x.id })}><${Icon} n="file" s=${14}/><span class="small"><b>${x.codigo}</b> — ${x.descricao}</span><span class="spacer"></span><span class="small num">${U.brlK(R.valorTotal(x))}</span><${Status} s=${R.resultado(x)} label=${rotuloStatus(x)}/></div>`)}</div>`}`
      : html`<div class="small muted">Nenhuma proposta vinculada. ${faltaSto.length ? 'Antes de gerar a proposta, complete a STO (ISO 9001).' : 'A STO está completa — a proposta já pode ser gerada.'}</div>`}
    </div>`;

    const abaDados = html`
      <div class="form-section"><h4>Cliente e responsáveis</h4><div class="form-grid">
        <${Field} c="12" label="Título" req err=${err.titulo}><${Inp} value=${f.titulo} onChange=${v => set('titulo', v)} err=${err.titulo}/></${Field}>
        <${Field} c="6" label="Cliente (grupo)" req err=${err.clienteId}><${UI.ClienteSelect} value=${f.clienteId} onChange=${v => { const c = R.cliente(v); const s = (R.idx().sedesPorCliente[v] || [])[0]; setEd(x => ({ ...x, clienteId: v, sedeId: s ? s.id : '', contatoId: '', segmentoId: (c && c.segmentoId) || f.segmentoId, origemId: f.origemId || (c && c.origemId) || '', vendedorId: f.vendedorId || (c && c.vendedorId) || '' })); }} err=${err.clienteId}/></${Field}>
        <${Field} c="3" label="Unidade / sede"><${Sel} value=${f.sedeId} onChange=${v => set('sedeId', v)} options=${R.optsSedes(f.clienteId)}/></${Field}>
        <${Field} c="3" label="Contato principal"><${Sel} value=${f.contatoId} onChange=${v => set('contatoId', v)} options=${R.optsContatos(f.clienteId, f.sedeId)}/></${Field}>
        <${Field} c="3" label="Segmento"><${Sel} value=${f.segmentoId} onChange=${v => set('segmentoId', v)} options=${R.opts('segmento', f.segmentoId)}/></${Field}>
        <${Field} c="3" label="Origem"><${Sel} value=${f.origemId} onChange=${v => set('origemId', v)} options=${R.opts('origem', f.origemId)}/></${Field}>
        <${Field} c="3" label="Responsável comercial" req err=${err.vendedorId}><${Sel} value=${f.vendedorId} onChange=${v => set('vendedorId', v)} options=${R.optsUsuarios(f.vendedorId)} err=${err.vendedorId}/></${Field}>
        <${Field} c="3" label="Concorrentes"><${Inp} value=${f.concorrentes} onChange=${v => set('concorrentes', v)} placeholder="AGI, TMSA…"/></${Field}>
      </div></div>
      ${blocoProposta}
      <div class="form-section"><h4>Interações e próxima ação</h4>
        <div class="row" style=${{ gap: 18, marginBottom: 10 }}><span class="small muted">Interações realizadas:</span><${Check} checked=${f.visitaTecnica} onChange=${v => set('visitaTecnica', v)} label="Visita técnica"/><${Check} checked=${f.reuniao} onChange=${v => set('reuniao', v)} label="Reunião"/></div>
        <div class=${'fn-prox ' + (!prox && !f.proximaAcao ? 'sem' : (prox ? prox.data : f.dataProximaAcao) < U.hoje() ? 'atr' : 'ok')}>
          <${Icon} n="calendar" s=${16}/>
          ${prox ? html`<div class="fn-click" onClick=${() => CRM.abrir('atividade', { id: prox.id })}><b>${prox.titulo}</b><div class="small muted">${U.data(prox.data)}${prox.hora ? ' ' + prox.hora : ''} · ${R.nomeUsuario(prox.responsavelId)}${prox.data < U.hoje() ? ' · atrasada' : ''}</div></div>`
          : f.proximaAcao ? html`<div><b>${f.proximaAcao}</b><div class="small muted">${U.data(f.dataProximaAcao)} (registrado no R17)</div></div>`
          : html`<div><b>Sem follow-up agendado</b><div class="small muted">Agende a próxima ação para não perder o timing.</div></div>`}
          <span class="spacer"></span><${Btn} sm icon="plus" onClick=${agendar}>Agendar próxima ação</${Btn}><${Btn} sm icon="phone" onClick=${registrarInteracao}>Registrar interação</${Btn}>
        </div>
      </div>
      <div class="form-section"><h4>Qualificação ${f.natureza === CONSULTA ? html`<${Badge} c="amber">Consulta de preço</${Badge}>` : html`<${Badge} c="navy">Proposta efetiva</${Badge}>`}${f.natureza !== CONSULTA && f.dataEfetivacao && html`<span class="small muted" style=${{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>efetivada em ${U.data(f.dataEfetivacao)}</span>`}</h4>
        <div class="fn-qual">
          <${Check} checked=${q.escopo} onChange=${v => setQ('escopo', v)} label="Escopo técnico definido"/><${Check} checked=${q.demanda} onChange=${v => setQ('demanda', v)} label="Demanda real (projeto/parada/capex)"/>
          <${Check} checked=${q.decisor} onChange=${v => setQ('decisor', v)} label="Interlocutor decisor/influenciador"/><${Check} checked=${q.pedido} onChange=${v => setQ('pedido', v)} label="Pedido de proposta"/>
        </div>
        ${q.pedido && html`<div class="row mt" style=${{ marginTop: 8 }}><span class="small muted">Tipo do pedido:</span><${Sel} value=${q.pedidoTipo} onChange=${v => setQ('pedidoTipo', v)} options=${PEDIDO_TIPOS.concat(q.pedidoTipo && !PEDIDO_TIPOS.includes(q.pedidoTipo) ? [q.pedidoTipo] : [])} placeholder="—" style=${{ width: 260 }}/></div>`}
        <div class="fn-qual-foot"><span class=${qOk ? 'ok' : ''}>Libera com: pedido de proposta + 2 dos demais — ${qOk ? 'atende ✓' : 'ainda não atende'}</span><span class="spacer"></span>
          ${f.natureza === CONSULTA ? html`<${Btn} sm v="primary" icon="right" disabled=${!qOk} onClick=${promover} title="Exige qualificação e STO completa (ISO 9001)">Promover a proposta efetiva</${Btn}>` : html`<${Btn} sm onClick=${reverter}>Voltar para consulta</${Btn}>`}</div>
      </div>
      <div class="form-section"><h4>Encerramento e observações</h4><div class="form-grid">
        <div class="field c4" style=${{ justifyContent: 'flex-end' }}><${Check} checked=${f.perdida} onChange=${v => set('perdida', v)} label="Marcar oportunidade como perdida"/></div>
        <${Field} c="8" label="Motivo da perda" err=${err.motivoPerdaId} hint="Perda da proposta: altere o status na própria proposta"><${Sel} value=${f.motivoPerdaId} onChange=${v => set('motivoPerdaId', v)} options=${R.opts('motivoPerda', f.motivoPerdaId)} disabled=${!f.perdida}/></${Field}>
        <${Field} c="12" label="Observações"><${Txt} value=${f.observacoes} onChange=${v => set('observacoes', v)} rows=${2}/></${Field}>
      </div></div>`;

    const consumo = gc ? R.consumoContrato(gc) : null;
    const abaEtapa = html`
      <div class="form-section"><h4>Probabilidade e previsão</h4><div class="form-grid">
        <${Field} c="3" label="Probabilidade (%)" hint=${'Padrão da etapa: ' + U.num(etapa.prob) + '%'}><${Inp} type="number" min="0" max="100" value=${f.probabilidade} onChange=${v => set('probabilidade', v)} placeholder=${String(U.num(etapa.prob))}/></${Field}>
        <${Field} c="3" label="Valor estimado (R$)"><${Money} value=${f.valorEstimado} onChange=${v => set('valorEstimado', v)}/></${Field}>
        <${Field} c="3" label="Previsão de fechamento"><${Inp} type="date" value=${f.previsaoFechamento} onChange=${v => set('previsaoFechamento', v)}/></${Field}>
        <${Field} c="3" label="Etapa atual"><div class="fn-static">${etapa.nome || '—'}</div></${Field}>
      </div></div>
      ${p ? html`<div class="form-section"><h4>Status e valores da proposta ${p.codigo}<span class="spacer"></span><${Btn} sm icon="edit" onClick=${() => CRM.abrir('propostaForm', { id: p.id })}>Editar valores</${Btn}></h4>
        <${KV} itens=${[
          ['Status da proposta', html`<${Status} s=${R.resultado(p)} label=${rotuloStatus(p)}/>`],
          ['Data de envio', U.data(p.dataEnvio)],
          ['Valor proposto', html`<b class="num">${valProposto ? U.brl(valProposto) : '—'}</b>`],
          [gc ? 'Valor fechado / teto máx.' : 'Valor fechado', p.valorFechado ? html`<b class="num">${U.brl(p.valorFechado)}</b>` : ''],
          ['Fechado consolidado / firme', p.valorConsolidado ? U.brl(p.valorConsolidado) : ''],
          ['Data de fechamento', U.data(p.dataPedido || p.dataDecisao)],
          ['Nº da OC / contrato do cliente', p.ocCliente],
          R.resultado(p) === 'perdida' && ['Motivo da perda', R.nomeLista(p.motivoPerdaId)],
        ]}/>
        ${Object.keys(p.valores || {}).length > 0 && html`<div class="fn-linhas">${Object.entries(p.valores).map(([k, v]) => html`<div key=${k}><span>${R.nomeLista(k) || k}</span><b class="num">${U.brl(v)}</b></div>`)}</div>`}
        <div class="fn-sub">Margens</div>
        <${KV} itens=${[['Margem meta', pct(p.margemMeta)], ['Margem proposta', abaixoMeta(p) ? html`<span class="delta-down">${pct(p.margemProposta)} — abaixo da meta</span>` : pct(p.margemProposta)], ['Margem fechada', pct(p.margemFechada)]]}/>
        ${abaixoMeta(p) && html`<div class=${'notice mt ' + (p.justificativaMargem ? '' : 'warn')}><${Icon} n="alert" s=${15}/><div><b>Justificativa de desvio de margem${p.justificativaMargem ? '' : ' (obrigatória)'}:</b> ${p.justificativaMargem || 'não informada — exigida para avançar para "Análise do cliente".'}</div></div>`}
      </div>` : html`<div class="notice mb"><${Icon} n="file" s=${15}/><div>Os valores proposto e fechado, o status e as margens ficam na proposta. Gere a proposta para preenchê-los.</div></div>`}
      <div class="form-section"><h4><${Icon} n="life" s=${14}/> Contrato guarda-chuva</h4>
        ${gc ? html`<div>
            <div class="row small"><b>${gc.numero}</b><span class="muted">${gc.descricao}</span><span class="spacer"></span><${Status} s=${R.situacaoContrato(gc)}/></div>
            <div class="fn-ct">
              <div><span>Teto</span><b class="num">${U.brl(consumo.teto)}</b></div><div><span>Consumido</span><b class="num">${U.brl(consumo.consumido)}</b></div><div><span>Saldo</span><b class=${'num' + (consumo.saldo < 0 ? ' delta-down' : '')}>${U.brl(consumo.saldo)}</b></div><div><span>Vigência</span><b>${U.data(gc.vigenciaInicio)} a ${U.data(gc.vigenciaFim)}</b></div>
            </div>
            <${UI.Bar} v=${consumo.pct} cor=${consumo.pct > 1 ? 'var(--red)' : consumo.pct > .85 ? 'var(--amber)' : 'var(--navy)'}/>
            ${consumo.saldo < 0 && html`<div class="notice err mt"><${Icon} n="alert" s=${15}/>Atenção: as demandas excederam o teto do contrato.</div>`}
            <div class="fn-sub">Demandas acionadas (${consumo.demandas.length + (gc.demandasLegado || []).length})</div>
            ${consumo.demandas.map(d => html`<div key=${d.id} class="list-item fn-click" onClick=${() => CRM.abrir('propostaDetalhe', { id: d.id })}><span class="fn-cod">${d.codigo}</span><span class="small ellipsis">${d.descricao}</span><span class="spacer"></span><span class="small muted">${U.data(d.dataEntrada)}</span><b class="small num">${U.brl(R.valorAprovado(d) || R.valorTotal(d))}</b><${Status} s=${R.resultado(d)}/></div>`)}
            ${(gc.demandasLegado || []).map((d, i) => html`<div key=${'l' + i} class="list-item"><span class="fn-cod">${(gc.numero || 'COD') + '_D' + String(i + 1).padStart(2, '0')}</span><span class="small ellipsis">${d.descricao}</span><span class="spacer"></span><span class="small muted">${U.data(d.data)}</span><b class="small num">${U.brl(d.valor)}</b><${Badge}>R17</${Badge}></div>`)}
            ${!consumo.demandas.length && !(gc.demandasLegado || []).length && html`<div class="small muted">Nenhuma demanda registrada. Cada demanda é uma proposta vinculada ao contrato e debita o saldo quando aprovada.</div>`}
            <div class="row mt"><${Btn} sm icon="contract" onClick=${() => CRM.abrir('contrato', { id: gc.id })}>Abrir contrato</${Btn}><${Btn} sm icon="plus" onClick=${() => CRM.abrir('propostaForm', { inicial: { clienteId: gc.clienteId, sedeId: gc.sedeId, contratoId: gc.id, vendedorId: gc.vendedorId, descricao: 'Demanda — contrato ' + gc.numero } })}>Demanda</${Btn}></div>
          </div>`
        : ctDem ? html`<div class="row"><span class="small">Esta proposta é uma demanda do contrato <a href="#" onClick=${e => { e.preventDefault(); CRM.abrir('contrato', { id: ctDem.id }); }}><b>${ctDem.numero}</b></a> — ${ctDem.descricao}. Debita o saldo do contrato-mãe ao ser aprovada.</span></div>`
        : html`<div class="row"><span class="small muted">Esta oportunidade não é contrato guarda-chuva nem demanda de contrato.</span><span class="spacer"></span>
            ${p && html`<${Btn} sm icon="link" onClick=${() => CRM.abrir('propostaForm', { id: p.id })} title="Selecione o contrato na proposta">Vincular a um contrato</${Btn}><${Btn} sm icon="life" onClick=${() => CRM.abrir('contrato', { inicial: { clienteId: p.clienteId, sedeId: p.sedeId, propostaOrigemId: p.id, numero: p.codigo, descricao: f.titulo, teto: p.valorFechado || valProposto || null, ocCliente: p.ocCliente || '', vendedorId: f.vendedorId, categoriaId: R.idLista('categoriaContrato', 'Guarda-chuva (por demanda)') || undefined } })}>Esta é a proposta-mãe (teto)</${Btn}>`}</div>`}
      </div>
      <div class="form-section"><h4><${Icon} n="wrench" s=${14}/> STO${faltaSto.length ? html`<${Badge} c="amber">ISO: pendente</${Badge}>` : html`<${Badge} c="green">ISO: completa</${Badge}>`}<span class="spacer"></span>${!stos.length && html`<${Btn} sm icon="plus" onClick=${abrirSto}>Criar STO</${Btn}>`}</h4>
        ${stos.map(s => { const fl = faltaNaSto(s); const rv = (s.revisoes || [])[(s.revisoes || []).length - 1]; return html`<div key=${s.id} class="list-item fn-click" onClick=${() => CRM.abrir('stoForm', { id: s.id })}><${Icon} n="wrench" s=${14}/><span class="small"><b>${s.numero}</b> — ${s.atividade}</span><span class="spacer"></span>${rv && html`<span class="small muted">Rev ${rv.rev}</span>`}${fl.length ? html`<${Badge} c="amber" title=${'Falta: ' + fl.join(', ')}>Incompleta (${fl.length})</${Badge}>` : html`<${Badge} c="green">Completa</${Badge}>`}<${Status} s=${s.situacao}/></div>`; })}
        ${!stos.length && html`<div class="small muted">Nenhuma STO vinculada. A STO completa é obrigatória (ISO 9001) antes de virar proposta.</div>`}
        ${stos.length > 0 && faltaSto.length > 0 && html`<div class="small muted mt">Falta: ${faltaSto.map(x => x.replace('STO: ', '')).join(', ')}.</div>`}
      </div>
      <div class="form-section"><h4>Histórico de etapas<span class="spacer"></span>${admin ? (orig.historicoEtapas || []).length > 1 && html`<${Btn} sm icon="restore" onClick=${desfazer}>Desfazer último</${Btn}>` : html`<span class="small muted" style=${{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>desfazer/editar requer modo administrador</span>`}</h4>
        ${(orig.historicoEtapas || []).map((h, i) => ({ h, i })).reverse().map(({ h, i }) => html`<div key=${i} class="list-item fn-hist"><span class="small muted num">${U.data(h.data)}</span><${Icon} n="right" s=${12}/><span class="small"><b>${R.nomeLista(h.etapaId) || '—'}</b>${h.usuario ? ' · ' + h.usuario : ''}</span><span class="spacer"></span>${admin && html`<${Btn} sm v="ghost" icon="x" title="Remover lançamento" onClick=${() => removerHist(i)}/>`}</div>`)}
        ${!(orig.historicoEtapas || []).length && html`<div class="small muted">Sem registros.</div>`}
      </div>`;

    const abaInter = html`<div>
      <div class="row mb"><${Btn} v="primary" icon="plus" onClick=${registrarInteracao}>Registrar interação</${Btn}><${Btn} icon="calendar" onClick=${agendar}>Agendar follow-up</${Btn}><span class="spacer"></span><span class="small muted">Interações são registradas como atividades na Agenda.</span></div>
      ${ativs.filter(a => a.status === 'A fazer').length > 0 && html`<div class="fn-sub">Pendentes</div>`}
      ${ativs.filter(a => a.status === 'A fazer').map(a => html`<div key=${a.id} class=${'fn-int pend' + (R.atrasada(a) ? ' atr' : '')} onClick=${() => CRM.abrir('atividade', { id: a.id })}>
        <div class="row"><${Badge} c=${R.atrasada(a) ? 'red' : 'amber'}>${a.categoria}</${Badge}><span class="small muted">${U.data(a.data)}${a.hora ? ' ' + a.hora : ''} · ${R.nomeUsuario(a.responsavelId)}</span></div><div>${a.titulo}</div></div>`)}
      ${interacoes.length > 0 && html`<div class="fn-sub">Realizadas (${interacoes.length})</div>`}
      ${interacoes.map(a => html`<div key=${a.id} class="fn-int" onClick=${() => CRM.abrir('atividade', { id: a.id })}>
        <div class="row"><${Badge}>${R.nomeLista(a.tipoAtividadeId) || a.categoria}</${Badge}><span class="small muted">${U.data(a.dataConclusao || a.data)} · ${R.nomeUsuario(a.responsavelId)}</span>${a.status === 'Cancelado' && html`<${Status} s="Cancelado"/>`}</div>
        <div>${a.descricao || a.titulo}</div>${a.resultado && html`<div class="small muted">${a.resultado}</div>`}</div>`)}
      ${!ativs.length && html`<div class="small muted">Nenhuma interação registrada.</div>`}
    </div>`;

    const titulo = (p ? p.codigo + ' · ' : '') + orig.titulo;
    const localTxt = (() => { const l = localOp(orig); return l.cidade ? ` · ${l.cidade}/${l.uf}` : ''; })();
    return html`<${Modal} size="lg" icon="columns" title=${titulo} sub=${R.nomeCliente(orig.clienteId) + localTxt + ' · ' + R.nomeUsuario(orig.vendedorId)} onClose=${onClose}
      footer=${html`<${Btn} v="danger" icon="trash" onClick=${excluir}>Excluir</${Btn}><div class="spacer"></div>
        ${sujo && html`<span class="small muted">Alterações não salvas</span>`}
        <${Btn} onClick=${onClose}>Fechar</${Btn}>
        <${Btn} icon="copy" onClick=${clonar} title="Cria uma nova oportunidade copiando esta, a proposta e a STO (dados técnicos), com código novo e ciclo zerado">Clonar + STO</${Btn}>
        <${Btn} icon="wrench" onClick=${abrirSto}>${sto ? 'Abrir STO' : 'Criar STO'}</${Btn}>
        <${Btn} v="primary" icon="check" onClick=${() => salvar(true)}>Salvar</${Btn}>`}>
      ${resumo}
      <${Tabs} value=${tab} onChange=${setTab} options=${[{ v: 'dados', l: 'Dados' }, { v: 'etapa', l: 'Estágio e valores' }, { v: 'int', l: 'Interações', n: ativs.length }]}/>
      ${tab === 'dados' && abaDados}${tab === 'etapa' && abaEtapa}${tab === 'int' && abaInter}
    </${Modal}>`;
  }
  CRM.MODAIS.oportunidade = Oportunidade;

  /* =========================================================
     Indicadores do funil
     ========================================================= */
  function IndicadoresFunil() {
    DB.useDB();
    const { f, set, limpar, ativos } = UI.useFiltros({ ...F0, capex: false }, 'funilI');
    const todas = useMemo(() => filtrarOps(f, 'ind'), [DB.version, f]);
    const abertas = todas.filter(o => R.situacaoOp(o) === 'Aberta');
    const etapas = R.etapas();
    const pipe = U.sum(abertas, R.valorOp), pond = U.sum(abertas, o => R.valorOp(o) * R.probOp(o) / 100);
    // conversão histórica (decididas nos últimos 24 meses), no mesmo recorte de consultas/Capex
    const lim = U.addMeses(U.hoje(), -24);
    const decid = useMemo(() => filtrarOps({ ...F0, consultas: f.consultas, capex: f.capex }, 'ind').filter(o => R.situacaoOp(o) !== 'Aberta' && (o.criadoEm || '').slice(0, 10) >= lim), [DB.version, f.consultas, f.capex]);
    const winHist = U.div(decid.filter(o => R.situacaoOp(o) === 'Ganha').length, decid.length);
    // projeção calibrada (mesma do Dashboard): estágio + segmento + unidade de negócio, todo o histórico
    const projCal = useMemo(() => {
      if (!CRM.registrosComerciais || !CRM.calibracaoHistorica) return null;
      const regs = CRM.registrosComerciais(); const cal = CRM.calibracaoHistorica(regs.filter(r => !r.consulta && !r.capex && !r.sto));
      const mapa = Object.fromEntries(regs.map(r => [r.id, r]));
      return U.sum(abertas, o => { const r = mapa[o.id]; return r ? r.valorFunil * cal.p(r) : R.valorOp(o) * cal.winHist; });
    }, [DB.version, f]);
    // funil no formato da planilha: frequência por etapa + acumulado (todas as oportunidades do filtro, inclusive perdidas)
    const linhasFunil = etapas.map(e => { const l = todas.filter(o => o.etapaId === e.id); return { id: e.id, ordem: e.ordem, nome: e.nome, freq: l.length, valor: U.sum(l, R.valorOp) }; });
    const maxOrd = o => Math.max(R.ordemEtapa(o.etapaId), ...(o.historicoEtapas || []).map(h => R.ordemEtapa(h.etapaId)));
    const alc = etapas.map(e => todas.filter(o => maxOrd(o) >= e.ordem).length);
    const conv = etapas.map((e, i) => ({ nome: e.nome, alcancaram: alc[i], conv: i === 0 ? null : U.div(alc[i], alc[i - 1]) }));
    const porVend = G.topN(abertas, o => o.vendedorId, R.nomeUsuario, R.valorOp, 12).map(x => ({ ...x, pond: U.sum(x.regs, o => R.valorOp(o) * R.probOp(o) / 100) }));
    const h = U.hoje();
    const prev = Array.from({ length: 12 }, (_, i) => { const d = U.addMeses(h.slice(0, 8) + '01', i); const k = d.slice(0, 7); const l = abertas.filter(o => (o.previsaoFechamento || '').slice(0, 7) === k); return { nome: U.MESES[Number(k.slice(5, 7)) - 1] + '/' + k.slice(2, 4), valor: U.sum(l, R.valorOp), pond: U.sum(l, o => R.valorOp(o) * R.probOp(o) / 100), qtd: l.length }; });
    const semPrev = abertas.filter(o => !o.previsaoFechamento).length;
    const semFollow = useMemo(() => { const c = new Set(DB.all('atividades').filter(a => a.status === 'A fazer' && a.oportunidadeId).map(a => a.oportunidadeId)); return abertas.filter(o => !c.has(o.id)).length; }, [DB.version, abertas.length]);
    const ganhas = todas.filter(o => R.situacaoOp(o) === 'Ganha'), perdidas = todas.filter(o => R.situacaoOp(o) === 'Perdida');
    return html`<div>
      <${FiltrosFunil} f=${f} set=${set} limpar=${limpar} ativos=${ativos} modo="ind"/>
      <div class="grid g5">
        <${Kpi} label="Oportunidades abertas" value=${U.int(abertas.length)} foot=${todas.length + ' no total do filtro · ' + semFollow + ' sem follow-up'}/>
        <${Kpi} label="Valor do pipeline" value=${U.brlK(pipe)} accent/>
        <${Kpi} label="Pipeline ponderado" value=${U.brlK(pond)} foot="valor × probabilidade da etapa"/>
        <${Kpi} label="Projeção pelo histórico" value=${U.brlK(projCal !== null ? projCal : pipe * winHist)} foot=${projCal !== null ? 'conversão por estágio, segmento e unid. de negócio' : 'conversão real 24 meses: ' + U.pct(winHist)}/>
        <${Kpi} label="Ganhas / perdidas" value=${ganhas.length + ' / ' + perdidas.length} small foot=${'taxa de ganho: ' + U.pct(U.div(ganhas.length, ganhas.length + perdidas.length))}/>
      </div>
      <${Card} className="mt" title="Funil de vendas" sub="Frequência = oportunidades paradas na etapa · acumulados = chegaram até a etapa ou além · respeita os filtros (use Situação para tirar as perdidas) · clique nos números">
        <${G.FunilTabela} linhas=${linhasFunil} onClick=${(x, modo) => CRM.abrir('funilLista', { titulo: x.nome + (modo === 'acum' ? ' (acumulado)' : ''), ids: todas.filter(o => modo === 'acum' ? R.ordemEtapa(o.etapaId) >= x.ordem : o.etapaId === x.id).map(o => o.id) })}/></${Card}>
      <div class="grid g2 mt">
        <${Card} title="Conversão entre etapas" sub="Oportunidades que alcançaram cada etapa (histórico de movimentação)" pad=${false}>
          <${Table} rows=${conv.map((c, i) => ({ ...c, id: i }))} pageSize=${20} cols=${[{ k: 'nome', t: 'Etapa', nosort: true }, { k: 'alcancaram', t: 'Alcançaram', al: 'r', nosort: true }, { k: 'conv', t: 'Conversão da etapa anterior', al: 'r', nosort: true, r: c => c.conv === null ? '—' : html`<div class="row" style=${{ justifyContent: 'flex-end', flexWrap: 'nowrap' }}><span class="num">${U.pct(c.conv)}</span><div style=${{ width: 80 }}><${UI.Bar} v=${c.conv}/></div></div>` }]}/></${Card}>
        <${Card} title="Pipeline por responsável"><${G.Barras} horizontal data=${porVend} series=${[{ k: 'valor', l: 'Pipeline', cor: G.CINZA }, { k: 'pond', l: 'Ponderado', cor: G.NAVY }]} fmt="brl" legenda h=${260} larguraEixo=${150}/></${Card}>
        <${Card} title="Previsão de fechamento — próximos 12 meses" sub=${semPrev + ' oportunidade(s) abertas sem previsão de fechamento informada'}><${G.Barras} data=${prev} series=${[{ k: 'valor', l: 'Valor', cor: G.CINZA }, { k: 'pond', l: 'Ponderado', cor: G.ORANGE }]} fmt="brl" legenda h=${260}/></${Card}>
      </div>
      <${Card} className="mt" title="Principais oportunidades abertas" pad=${false}><${Table} rows=${abertas} pageSize=${10} sortInicial=${{ k: 'valor', d: 'desc' }} onRow=${o => CRM.abrir('oportunidade', { id: o.id })} cols=${[
        { k: 'cod', t: 'Código', v: o => (propPrincipal(o) || {}).codigo || '', r: o => html`<span class="fn-cod">${(propPrincipal(o) || {}).codigo || '—'}</span>` },
        { k: 'titulo', t: 'Oportunidade' }, { k: 'cli', t: 'Cliente', v: o => R.nomeCliente(o.clienteId), r: o => R.nomeCliente(o.clienteId) }, { k: 'etapa', t: 'Etapa', v: o => R.ordemEtapa(o.etapaId), r: o => R.nomeLista(o.etapaId) },
        { k: 'vend', t: 'Responsável', r: o => R.curtoUsuario(o.vendedorId) }, { k: 'prob', t: 'Prob.', al: 'r', v: R.probOp, r: o => R.probOp(o) + '%' }, { k: 'valor', t: 'Valor', al: 'r', v: R.valorOp, r: o => U.brl(R.valorOp(o)) }, { k: 'dias', t: 'Dias na etapa', al: 'r', v: diasNaEtapa, r: diasNaEtapa }]}/></${Card}>
    </div>`;
  }

  /** Lista de oportunidades (clique no funil). */
  function FunilLista({ titulo, ids, onClose }) {
    DB.useDB();
    const rows = (ids || []).map(id => DB.get('oportunidades', id)).filter(Boolean);
    return html`<${Modal} size="xl" icon="columns" title=${titulo} sub=${rows.length + ' oportunidade(s) · ' + U.brl(U.sum(rows, R.valorOp)) + ' · clique para abrir'} onClose=${onClose}>
      <${Table} rows=${rows} pageSize=${25} compact sortInicial=${{ k: 'valor', d: 'desc' }} onRow=${o => CRM.abrir('oportunidade', { id: o.id })} cols=${[
        { k: 'cod', t: 'Código', v: o => (propPrincipal(o) || {}).codigo || '', r: o => html`<span class="fn-cod">${(propPrincipal(o) || {}).codigo || '—'}</span>` },
        { k: 'cli', t: 'Cliente', v: o => R.nomeCliente(o.clienteId), r: o => html`<b>${R.nomeCliente(o.clienteId)}</b>` }, { k: 'titulo', t: 'Oportunidade' },
        { k: 'etapa', t: 'Etapa', v: o => R.ordemEtapa(o.etapaId), r: o => R.nomeLista(o.etapaId) }, { k: 'sit', t: 'Situação', v: R.situacaoOp, r: o => html`<${Status} s=${R.situacaoOp(o)}/>` },
        { k: 'vend', t: 'Responsável', r: o => R.curtoUsuario(o.vendedorId) }, { k: 'valor', t: 'Valor', al: 'r', v: R.valorOp, r: o => U.brl(R.valorOp(o)) }]}/>
    </${Modal}>`;
  }
  CRM.MODAIS.funilLista = FunilLista;

  Object.assign(CRM.ROTAS, { 'funil/kanban': Kanban, 'funil/indicadores': IndicadoresFunil });
})();
