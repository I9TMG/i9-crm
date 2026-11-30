/* =========================================================
   CLIENTES — visão comercial, ficha do cliente e indicadores
   (usa exclusivamente o cadastro mestre de Cadastros)
   ========================================================= */
(function () {
  const { html } = CRM.U; const U = CRM.U, DB = CRM.DB, R = CRM.R, UI = CRM.UI, G = CRM.G;
  const { useState, useMemo } = React;
  const { Btn, Modal, Badge, Icon, Card, Table, Filtros, FSel, FBusca, Status, Kpi, Tabs, Seg, Field, Inp } = UI;

  /* ---------- Resumo comercial por cliente (cache por versão; ignora linhas de exemplo) ---------- */
  let cv = -1, cres = {};
  R.resumoClientes = () => {
    if (cv === DB.version) return cres; const m = {};
    const get = id => (m[id] = m[id] || { abertas: 0, pipeline: 0, orcado: 0, aprovado: 0, nProp: 0, nGanha: 0, nPerdida: 0, ultima: '', contratosVig: 0 });
    R.reais('propostas').forEach(p => { if (p.arquivada) return; const r = get(p.clienteId); const v = R.valorTotal(p); const res = R.resultado(p);
      r.nProp++; r.orcado += v; if (res === 'aberta') { r.abertas++; r.pipeline += v; } if (res === 'ganha') { r.nGanha++; r.aprovado += R.valorAprovado(p); } if (res === 'perdida') r.nPerdida++;
      const d = p.dataPedido || p.dataEnvio || p.dataEntrada; if (d && d > r.ultima) r.ultima = d; });
    R.reais('atividades').forEach(a => { if (!a.clienteId || a.status !== 'Feito') return; const r = get(a.clienteId); const d = a.dataConclusao || a.data; if (d && d > r.ultima && d <= U.hoje()) r.ultima = d; });
    R.reais('prospeccoes').forEach(p => { if (!p.clienteId) return; const r = get(p.clienteId); const d = p.dataRealizada || p.dataAtualizacao; if (d && d > r.ultima && d <= U.hoje()) r.ultima = d; });
    R.reais('contratos').forEach(c => { if (R.situacaoContrato(c) === 'Vigente') get(c.clienteId).contratosVig++; });
    cres = m; cv = DB.version; return m;
  };
  const vazio = { abertas: 0, pipeline: 0, orcado: 0, aprovado: 0, nProp: 0, nGanha: 0, nPerdida: 0, ultima: '', contratosVig: 0 };
  const rs = id => R.resumoClientes()[id] || vazio;

  /* ---------- Pequenos componentes de exibição ---------- */
  const SegTag = ({ id, sm }) => id ? html`<span class=${'seg-tag' + (sm ? ' sm' : '')} style=${{ '--c': R.corSegmento(id) }}><i></i>${R.nomeLista(id)}</span>` : html`<span class="muted">—</span>`;
  const Exemplo = () => html`<${Badge} c="violet" title="Linha de teste: não entra em contagens nem indicadores">Exemplo</${Badge}>`;
  const ddmm = s => (s && s.length >= 10 ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—');
  /** Dias até o próximo aniversário (0 = hoje). */
  const diasAniv = s => {
    if (!s || s.length < 10) return null; const h = U.hoje(); const ano = Number(h.slice(0, 4));
    let alvo = ano + s.slice(4, 10); if (alvo < h) alvo = (ano + 1) + s.slice(4, 10);
    return U.dias(h, alvo);
  };
  const linkUrl = u => (/^https?:\/\//i.test(u) ? u : 'https://' + u);
  const nomeCliente = c => html`<div class="cl-nome"><b>${c.nomeFantasia}</b>${c.exemplo && html` <${Exemplo}/>`}${c.razaoSocial && c.razaoSocial !== c.nomeFantasia && html`<div class="small muted ellipsis">${c.razaoSocial}</div>`}</div>`;

  /* ---------- Lista de clientes ---------- */
  function ClientesLista() {
    DB.useDB();
    const { f, set, limpar, ativos } = UI.useFiltros({ q: '', seg: '', origem: '', regiao: '', cidade: '', uf: '', status: '', vend: '', mov: '' }, 'clientes');
    const [modo, setModo] = useState(() => { try { return sessionStorage.getItem('cli:modo') || 'lista'; } catch (e) { return 'lista'; } });
    const mudarModo = v => { setModo(v); try { sessionStorage.setItem('cli:modo', v); } catch (e) { } };
    const res = R.resumoClientes(); const idx = R.idx();
    const rows = useMemo(() => {
      const t = U.normTxt(f.q); const dg = U.soDigitos(f.q); const c12 = U.addMeses(U.hoje(), -12); const cid = U.normTxt(f.cidade);
      return DB.all('clientes').filter(c => {
        const r = res[c.id] || vazio; const sedes = idx.sedesPorCliente[c.id] || [];
        return (!t || U.normTxt([c.nomeFantasia, c.razaoSocial, c.codigo].join(' ')).includes(t) || (dg.length >= 3 && [c.cnpj].concat(sedes.map(s => s.cnpj)).some(x => U.soDigitos(x).includes(dg))))
          && (!f.seg || c.segmentoId === f.seg || (c.segmentosSecundarios || []).includes(f.seg)) && (!f.origem || c.origemId === f.origem)
          && (!f.regiao || U.regiao(c.uf) === f.regiao || sedes.some(s => U.regiao(s.uf) === f.regiao))
          && (!cid || U.normTxt(c.cidade).includes(cid) || sedes.some(s => U.normTxt(s.cidade).includes(cid)))
          && (!f.uf || c.uf === f.uf || sedes.some(s => s.uf === f.uf)) && (!f.status || c.status === f.status) && (!f.vend || c.vendedorId === f.vend) && R.doUsuario(c)
          && (!f.mov || (f.mov === 'andamento' ? r.abertas > 0 : f.mov === 'contrato' ? r.contratosVig > 0 : f.mov === 'fechado' ? r.nGanha > 0 : (!r.ultima || r.ultima < c12)));
      });
    }, [DB.version, f]);
    const reais = rows.filter(c => !c.exemplo);
    const nSedes = c => (idx.sedesPorCliente[c.id] || []).filter(s => s.ativo !== false).length;
    const nCont = c => (idx.contatosPorCliente[c.id] || []).filter(s => s.ativo !== false).length;
    const cols = [
      { k: 'codigo', t: 'Código', w: 80, r: c => html`<span class="small num muted">${c.codigo || '—'}</span>` },
      { k: 'nome', t: 'Cliente', v: c => c.nomeFantasia, r: nomeCliente },
      { k: 'seg', t: 'Segmento', v: c => R.nomeLista(c.segmentoId), r: c => html`<span class="row" style=${{ gap: 4, flexWrap: 'nowrap' }}><${SegTag} id=${c.segmentoId} sm/>${(c.segmentosSecundarios || []).length > 0 && html`<span class="small muted" title=${(c.segmentosSecundarios || []).map(R.nomeLista).join(', ')}>+${c.segmentosSecundarios.length}</span>`}</span>` },
      { k: 'local', t: 'Cidade/UF', v: c => (c.uf || '') + (c.cidade || ''), r: c => html`<span class="small">${[c.cidade, c.uf].filter(Boolean).join('/') || '—'}</span>` },
      { k: 'sedes', t: 'Sedes', al: 'r', v: nSedes, r: c => html`<span class="num">${nSedes(c)}</span>` },
      { k: 'cts', t: 'Contatos', al: 'r', v: nCont, r: c => html`<span class="num">${nCont(c)}</span>` },
      { k: 'status', t: 'Status', v: c => c.status, r: c => html`<${Status} s=${c.status}/>` },
      { k: 'vend', t: 'Responsável', v: c => R.nomeUsuario(c.vendedorId), r: c => html`<span class="small">${R.curtoUsuario(c.vendedorId) || '—'}</span>` },
      { k: 'pipe', t: 'Pipeline aberto', al: 'r', v: c => rs(c.id).pipeline, r: c => rs(c.id).abertas ? html`<span class="num strong">${U.brlK(rs(c.id).pipeline)}</span> <span class="muted small">(${rs(c.id).abertas})</span>` : html`<span class="muted">—</span>` },
      { k: 'orc', t: 'Total orçado', al: 'r', v: c => rs(c.id).orcado, r: c => rs(c.id).orcado ? html`<span class="num" style=${{ color: 'var(--text-2)' }}>${U.brlK(rs(c.id).orcado)}</span>` : html`<span class="muted">—</span>` },
      { k: 'apr', t: 'Total fechado', al: 'r', v: c => rs(c.id).aprovado, r: c => rs(c.id).aprovado ? html`<span class="num strong" style=${{ color: 'var(--green)' }}>${U.brlK(rs(c.id).aprovado)}</span>` : html`<span class="muted">—</span>` },
      { k: 'ult', t: 'Última mov.', v: c => rs(c.id).ultima, r: c => html`<span class="small">${U.data(rs(c.id).ultima)}</span>` },
    ];
    const exportar = () => U.exportarExcel('Clientes_' + U.hoje() + '.xlsx', [{ nome: 'Clientes', linhas: rows, colunas: [{ t: 'Código', v: c => c.codigo }, { t: 'Cliente', v: c => c.nomeFantasia }, { t: 'Razão social', v: c => c.razaoSocial }, { t: 'Segmento', v: c => R.nomeLista(c.segmentoId) }, { t: 'Segmentos adicionais', v: c => (c.segmentosSecundarios || []).map(R.nomeLista).join(', ') }, { t: 'Origem', v: c => R.nomeLista(c.origemId) }, { t: 'Cidade', v: c => c.cidade }, { t: 'UF', v: c => c.uf }, { t: 'Região', v: c => U.regiao(c.uf) }, { t: 'Sedes', v: nSedes }, { t: 'Contatos', v: nCont }, { t: 'Responsável', v: c => R.nomeUsuario(c.vendedorId) }, { t: 'Status', v: c => c.status },
      { t: 'Propostas', v: c => rs(c.id).nProp }, { t: 'Em andamento', v: c => rs(c.id).abertas }, { t: 'Pipeline aberto (R$)', v: c => rs(c.id).pipeline }, { t: 'Total orçado (R$)', v: c => rs(c.id).orcado }, { t: 'Total fechado (R$)', v: c => rs(c.id).aprovado }, { t: 'Última movimentação', v: c => rs(c.id).ultima }, { t: 'Exemplo (teste)', v: c => c.exemplo ? 'Sim' : '' }] }]);
    const abrir = c => CRM.abrir('clienteFicha', { id: c.id });
    const grupos = modo === 'vend' ? U.groupBy(rows, c => c.vendedorId || '') : null;
    const somaPipe = l => U.sum(l.filter(c => !c.exemplo), c => rs(c.id).pipeline), somaFech = l => U.sum(l.filter(c => !c.exemplo), c => rs(c.id).aprovado);
    return html`<div>
      <${Filtros} ativos=${ativos} limpar=${limpar} right=${html`<${Seg} value=${modo} onChange=${mudarModo} options=${[{ v: 'lista', l: 'Lista' }, { v: 'vend', l: 'Agrupar por vendedor' }]}/>
        <${Btn} icon="merge" onClick=${() => CRM.abrir('clienteMesclar', {})} title="Unir dois cadastros do mesmo cliente">Mesclar</${Btn}><${Btn} icon="download" onClick=${exportar}>Excel</${Btn}><${Btn} v="primary" icon="plus" onClick=${() => CRM.abrir('clienteForm', {})}>Novo cliente</${Btn}>`}>
        <${FBusca} value=${f.q} onChange=${v => set('q', v)} placeholder="Nome, razão social, código ou CNPJ"/>
        <${FSel} label="Segmento" value=${f.seg} onChange=${v => set('seg', v)} options=${R.opts('segmento')}/>
        <${FSel} label="Origem" value=${f.origem} onChange=${v => set('origem', v)} options=${R.opts('origem')}/>
        <${FSel} label="Responsável" value=${f.vend} onChange=${v => set('vend', v)} options=${R.optsUsuarios()}/>
        <${FSel} label="Região" value=${f.regiao} onChange=${v => set('regiao', v)} options=${U.REGIOES} todos="Todas"/>
        <${FSel} label="Estado" value=${f.uf} onChange=${v => set('uf', v)} options=${U.UFS}/>
        <${Field} label="Cidade"><${Inp} value=${f.cidade} onChange=${v => set('cidade', v)} placeholder="Cidade da sede"/></${Field}>
        <${FSel} label="Situação" value=${f.status} onChange=${v => set('status', v)} options=${R.STATUS_CLIENTE} todos="Todas"/>
        <${FSel} label="Movimentação" value=${f.mov} onChange=${v => set('mov', v)} todos="Todas" options=${[{ v: 'andamento', l: 'Com propostas em andamento' }, { v: 'fechado', l: 'Com negócios fechados' }, { v: 'contrato', l: 'Com contrato vigente' }, { v: 'sem', l: 'Sem movimentação há 12 meses' }]}/>
      </${Filtros}>
      <div class="cl-resumo mb">
        <div><span>Clientes</span><b>${U.int(reais.length)}</b><small>${reais.filter(c => c.status === 'Ativo').length} ativos · ${reais.filter(c => c.status === 'Prospect').length} prospects</small></div>
        <div><span>Com propostas em andamento</span><b>${U.int(reais.filter(c => rs(c.id).abertas).length)}</b><small>${U.int(U.sum(reais, c => rs(c.id).abertas))} propostas</small></div>
        <div><span>Pipeline aberto</span><b class="num">${U.brlK(somaPipe(rows))}</b><small>soma das propostas em andamento</small></div>
        <div><span>Total orçado</span><b class="num">${U.brlK(U.sum(reais, c => rs(c.id).orcado))}</b><small>todas as propostas</small></div>
        <div class="ok"><span>Total fechado</span><b class="num">${U.brlK(somaFech(rows))}</b><small>propostas aprovadas</small></div>
      </div>
      ${modo === 'lista' ? html`<${Card} className="cl-tbl" pad=${false} title=${U.int(reais.length) + ' cliente(s)'} sub="Clique em um cliente para abrir a ficha"><${Table} cols=${cols} rows=${rows} sortInicial=${{ k: 'pipe', d: 'desc' }} onRow=${abrir}/></${Card}>`
        : html`${rows.length === 0 && html`<${Card}><div class="empty">Nenhum cliente encontrado.</div></${Card}>`}
          ${Object.keys(grupos).sort((a, b) => (!a) - (!b) || grupos[b].length - grupos[a].length || U.cmp(R.nomeUsuario(a), R.nomeUsuario(b))).map(v => html`<div key=${v} class="card cl-grupo cl-tbl mb">
            <div class="cl-grupo-h"><span class="avatar sm">${U.iniciais(R.nomeUsuario(v) || '?')}</span><div><b>${R.nomeUsuario(v) || 'Sem responsável'}</b><div class="small muted">${grupos[v].filter(c => !c.exemplo).length} cliente(s) · ${grupos[v].filter(c => !c.exemplo && rs(c.id).abertas).length} com propostas em andamento</div></div>
              <div class="spacer"></div><div class="cl-grupo-v"><span>Pipeline</span><b class="num">${U.brlK(somaPipe(grupos[v]))}</b></div><div class="cl-grupo-v ok"><span>Fechado</span><b class="num">${U.brlK(somaFech(grupos[v]))}</b></div></div>
            <${Table} cols=${cols.filter(c => c.k !== 'vend')} rows=${grupos[v]} pageSize=${15} sortInicial=${{ k: 'pipe', d: 'desc' }} onRow=${abrir}/></div>`)}`}
    </div>`;
  }

  /* ---------- Ficha do cliente ---------- */
  function ClienteFicha({ id, aba: abaInicial, onClose }) {
    DB.useDB();
    const c = DB.get('clientes', id); const [aba, setAba] = useState(abaInicial || 'resumo'); const [qCt, setQCt] = useState('');
    if (!c) return html`<${Modal} title="Cliente não encontrado" onClose=${onClose}>O cadastro pode ter sido mesclado ou excluído.</${Modal}>`;
    const idx = R.idx(); const r = c.exemplo ? calcExemplo(id) : rs(id);
    const props = (idx.propostasPorCliente[id] || []).filter(p => !p.arquivada).sort((a, b) => U.cmp(b.dataEntrada, a.dataEntrada));
    const opps = (idx.oppsPorCliente[id] || []).slice().sort((a, b) => U.cmp(b.criadoEm, a.criadoEm));
    const oppsAbertas = opps.filter(o => R.situacaoOp(o) === 'Aberta'), oppsHist = opps.filter(o => R.situacaoOp(o) !== 'Aberta');
    const stos = idx.stosPorCliente[id] || []; const prosp = idx.prospPorCliente[id] || [];
    const ativs = (idx.atividadesPorCliente[id] || []).slice().sort((a, b) => U.cmp(b.data, a.data)); const cts = idx.contratosPorCliente[id] || [];
    const sedes = (idx.sedesPorCliente[id] || []).slice().sort((a, b) => (a.ativo === false) - (b.ativo === false) || U.cmp(a.nome, b.nome));
    const contatos = (idx.contatosPorCliente[id] || []).slice().sort((a, b) => (a.ativo === false) - (b.ativo === false) || (b.principal ? 1 : 0) - (a.principal ? 1 : 0) || U.cmp(a.nome, b.nome));
    const principal = contatos.find(t => t.principal && t.ativo !== false) || contatos.find(t => t.ativo !== false);
    const nomeSede = sid => { const s = sedes.find(x => x.id === sid); return s ? s.nome : '—'; };
    const conv = U.div(r.nGanha, r.nGanha + r.nPerdida);
    const pend = ativs.filter(a => a.status === 'A fazer').sort((a, b) => U.cmp(a.data, b.data));
    const anivs = contatos.filter(t => t.ativo !== false && t.aniversario).map(t => ({ t, d: diasAniv(t.aniversario) })).filter(x => x.d !== null && x.d <= 30).sort((a, b) => a.d - b.d);
    const credVenc = c.validadeCredito && c.validadeCredito < U.hoje();
    const hist = [].concat(
      props.map(p => ({ data: p.dataEntrada, acao: 'Proposta ' + p.codigo + ' recebida', detalhe: p.descricao })),
      props.filter(p => p.dataEnvio).map(p => ({ data: p.dataEnvio, acao: 'Proposta ' + p.codigo + ' enviada', detalhe: U.brl(R.valorTotal(p)) })),
      props.filter(p => R.resultado(p) !== 'aberta' && (p.dataPedido || p.atualizadoEm)).map(p => ({ data: p.dataPedido || (p.atualizadoEm || '').slice(0, 10), acao: 'Proposta ' + p.codigo + ' — ' + p.status, detalhe: R.resultado(p) === 'ganha' ? U.brl(R.valorAprovado(p)) : R.nomeLista(p.motivoPerdaId) })),
      ativs.filter(a => a.status === 'Feito').map(a => ({ data: a.dataConclusao || a.data, acao: a.categoria + ': ' + a.titulo, detalhe: a.resultado || a.descricao, usuario: R.nomeUsuario(a.responsavelId) })),
      prosp.map(p => ({ data: p.dataRealizada || p.dataPrevista || p.dataAtualizacao, acao: 'Prospecção — ' + (R.nomeLista(p.statusId) || ''), detalhe: [p.objetivo, p.resultado].filter(Boolean).join(' · ') })),
      DB.all('auditoria').filter(a => a.registroId === id).map(a => ({ data: a.data, acao: 'Cadastro: ' + a.acao, detalhe: a.resumo, usuario: a.usuario }))
    ).filter(x => x.data).sort((a, b) => U.cmp(b.data, a.data));
    const colsProp = [
      { k: 'codigo', t: 'Código', r: p => html`<span class="num small">${p.codigo}</span>` }, { k: 'dataEntrada', t: 'Entrada', r: p => U.data(p.dataEntrada) },
      { k: 'descricao', t: 'Descrição', r: p => html`<span class="ellipsis" style=${{ maxWidth: 320, display: 'inline-block' }}>${p.descricao}</span>${p.exemplo && html` <${Exemplo}/>`}` },
      { k: 'sede', t: 'Sede', v: p => nomeSede(p.sedeId), r: p => html`<span class="small">${nomeSede(p.sedeId)}</span>` },
      { k: 'cat', t: 'Tipo', v: p => p.categoria, r: p => p.categoria === 'CAPEX' ? html`<${Badge} c="violet">CAPEX</${Badge}>` : html`<span class="small">${(p.linhas || []).map(R.nomeLista).join(', ')}</span>` },
      { k: 'valor', t: 'Valor', al: 'r', v: R.valorTotal, r: p => html`<span class="num">${U.brl(R.valorTotal(p))}</span>` },
      { k: 'status', t: 'Status', r: p => html`<${Status} s=${p.categoria === 'CAPEX' ? (p.statusCapex || 'Capex') : p.status}/>` },
    ];
    const codigosOp = o => (idx.propostasPorOp[o.id] || []).filter(p => !p.arquivada).map(p => p.codigo).filter(Boolean).join(', ');
    const colsOpp = [
      { k: 'cod', t: 'Proposta', v: codigosOp, r: o => html`<span class="num small muted">${codigosOp(o) || '—'}</span>` },
      { k: 'titulo', t: 'Oportunidade', r: o => html`<span class="ellipsis" style=${{ maxWidth: 360, display: 'inline-block' }}>${o.titulo}</span>` },
      { k: 'etapa', t: 'Etapa', v: o => R.ordemEtapa(o.etapaId), r: o => html`<${Badge} c="navy">${R.nomeLista(o.etapaId) || '—'}</${Badge}>` },
      { k: 'sit', t: 'Situação', v: R.situacaoOp, r: o => html`<${Status} s=${R.situacaoOp(o)}/>` },
      { k: 'valor', t: 'Valor', al: 'r', v: R.valorOp, r: o => html`<span class="num">${U.brlK(R.valorOp(o))}</span>` },
      { k: 'criado', t: 'Criada em', v: o => o.criadoEm, r: o => U.data((o.criadoEm || '').slice(0, 10)) },
    ];
    const abaOpts = [{ v: 'resumo', l: 'Resumo' }, { v: 'sedes', l: 'Sedes', n: sedes.length }, { v: 'contatos', l: 'Contatos', n: contatos.length }, { v: 'opps', l: 'Oportunidades', n: opps.length }, { v: 'props', l: 'Propostas', n: props.length }, { v: 'sto', l: 'STO', n: stos.length }, { v: 'visitas', l: 'Visitas', n: prosp.length }, { v: 'contratos', l: 'Contratos', n: cts.length }, { v: 'agenda', l: 'Atividades', n: ativs.length }, { v: 'hist', l: 'Histórico' }];
    const qn = U.normTxt(qCt);
    const contatosVis = qn ? contatos.filter(t => U.normTxt([t.nome, t.cargo, t.email, t.area, t.papel, nomeSede(t.sedeId)].join(' ')).includes(qn)) : contatos;
    const kv = (rot, val) => html`<dt>${rot}</dt><dd>${val || html`<span class="muted">—</span>`}</dd>`;

    return html`<${Modal} size="xl" title=${c.nomeFantasia} sub=${'Ficha do cliente' + (c.codigo ? ' · ' + c.codigo : '')} icon="building" onClose=${onClose}
      footer=${html`<${Btn} icon="edit" onClick=${() => CRM.abrir('clienteForm', { id })}>Editar cadastro</${Btn}><${Btn} v="ghost" icon="merge" onClick=${() => CRM.abrir('clienteMesclar', { destino: id })} title="Unir um cadastro duplicado a este cliente">Mesclar</${Btn}><div class="spacer"></div>
        <${Btn} icon="calendar" onClick=${() => CRM.abrir('atividade', { inicial: { clienteId: id, categoria: 'Follow-up', titulo: 'Follow-up — ' + c.nomeFantasia } })}>Nova atividade</${Btn}>
        <${Btn} icon="compass" onClick=${() => CRM.abrir('prospeccaoForm', { inicial: { clienteId: id } })}>Nova visita</${Btn}>
        <${Btn} icon="columns" onClick=${() => CRM.abrir('oportunidade', { inicial: { clienteId: id, sedeId: (sedes[0] || {}).id || '', contatoId: principal ? principal.id : '', vendedorId: c.vendedorId, segmentoId: c.segmentoId, origemId: c.origemId } })}>Nova oportunidade</${Btn}>
        <${Btn} v="primary" icon="plus" onClick=${() => CRM.abrir('propostaForm', { inicial: { clienteId: id } })}>Nova proposta</${Btn}>`}>
      <div class="cf-head">
        <div class="avatar lg" style=${{ background: R.corSegmento(c.segmentoId) + '22', color: 'var(--navy)' }}>${U.iniciais(c.nomeFantasia)}</div>
        <div class="cf-head-b">
          <div class="cf-id">${c.razaoSocial && c.razaoSocial !== c.nomeFantasia ? html`<span>${c.razaoSocial}</span>` : null}${c.cnpj && html`<span>CNPJ ${c.cnpj}</span>`}${c.codigo && html`<span class="num">${c.codigo}</span>`}</div>
          <div class="cf-tags"><${Status} s=${c.status}/>${c.exemplo && html`<${Exemplo}/>`}<${SegTag} id=${c.segmentoId}/>${(c.segmentosSecundarios || []).map(s => html`<${SegTag} key=${s} id=${s} sm/>`)}</div>
          <div class="cf-meta">
            <span><${Icon} n="user" s=${13}/>${R.nomeUsuario(c.vendedorId) || 'Sem responsável'}</span>
            <span><${Icon} n="tag" s=${13}/>Origem: ${R.nomeLista(c.origemId) || '—'}</span>
            <span><${Icon} n="pin" s=${13}/>${[c.cidade, c.uf].filter(Boolean).join('/') || 'Sem cidade'}${sedes.length > 1 ? ' · ' + sedes.length + ' sedes' : ''}</span>
            ${c.dataCadastro && html`<span><${Icon} n="calendar" s=${13}/>Cliente desde ${U.data(c.dataCadastro)}</span>`}
            ${c.pastaNuvem && html`<a href=${linkUrl(c.pastaNuvem)} target="_blank" rel="noopener"><${Icon} n="external" s=${13}/>Pasta na nuvem</a>`}
            ${c.site && html`<a href=${linkUrl(c.site)} target="_blank" rel="noopener"><${Icon} n="link" s=${13}/>${c.site.replace(/^https?:\/\//, '')}</a>`}
          </div>
        </div>
        <div class="cf-head-n"><div><span>Pipeline aberto</span><b class="num">${U.brlK(r.pipeline)}</b></div><div class="ok"><span>Total fechado</span><b class="num">${U.brlK(r.aprovado)}</b></div></div>
      </div>
      <${Tabs} value=${aba} onChange=${setAba} options=${abaOpts}/>
      ${aba === 'resumo' && html`<div>
        ${c.exemplo && html`<div class="notice mb small"><${Icon} n="alert" s=${15}/>Cliente de EXEMPLO (teste): os valores abaixo são só demonstrativos e não entram nos indicadores.</div>`}
        <div class="grid g5">
          <${Kpi} label="Pipeline aberto" icon="trending" value=${U.brlK(r.pipeline)} small foot=${r.abertas + ' proposta(s) em andamento'}/>
          <${Kpi} label="Total orçado" icon="file" value=${U.brlK(r.orcado)} small foot=${r.nProp + ' proposta(s)'}/>
          <${Kpi} label="Total fechado (LTV)" icon="check" value=${U.brlK(r.aprovado)} small accent foot=${r.nGanha + ' aprovada(s)'}/>
          <${Kpi} label="Conversão" icon="target" value=${U.pct(conv)} foot=${r.nGanha + ' ganhas · ' + r.nPerdida + ' perdidas'}/>
          <${Kpi} label="Ticket médio" icon="chart" value=${U.brlK(U.div(r.aprovado, r.nGanha))} small foot=${'Última mov.: ' + U.data(r.ultima)}/>
        </div>
        <div class="cf-grid mt">
          <div class="cf-col">
            <${Card} title="Dados cadastrais" right=${html`<${Btn} sm v="ghost" icon="edit" onClick=${() => CRM.abrir('clienteForm', { id })}>Editar</${Btn}>`}><dl class="kv">
              ${kv('Razão social', c.razaoSocial)}${kv('Nome fantasia', c.nomeFantasia)}${kv('CNPJ', c.cnpj)}${kv('Código', c.codigo && html`<span class="num">${c.codigo}</span>`)}
              ${kv('Endereço', [c.endereco, c.cidade, c.uf, c.cep, c.pais].filter(Boolean).join(', '))}${kv('Telefone / e-mail', [c.telefone, c.email].filter(Boolean).join(' · '))}
              ${kv('Origem do lead', R.nomeLista(c.origemId))}${kv('Segmentos', [c.segmentoId].concat(c.segmentosSecundarios || []).filter(Boolean).map(R.nomeLista).join(', '))}
              ${kv('Cadastrado em', c.dataCadastro && U.data(c.dataCadastro))}
              <dt class="kv-sep">Crédito</dt><dd class="kv-sep"></dd>
              ${kv('Análise', c.analiseCredito && html`<${Badge} c=${/^Aprovado$/.test(c.analiseCredito) ? 'green' : /ressalva/.test(c.analiseCredito) ? 'amber' : /Reprovado/.test(c.analiseCredito) ? 'red' : ''}>${c.analiseCredito}</${Badge}>`)}
              ${kv('Limite', c.limiteCredito ? U.brl(c.limiteCredito) : '')}
              ${kv('Validade', c.validadeCredito && html`<span>${U.data(c.validadeCredito)} ${credVenc && html`<${Badge} c="red">vencida</${Badge}>`}</span>`)}
            </dl></${Card}>
            ${c.observacoes && html`<${Card} title="Observações" className="mt"><div class="small" style=${{ whiteSpace: 'pre-line' }}>${c.observacoes}</div></${Card}>`}
          </div>
          <div class="cf-col">
            <${Card} title="Contato principal" right=${contatos.length > 1 && html`<${Btn} sm v="ghost" onClick=${() => setAba('contatos')}>Ver todos (${contatos.length})</${Btn}>`}>
              ${principal ? html`<${ContatoInfo} t=${principal} sede=${principal.sedeId ? nomeSede(principal.sedeId) : ""}/>` : html`<div class="small muted">Nenhum contato cadastrado. <a href="#" onClick=${e => { e.preventDefault(); CRM.abrir('clienteForm', { id }); }}>Adicionar contato</a></div>`}
              ${anivs.length > 0 && html`<div class="cf-aniv">${anivs.slice(0, 4).map(x => html`<div key=${x.t.id}><${Icon} n="bell" s=${13}/><b>${x.t.nome}</b> faz aniversário ${x.d === 0 ? 'hoje' : x.d === 1 ? 'amanhã' : 'em ' + x.d + ' dias'} (${ddmm(x.t.aniversario)})</div>`)}</div>`}
            </${Card}>
            <${Card} title="Próximos passos" sub=${pend.length + ' atividade(s) a fazer'} className="mt">
              ${pend.length ? pend.slice(0, 6).map(a => html`<div key=${a.id} class="list-item click" onClick=${() => CRM.abrir('atividade', { id: a.id })}><${Badge} c=${R.atrasada(a) ? 'red' : 'amber'}>${U.data(a.data)}</${Badge}><div style=${{ flex: 1, minWidth: 0 }}><div class="ellipsis">${a.titulo}</div><div class="small muted">${a.categoria} · ${R.nomeUsuario(a.responsavelId)}</div></div></div>`) : html`<div class="small muted">Nenhuma pendência.</div>`}
              <div class="section-title">Oportunidades abertas (${oppsAbertas.length})</div>
              ${oppsAbertas.slice(0, 6).map(o => html`<div key=${o.id} class="list-item click" onClick=${() => CRM.abrir('oportunidade', { id: o.id })}><${Badge} c="navy">${R.nomeLista(o.etapaId) || '—'}</${Badge}><span class="ellipsis" style=${{ flex: 1 }}>${o.titulo}</span><b class="num small">${U.brlK(R.valorOp(o))}</b></div>`)}
              ${oppsAbertas.length > 6 && html`<a href="#" class="small" onClick=${e => { e.preventDefault(); setAba('opps'); }}>Ver todas as ${oppsAbertas.length} oportunidades abertas</a>`}
              ${!oppsAbertas.length && html`<div class="small muted">Nenhuma oportunidade aberta.</div>`}
            </${Card}>
          </div>
        </div></div>`}
      ${aba === 'sedes' && html`<${Card} pad=${false} title=${sedes.length + ' sede(s) / unidade(s)'} sub="Plantas, terminais e escritórios do cliente" right=${html`<${Btn} sm icon="plus" onClick=${() => CRM.abrir('clienteForm', { id })}>Incluir ou editar sedes</${Btn}>`}>
        <${Table} pageSize=${25} rows=${sedes} rowClass=${s => s.ativo === false ? 'off' : ''} cols=${[
          { k: 'nome', t: 'Sede', r: s => html`<div><b style=${{ fontWeight: 600 }}>${s.nome}</b>${s.ativo === false && html` <${Badge}>Inativa</${Badge}>`}${s.observacoes && html`<div class="small muted">${s.observacoes}</div>`}${s.logradouro && html`<div class="small muted">${s.logradouro}${s.cep ? ' · CEP ' + s.cep : ''}</div>`}</div>` },
          { k: 'tipo', t: 'Tipo', r: s => s.tipo || '—' }, { k: 'cnpj', t: 'CNPJ', r: s => html`<span class="small num">${s.cnpj || '—'}</span>` },
          { k: 'seg', t: 'Segmento', v: s => R.nomeLista(s.segmentoId || c.segmentoId), r: s => html`<${SegTag} id=${s.segmentoId || c.segmentoId} sm/>` },
          { k: 'cid', t: 'Cidade/UF', v: s => s.cidade, r: s => [s.cidade, s.uf].filter(Boolean).join('/') || '—' }, { k: 'reg', t: 'Região', v: s => U.regiao(s.uf), r: s => U.regiao(s.uf) || '—' },
          { k: 'resp', t: 'Responsável', v: s => R.nomeUsuario(s.vendedorId || c.vendedorId), r: s => html`<span class="small">${R.curtoUsuario(s.vendedorId || c.vendedorId) || '—'}</span>` },
          { k: 'cts', t: 'Contatos', al: 'r', v: s => contatos.filter(t => t.sedeId === s.id).length, r: s => contatos.filter(t => t.sedeId === s.id).length },
          { k: 'props', t: 'Propostas', al: 'r', v: s => props.filter(p => p.sedeId === s.id).length, r: s => props.filter(p => p.sedeId === s.id).length }]}/></${Card}>`}
      ${aba === 'contatos' && html`<div>
        <div class="row mb"><div class="search" style=${{ flex: 1, maxWidth: 360 }}><${Icon} n="search" s=${14}/><${Inp} value=${qCt} onChange=${setQCt} placeholder="Buscar contato por nome, cargo, e-mail ou sede"/></div><div class="spacer"></div>
          <${Btn} sm icon="plus" onClick=${() => CRM.abrir('clienteForm', { id })}>Incluir ou editar contatos</${Btn}></div>
        ${contatosVis.length ? (() => { const g = U.groupBy(contatosVis, t => t.sedeId || ''); const ordem = sedes.map(s => s.id).filter(k => g[k]).concat(Object.keys(g).filter(k => !sedes.some(s => s.id === k)));
          return ordem.map(k => html`<div key=${k} class="ct-sec"><div class="ct-sec-h"><${Icon} n="pin" s=${13}/><b>${k ? nomeSede(k) : 'Sem sede'}</b><span class="small muted">${g[k].length} contato(s)</span></div>
            <div class="ct-grid">${g[k].map(t => html`<div key=${t.id} class=${'ct-card' + (t.ativo === false ? ' off' : '') + (t.principal ? ' princ' : '')}><${ContatoInfo} t=${t}/></div>`)}</div></div>`); })()
          : html`<${UI.Empty} icon="users" title=${qCt ? 'Nenhum contato encontrado' : 'Nenhum contato cadastrado'}>${qCt ? 'Ajuste a busca.' : 'Use "Incluir ou editar contatos" para cadastrar.'}</${UI.Empty}>`}</div>`}
      ${aba === 'opps' && html`<div>
        <${Card} pad=${false} title=${'Abertas (' + oppsAbertas.length + ')'} sub=${'Valor das oportunidades abertas: ' + U.brlK(U.sum(oppsAbertas, R.valorOp))}><${Table} rows=${oppsAbertas} pageSize=${15} onRow=${o => CRM.abrir('oportunidade', { id: o.id })} cols=${colsOpp} vazio="Nenhuma oportunidade aberta."/></${Card}>
        <${Card} className="mt" pad=${false} title=${'Histórico (' + oppsHist.length + ')'} sub="Oportunidades ganhas ou perdidas"><${Table} rows=${oppsHist} pageSize=${15} onRow=${o => CRM.abrir('oportunidade', { id: o.id })} cols=${colsOpp} vazio="Sem histórico."/></${Card}></div>`}
      ${aba === 'props' && html`<${Card} pad=${false}><${Table} rows=${props} cols=${colsProp} onRow=${p => CRM.abrir('propostaDetalhe', { id: p.id })} pageSize=${20}/></${Card}>`}
      ${aba === 'sto' && html`<${Card} pad=${false}><${Table} rows=${stos} pageSize=${20} onRow=${s => CRM.abrir('stoForm', { id: s.id })} cols=${[{ k: 'numero', t: 'Nº STO' }, { k: 'atividade', t: 'Atividade' }, { k: 'sede', t: 'Sede', v: s => nomeSede(s.sedeId), r: s => html`<span class="small">${nomeSede(s.sedeId)}</span>` }, { k: 'dataAbertura', t: 'Abertura', r: s => U.data(s.dataAbertura) }, { k: 'situacao', t: 'Situação', r: s => html`<${Status} s=${s.situacao}/>` }]}/></${Card}>`}
      ${aba === 'visitas' && html`<${Card} pad=${false}><${Table} rows=${prosp} pageSize=${20} onRow=${p => CRM.abrir('prospeccaoForm', { id: p.id })} cols=${[{ k: 'dataPrevista', t: 'Data', r: p => U.data(p.dataRealizada || p.dataPrevista || p.dataAtualizacao) }, { k: 'objetivo', t: 'Objetivo', r: p => p.objetivo || '—' }, { k: 'tipo', t: 'Tipo', r: p => R.nomeLista(p.tipoVisitaId) || '—' }, { k: 'status', t: 'Status', r: p => html`<${Status} s=${R.nomeLista(p.statusId)}/>` }, { k: 'resultado', t: 'Resultado', r: p => html`<span class="small">${p.resultado}</span>` }]}/></${Card}>`}
      ${aba === 'contratos' && html`<${Card} pad=${false}><${Table} rows=${cts} pageSize=${20} onRow=${ct => CRM.abrir('contrato', { id: ct.id })} cols=${[{ k: 'numero', t: 'Contrato' }, { k: 'descricao', t: 'Descrição' }, { k: 'vig', t: 'Vigência', r: ct => U.data(ct.vigenciaInicio) + ' a ' + U.data(ct.vigenciaFim) }, { k: 'teto', t: 'Teto', al: 'r', r: ct => U.brl(ct.teto) }, { k: 'sit', t: 'Situação', r: ct => html`<${Status} s=${R.situacaoContrato(ct)}/>` }]}/></${Card}>`}
      ${aba === 'agenda' && html`<${Card} pad=${false}><${Table} rows=${ativs} pageSize=${20} onRow=${a => CRM.abrir('atividade', { id: a.id })} cols=${[{ k: 'data', t: 'Data', r: a => U.data(a.data) }, { k: 'categoria', t: 'Categoria' }, { k: 'titulo', t: 'Atividade' }, { k: 'resp', t: 'Responsável', r: a => R.curtoUsuario(a.responsavelId) }, { k: 'status', t: 'Status', r: a => html`<${Status} s=${R.atrasada(a) ? 'Vencido' : a.status} label=${R.atrasada(a) ? 'Atrasada' : a.status}/>` }]}/></${Card}>`}
      ${aba === 'hist' && html`<${Card} title="Histórico de relacionamento" sub="Propostas, atividades e interações, visitas e alterações cadastrais"><${UI.Timeline} itens=${hist.slice(0, 150)}/></${Card}>`}
    </${Modal}>`;
  }
  /** Resumo do cliente de exemplo (o resumo geral ignora linhas de exemplo). */
  function calcExemplo(id) {
    const r = { ...vazio };
    (R.idx().propostasPorCliente[id] || []).filter(p => !p.arquivada).forEach(p => { const v = R.valorTotal(p), res = R.resultado(p); r.nProp++; r.orcado += v; if (res === 'aberta') { r.abertas++; r.pipeline += v; } if (res === 'ganha') { r.nGanha++; r.aprovado += R.valorAprovado(p); } if (res === 'perdida') r.nPerdida++; const d = p.dataPedido || p.dataEnvio || p.dataEntrada; if (d && d > r.ultima) r.ultima = d; });
    return r;
  }
  /** Bloco de informações de um contato (ficha e cartões). */
  function ContatoInfo({ t, sede }) {
    const tel = [t.celular, t.telefone].filter(Boolean);
    return html`<div class="ct-info">
      <div class="ct-top"><span class="avatar sm">${U.iniciais(t.nome)}</span><div style=${{ minWidth: 0, flex: 1 }}><div class="ct-nome">${t.nome}${t.principal && html` <${Badge} c="orange">Principal</${Badge}>`}${t.ativo === false && html` <${Badge}>Inativo</${Badge}>`}</div>
        <div class="small muted">${[t.cargo, t.area].filter(Boolean).join(' · ')}</div></div>${t.papel && html`<${Badge} c="blue">${t.papel}</${Badge}>`}</div>
      ${sede && html`<div class="ct-lin"><${Icon} n="pin" s=${13}/>${sede}</div>`}
      ${t.email && html`<div class="ct-lin"><${Icon} n="mail" s=${13}/><a href=${'mailto:' + t.email}>${t.email}</a></div>`}
      ${tel.length > 0 && html`<div class="ct-lin"><${Icon} n="phone" s=${13}/>${tel.join(' · ')}</div>`}
      ${t.linkedin && html`<div class="ct-lin"><${Icon} n="link" s=${13}/><a href=${/^https?:/i.test(t.linkedin) ? t.linkedin : 'https://www.linkedin.com/in/' + t.linkedin.replace(/^@/, '')} target="_blank" rel="noopener">LinkedIn</a></div>`}
      ${t.aniversario && html`<div class="ct-lin"><${Icon} n="bell" s=${13}/>Aniversário: ${ddmm(t.aniversario)}</div>`}
      ${t.notas && html`<div class="ct-nota">${t.notas}</div>`}
      ${t.observacoes && html`<div class="ct-nota obs">${t.observacoes}</div>`}
    </div>`;
  }
  CRM.MODAIS.clienteFicha = ClienteFicha;

  /* ---------- Indicadores de clientes ---------- */
  function ClientesIndicadores() {
    DB.useDB();
    const anos = R.anosDisponiveis();
    const { f, set, limpar, ativos } = UI.useFiltros({ ano: new Date().getFullYear(), seg: '', vend: '', ini: '', fim: '' }, 'cliind');
    const res = R.resumoClientes(); const c12 = U.addMeses(U.hoje(), -12);
    const cls = R.reais('clientes').filter(c => (!f.seg || c.segmentoId === f.seg) && (!f.vend || c.vendedorId === f.vend) && R.doUsuario(c));
    const noPer = d => (f.ini || f.fim) ? U.noPeriodo(d, f.ini, f.fim) : (f.ano === 'todos' || U.ano(d) === Number(f.ano));
    const novos = cls.filter(c => c.dataCadastro && noPer(c.dataCadastro));
    const comAnd = cls.filter(c => (res[c.id] || vazio).abertas > 0);
    const comCt = cls.filter(c => (res[c.id] || vazio).contratosVig > 0);
    const semMov = cls.filter(c => c.status !== 'Inativo' && (!(res[c.id] || vazio).ultima || (res[c.id]).ultima < c12));
    const porSeg = G.topN(cls, c => c.segmentoId, R.nomeLista, null, 12).map(x => ({ ...x, cor: R.corSegmento(x.id) }));
    const porReg = U.REGIOES.map(rg => ({ nome: rg, qtd: cls.filter(c => U.regiao(c.uf) === rg).length })).filter(x => x.qtd);
    const porUF = G.topN(cls.filter(c => c.uf), c => c.uf, k => k, null, 12);
    const porMes = G.porMes(novos, c => c.dataCadastro);
    // top clientes por aprovado no período
    const ganhos = R.reais('propostas').filter(p => !p.arquivada && R.resultado(p) === 'ganha' && noPer(p.dataPedido || p.dataEntrada) && cls.some(c => c.id === p.clienteId));
    const top = G.topN(ganhos, p => p.clienteId, R.nomeCliente, R.valorAprovado, 10);
    return html`<div>
      <${Filtros} ativos=${ativos} limpar=${limpar}>
        <${Field} label="Ano"><${UI.Anos} value=${f.ano} onChange=${v => set('ano', v)} anos=${anos}/></${Field}>
        <${UI.FPeriodo} ini=${f.ini} fim=${f.fim} onIni=${v => set('ini', v)} onFim=${v => set('fim', v)}/>
        <${FSel} label="Segmento" value=${f.seg} onChange=${v => set('seg', v)} options=${R.opts('segmento')}/>
        <${FSel} label="Responsável" value=${f.vend} onChange=${v => set('vend', v)} options=${R.optsUsuarios()}/>
      </${Filtros}>
      <div class="grid g4">
        <${Kpi} label="Clientes cadastrados" value=${U.int(cls.length)} foot=${cls.filter(c => c.status === 'Ativo').length + ' ativos · ' + cls.filter(c => c.status === 'Prospect').length + ' prospects · ' + cls.filter(c => c.status === 'Inativo').length + ' inativos'} accent/>
        <${Kpi} label="Novos clientes no período" value=${U.int(novos.length)} foot="pela data de cadastro"/>
        <${Kpi} label="Com propostas em andamento" value=${U.int(comAnd.length)} foot=${'Com contrato vigente: ' + comCt.length}/>
        <${Kpi} label="Sem movimentação há 12 meses" value=${U.int(semMov.length)} foot="sem proposta, visita ou atividade"/>
      </div>
      <div class="grid g3 mt">
        <${Card} title="Clientes por segmento"><${G.Rosca} data=${porSeg.map(x => ({ nome: x.nome, valor: x.qtd, cor: x.cor }))}/></${Card}>
        <${Card} title="Clientes por região"><${G.Barras} data=${porReg} series=${[{ k: 'qtd', l: 'Clientes' }]} h=${230} rotulo/></${Card}>
        <${Card} title="Clientes por estado (top 12)"><${G.Barras} data=${porUF} series=${[{ k: 'qtd', l: 'Clientes', cor: G.AZUL }]} h=${230} rotulo/></${Card}>
      </div>
      <div class="grid g2 mt">
        <${Card} title="Novos clientes por mês" sub=${f.ano === 'todos' ? 'todos os anos' : String(f.ano)}><${G.Barras} data=${porMes} series=${[{ k: 'qtd', l: 'Novos clientes', cor: G.ORANGE }]} h=${230} rotulo/></${Card}>
        <${Card} title="Principais clientes — valor aprovado no período"><${G.Barras} horizontal data=${top} series=${[{ k: 'valor', l: 'Aprovado' }]} fmt="brl" h=${280} rotulo larguraEixo=${150} onClick=${d => CRM.abrir('clienteFicha', { id: d.id })}/></${Card}>
      </div>
      <${Card} className="mt" title="Clientes sem movimentação comercial (12 meses)" sub="Oportunidade para reativação" pad=${false}>
        <${Table} rows=${semMov} pageSize=${10} onRow=${c => CRM.abrir('clienteFicha', { id: c.id })} cols=${[{ k: 'nome', t: 'Cliente', v: c => c.nomeFantasia, r: c => c.nomeFantasia }, { k: 'seg', t: 'Segmento', r: c => R.nomeLista(c.segmentoId) }, { k: 'vend', t: 'Responsável', r: c => R.curtoUsuario(c.vendedorId) }, { k: 'ult', t: 'Última movimentação', v: c => (res[c.id] || vazio).ultima, r: c => U.data((res[c.id] || vazio).ultima) }, { k: 'apr', t: 'Total aprovado (histórico)', al: 'r', v: c => (res[c.id] || vazio).aprovado, r: c => U.brlK((res[c.id] || vazio).aprovado) }]} sortInicial=${{ k: 'apr', d: 'desc' }}/></${Card}>
    </div>`;
  }

  Object.assign(CRM.ROTAS, { 'clientes/lista': ClientesLista, 'clientes/indicadores': ClientesIndicadores });
})();
