/* =========================================================
   AGENDA — calendário, follow-up, pós-vendas e visitas
   (inclui o que existia na Agenda/Pós-venda do CRM R17:
    faixas de follow-up por oportunidade, "Registrar e reagendar",
    relatório semanal em CSV, aniversários, cadência de pós-venda
    com toques, recompra, encerrar e reabrir)
   ========================================================= */
(function () {
  const { html } = CRM.U; const U = CRM.U, DB = CRM.DB, R = CRM.R, UI = CRM.UI;
  const { useState, useMemo } = React;
  const { Field, Btn, Badge, Icon, Card, Table, Filtros, FSel, FBusca, Status, Kpi, Seg, Modal, Inp, Sel, Txt } = UI;

  /* =========================================================
     Auxiliares de leitura (oportunidade, proposta, local, valor)
     ========================================================= */
  const selo = r => r && r.exemplo ? html`<span class="ag-ex" title="Registro de exemplo (TESTE) — não entra nos indicadores">Exemplo</span>` : null;
  const propsDaOp = op => (op ? (R.idx().propostasPorOp[op.id] || []).filter(p => !p.arquivada) : []).sort((a, b) => U.cmp(b.dataEntrada, a.dataEntrada));
  const opDaAtv = a => { if (a.oportunidadeId) return DB.get('oportunidades', a.oportunidadeId); const p = DB.get('propostas', a.propostaId); return p ? DB.get('oportunidades', p.oportunidadeId) : null; };
  const propDaAtv = a => DB.get('propostas', a.propostaId) || propsDaOp(opDaAtv(a))[0] || null;
  const localDe = (clienteId, sedeId) => { const s = R.localSede(sedeId); if (s) return s; const c = R.cliente(clienteId); return c ? [c.cidade, c.uf].filter(Boolean).join('/') : ''; };
  const localAtv = a => { const op = opDaAtv(a); const p = DB.get('propostas', a.propostaId); return localDe(a.clienteId, (p && p.sedeId) || (op && op.sedeId)); };
  const etapaOp = op => (op ? R.nomeLista(op.etapaId) : '');
  const valorDe = (op, p) => (op ? R.valorOp(op) : p ? (R.valorAprovado(p) || R.valorTotal(p)) : 0);
  const codigosOp = op => propsDaOp(op).map(p => p.codigo).filter(Boolean).join(', ');
  const abrirProposta = (e, p) => { e.preventDefault(); CRM.abrir('propostaDetalhe', { id: p.id }); };
  const abrirOp = (e, op) => { e.preventDefault(); CRM.abrir('oportunidade', { id: op.id }); };
  const irPara = rota => { location.hash = '#/' + rota; };
  const fupAberto = a => a.categoria === 'Follow-up' && a.status === 'A fazer';
  const h7 = () => U.addDias(U.hoje(), 7);
  /** Faixa do R17: Atrasado / Hoje / Próximos 7 dias / Depois / Sem follow-up. */
  const faixaData = d => { const h = U.hoje(); return !d ? 'Sem follow-up' : d < h ? 'Atrasado' : d === h ? 'Hoje' : d <= h7() ? 'Próximos 7 dias' : 'Depois'; };

  /** Oportunidades abertas e o follow-up pendente mais próximo de cada uma. */
  const oportunidadesAbertas = (comExemplo) => {
    const pend = DB.all('atividades').filter(fupAberto);
    const prox = {};
    pend.forEach(a => { const op = opDaAtv(a); if (!op) return; if (!prox[op.id] || U.cmp(a.data || '9999', prox[op.id].data || '9999') < 0) prox[op.id] = a; });
    return DB.all('oportunidades').filter(op => (comExemplo || !op.exemplo) && R.situacaoOp(op) === 'Aberta').map(op => ({ id: op.id, op, fup: prox[op.id] || null }));
  };

  /* =========================================================
     Pós-venda: cadência completa por projeto ganho
     (o núcleo R.posVendaAgenda só devolve o próximo toque pendente;
      aqui também entram "ciclo completo", "sem data" e encerrados)
     ========================================================= */
  const pvCfg = () => { const c = DB.cfg('posVenda', null) || {}; return { checkpoints: (c.checkpoints || []).slice().sort((a, b) => a.dias - b.dias), campos: c.campos || [] }; };
  const pvBase = p => p.dataPedido || p.dataEnvio || p.dataEntrada || '';
  const pvProjetos = () => {
    const cps = pvCfg().checkpoints;
    const toques = U.groupBy(DB.all('atividades').filter(a => a.categoria === 'Pós-venda' && a.propostaId && a.checkpointDias), a => a.propostaId);
    const h = U.hoje();
    return R.reais('propostas').filter(p => !p.arquivada && p.categoria === 'Comercial' && R.resultado(p) === 'ganha').map(p => {
      const base = pvBase(p); const t = toques[p.id] || [];
      const cad = cps.map(c => ({ ...c, prevista: base ? U.addDias(base, Number(c.dias)) : '', feito: t.find(x => Number(x.checkpointDias) === Number(c.dias)) || null }));
      const prox = cad.find(c => !c.feito) || null;
      const faixa = !prox ? 'Ciclo completo' : !prox.prevista ? 'Sem data' : prox.prevista < h ? 'Atrasado' : prox.prevista <= U.addDias(h, 30) ? 'Próximos 30 dias' : 'Futuros';
      return { id: p.id, proposta: p, op: DB.get('oportunidades', p.oportunidadeId), base, cad, prox, faixa, toques: t.length, encerrado: !!p.posVendaEncerrado };
    });
  };
  const Cadencia = ({ x }) => { const h = U.hoje(); return html`<span class="ag-cad">${x.cad.map(c => html`<i key=${c.dias} class=${c.feito ? 'ok' : c.prevista && c.prevista < h ? 'late' : ''} title=${c.dias + ' dias — ' + c.rotulo + (c.prevista ? ' · previsto ' + U.data(c.prevista) : '') + (c.feito ? ' · feito em ' + U.data(c.feito.dataConclusao || c.feito.data) : '')}>${c.dias}</i>`)}</span>`; };

  const recompra = p => CRM.abrir('prospeccaoForm', { inicial: { clienteId: p.clienteId, sedeId: p.sedeId, vendedorIds: [p.vendedorId].filter(Boolean), objetivo: 'Recompra — ' + (p.descricao || p.codigo), tipoVisitaId: R.idLista('tipoVisita', 'Visita comercial'), segmentoId: (R.cliente(p.clienteId) || {}).segmentoId || '', dataPrevista: U.hoje(), statusId: R.idLista('statusProspeccao', 'A visitar'), resultado: 'Gerada do pós-venda do projeto ' + p.codigo + '.', proximaAcao: 'Recompra — ' + (p.descricao || p.codigo) } });
  const encerrarPV = async p => { if (await UI.confirmar(`Encerrar o pós-venda da proposta ${p.codigo}? Os próximos toques deixam de ser agendados.`, { ok: 'Encerrar' })) { DB.save('propostas', { ...p, posVendaEncerrado: true, posVendaEncerradoEm: U.hoje(), historico: (p.historico || []).concat({ data: U.agora(), usuario: DB.usuarioAtual(), acao: 'Pós-venda encerrado' }) }); UI.toast('Pós-venda encerrado.', 'ok'); } };
  const reabrirPV = p => { DB.save('propostas', { ...p, posVendaEncerrado: false, posVendaEncerradoEm: '', historico: (p.historico || []).concat({ data: U.agora(), usuario: DB.usuarioAtual(), acao: 'Pós-venda reaberto' }) }); UI.toast('Pós-venda reaberto.', 'ok'); };
  const registrarToque = x => CRM.abrir('agendaToquePosVenda', { propostaId: x.proposta.id, dias: x.checkpoint ? x.checkpoint.dias : undefined });

  /* =========================================================
     Janela "Registrar e reagendar" (InteracaoModal do R17)
     ========================================================= */
  function RegistrarFollowup({ atividadeId, oportunidadeId, onClose }) {
    DB.useDB();
    const atv = atividadeId ? DB.get('atividades', atividadeId) : null;
    const op = oportunidadeId ? DB.get('oportunidades', oportunidadeId) : atv ? opDaAtv(atv) : null;
    const p = atv ? propDaAtv(atv) : propsDaOp(op)[0] || null;
    const clienteId = (atv && atv.clienteId) || (op && op.clienteId) || (p && p.clienteId) || '';
    const [f, setF] = useState({ tipoAtividadeId: (atv && atv.tipoAtividadeId && R.nomeLista(atv.tipoAtividadeId) !== 'Outro' ? atv.tipoAtividadeId : '') || R.idLista('tipoAtividade', 'Ligação'), data: U.hoje(), responsavelId: (atv && atv.responsavelId) || (op && op.vendedorId) || (p && p.vendedorId) || R.vendoComo() || '', contatoId: (op && op.contatoId) || (p && p.contatoId) || '', resumo: '', proximaAcao: '', dataProxima: '', hora: '', prioridade: (atv && atv.prioridade) || 'Média' });
    const [err, setErr] = useState({});
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const salvar = () => {
      const e = {};
      if (!f.data || !U.dataValida(f.data)) e.data = 'Data inválida';
      if (!U.dataValida(f.dataProxima)) e.dataProxima = 'Data inválida';
      if (!f.responsavelId) e.responsavelId = 'Obrigatório';
      if (!f.resumo.trim() && !f.dataProxima) e.resumo = 'Descreva o contato ou informe a data do próximo follow-up';
      setErr(e); if (Object.keys(e).length) { UI.toast('Verifique os campos destacados.', 'err'); return; }
      const vinc = { clienteId, oportunidadeId: op ? op.id : (atv && atv.oportunidadeId) || '', propostaId: p ? p.id : (atv && atv.propostaId) || '' };
      const novoFup = () => DB.save('atividades', { categoria: 'Follow-up', tipoAtividadeId: '', titulo: f.proximaAcao.trim() || ('Follow-up' + (p && p.codigo ? ' proposta ' + p.codigo : ' — ' + R.nomeCliente(clienteId))), descricao: '', ...vinc, prospeccaoId: '', contratoId: '', responsavelId: f.responsavelId, data: f.dataProxima, hora: f.hora, prioridade: f.prioridade, status: 'A fazer', dataConclusao: '', resultado: '', observacoes: '', recorrencia: 'Nenhuma', lembrete: false, ...(atv && atv.exemplo ? { exemplo: true } : {}) }, { resumo: 'Follow-up agendado' });
      const contato = f.contatoId ? ' (contato: ' + R.nomeContato(f.contatoId) + ')' : '';
      let msg;
      if (f.resumo.trim()) {
        if (atv && atv.status === 'A fazer') DB.save('atividades', { ...atv, status: 'Feito', dataConclusao: f.data, tipoAtividadeId: f.tipoAtividadeId || atv.tipoAtividadeId, resultado: f.resumo.trim() + contato, contatoId: f.contatoId, responsavelId: f.responsavelId }, { resumo: 'Follow-up registrado' });
        else DB.save('atividades', { categoria: 'Follow-up', tipoAtividadeId: f.tipoAtividadeId, titulo: (R.nomeLista(f.tipoAtividadeId) || 'Interação') + (p && p.codigo ? ' — ' + p.codigo : ''), descricao: '', ...vinc, prospeccaoId: '', contratoId: '', contatoId: f.contatoId, responsavelId: f.responsavelId, data: f.data, hora: '', prioridade: f.prioridade, status: 'Feito', dataConclusao: f.data, resultado: f.resumo.trim() + contato, observacoes: '', recorrencia: 'Nenhuma', lembrete: false }, { resumo: 'Interação registrada' });
        if (f.dataProxima) novoFup();
        msg = 'Interação registrada' + (f.dataProxima ? ' e próximo follow-up agendado para ' + U.data(f.dataProxima) : '') + '.';
      } else if (atv && atv.status === 'A fazer') {
        DB.save('atividades', { ...atv, data: f.dataProxima, hora: f.hora || atv.hora, titulo: f.proximaAcao.trim() || atv.titulo, responsavelId: f.responsavelId, prioridade: f.prioridade, observacoes: [atv.observacoes, 'Reagendado de ' + U.data(atv.data) + ' em ' + U.data(U.hoje())].filter(Boolean).join(' · ') }, { resumo: 'Follow-up reagendado' });
        msg = 'Follow-up reagendado para ' + U.data(f.dataProxima) + '.';
      } else { novoFup(); msg = 'Follow-up agendado para ' + U.data(f.dataProxima) + '.'; }
      // mantém os campos de follow-up da oportunidade (padrão R17) em sincronia com a agenda
      if (op) {
        const pend = DB.all('atividades').filter(a => fupAberto(a) && (opDaAtv(a) || {}).id === op.id).sort((a, b) => U.cmp(a.data || '9999', b.data || '9999'));
        DB.save('oportunidades', { ...op, ultimaInteracao: f.resumo.trim() ? f.data : op.ultimaInteracao, proximaAcao: pend[0] ? pend[0].titulo : '', dataProximaAcao: pend[0] ? pend[0].data : '' }, { semAuditoria: true });
      }
      if (p) DB.save('propostas', { ...p, historico: (p.historico || []).concat({ data: U.agora(), usuario: DB.usuarioAtual(), acao: f.resumo.trim() ? 'Follow-up realizado' : 'Follow-up agendado', detalhe: (f.resumo.trim() || f.proximaAcao || '') + (f.dataProxima ? ' — próximo: ' + U.data(f.dataProxima) : '') }) }, { semAuditoria: true });
      UI.toast(msg, 'ok'); onClose();
    };
    return html`<${Modal} icon="refresh" title="Registrar e reagendar follow-up" sub=${[R.nomeCliente(clienteId), p && p.codigo, op && op.titulo].filter(Boolean).join(' · ')} onClose=${onClose}
      footer=${html`<div class="spacer"></div><${Btn} onClick=${onClose}>Cancelar</${Btn}><${Btn} v="primary" icon="check" onClick=${salvar}>Salvar</${Btn}>`}>
      <div class="ag-ctx mb">
        <div><span class="muted">Cliente</span><b>${R.nomeCliente(clienteId) || '—'}</b>${selo(atv || op)}<div class="small muted">${localDe(clienteId, (p && p.sedeId) || (op && op.sedeId)) || ''}</div></div>
        <div><span class="muted">Proposta</span><b>${p ? p.codigo : '—'}</b><div class="small muted">${p ? p.status : ''}</div></div>
        <div><span class="muted">Estágio</span><b>${etapaOp(op) || '—'}</b></div>
        <div><span class="muted">Valor</span><b>${U.brl(valorDe(op, p))}</b></div>
        <div><span class="muted">Follow-up atual</span><b>${atv && atv.status === 'A fazer' ? U.data(atv.data) : 'Sem follow-up'}</b><div class="small muted ellipsis">${atv && atv.status === 'A fazer' ? atv.titulo : ''}</div></div>
      </div>
      <div class="form-section"><h4>Contato realizado</h4><div class="form-grid">
        <${Field} c="4" label="Tipo"><${Sel} value=${f.tipoAtividadeId} onChange=${v => set('tipoAtividadeId', v)} options=${R.opts('tipoAtividade', f.tipoAtividadeId)}/></${Field}>
        <${Field} c="4" label="Data" err=${err.data}><${Inp} type="date" value=${f.data} onChange=${v => set('data', v)} err=${err.data}/></${Field}>
        <${Field} c="4" label="Responsável" req err=${err.responsavelId}><${Sel} value=${f.responsavelId} onChange=${v => set('responsavelId', v)} options=${R.optsUsuarios(f.responsavelId)} err=${err.responsavelId}/></${Field}>
        <${Field} c="12" label="Contato do cliente"><${Sel} value=${f.contatoId} onChange=${v => set('contatoId', v)} options=${R.optsContatos(clienteId, (op && op.sedeId) || (p && p.sedeId))} placeholder="—"/></${Field}>
        <${Field} c="12" label="Resumo" err=${err.resumo} hint="Deixe em branco para apenas reagendar"><${Txt} value=${f.resumo} onChange=${v => set('resumo', v)} rows=${3} placeholder="O que foi conversado, retorno do cliente…"/></${Field}>
      </div></div>
      <div class="form-section"><h4>Próximo follow-up</h4><div class="form-grid">
        <${Field} c="6" label="Próxima ação"><${Inp} value=${f.proximaAcao} onChange=${v => set('proximaAcao', v)} placeholder="ex.: Cobrar retorno da revisão"/></${Field}>
        <${Field} c="3" label="Data da próxima ação" err=${err.dataProxima}><${Inp} type="date" value=${f.dataProxima} onChange=${v => set('dataProxima', v)} err=${err.dataProxima}/></${Field}>
        <${Field} c="3" label="Prioridade"><${Sel} value=${f.prioridade} onChange=${v => set('prioridade', v)} options=${R.PRIORIDADES} vazio=${false}/></${Field}>
        <div class="field c12 small muted">${atv && atv.status === 'A fazer' ? 'Com resumo: o follow-up atual é concluído e, se houver data, um novo é agendado. Sem resumo: o follow-up atual é apenas reagendado.' : 'Sem follow-up pendente: informe a data para agendar o próximo contato.'}</div>
      </div></div>
    </${Modal}>`;
  }
  CRM.MODAIS.agendaRegistrarFollowup = RegistrarFollowup;

  /* =========================================================
     Janela "Registrar toque de pós-venda" (PvToqueModal do R17)
     ========================================================= */
  function ToquePosVenda({ propostaId, dias, onClose }) {
    DB.useDB();
    const p = DB.get('propostas', propostaId);
    const x = useMemo(() => pvProjetos().find(y => y.id === propostaId), [propostaId]);
    const cfg = pvCfg();
    const pend = x ? x.cad.filter(c => !c.feito) : [];
    const [cp, setCp] = useState(String(dias || (x && x.prox ? x.prox.dias : '') || ''));
    const [f, setF] = useState({ data: U.hoje(), responsavelId: (p && p.vendedorId) || R.vendoComo() || '', reg: {}, obs: '', proximaAcao: '', dataProxima: '' });
    const [err, setErr] = useState({});
    if (!p || !x) return html`<${Modal} title="Pós-venda" onClose=${onClose}><div class="muted">Proposta não encontrada ou fora do pós-venda.</div></${Modal}>`;
    const chk = x.cad.find(c => String(c.dias) === String(cp)) || x.prox;
    const set = (k, v) => setF(y => ({ ...y, [k]: v }));
    const setReg = (k, v) => setF(y => ({ ...y, reg: { ...y.reg, [k]: v } }));
    const salvar = async () => {
      const e = {};
      if (!chk) e.cp = 'Selecione o checkpoint';
      if (!f.data || !U.dataValida(f.data)) e.data = 'Data inválida';
      if (!U.dataValida(f.dataProxima)) e.dataProxima = 'Data inválida';
      if (!f.responsavelId) e.responsavelId = 'Obrigatório';
      setErr(e); if (Object.keys(e).length) { UI.toast('Verifique os campos destacados.', 'err'); return; }
      const resumo = cfg.campos.map(c => f.reg[c.k] ? c.l + ': ' + f.reg[c.k] : '').filter(Boolean).join('; ');
      DB.save('atividades', { categoria: 'Pós-venda', tipoAtividadeId: '', titulo: 'Pós-venda ' + chk.dias + ' dias — ' + chk.rotulo + ' (' + p.codigo + ')', descricao: '', clienteId: p.clienteId, oportunidadeId: p.oportunidadeId, propostaId: p.id, prospeccaoId: '', contratoId: '', responsavelId: f.responsavelId, data: f.data, hora: '', prioridade: 'Média', status: 'Feito', dataConclusao: f.data, checkpointDias: chk.dias, posVenda: { ...f.reg }, resultado: [resumo, f.obs.trim()].filter(Boolean).join(' — '), observacoes: f.obs.trim(), recorrencia: 'Nenhuma', lembrete: false }, { resumo: 'Toque de pós-venda ' + chk.dias + 'd' });
      if (f.dataProxima) DB.save('atividades', { categoria: 'Pós-venda', tipoAtividadeId: '', titulo: f.proximaAcao.trim() || ('Pós-venda — ' + p.codigo), descricao: '', clienteId: p.clienteId, oportunidadeId: p.oportunidadeId, propostaId: p.id, prospeccaoId: '', contratoId: '', responsavelId: f.responsavelId, data: f.dataProxima, hora: '', prioridade: 'Média', status: 'A fazer', dataConclusao: '', resultado: '', observacoes: '', recorrencia: 'Nenhuma', lembrete: false }, { resumo: 'Ação de pós-venda agendada' });
      DB.save('propostas', { ...p, historico: (p.historico || []).concat({ data: U.agora(), usuario: DB.usuarioAtual(), acao: 'Toque de pós-venda (' + chk.dias + ' dias)', detalhe: [chk.rotulo, resumo, f.obs.trim()].filter(Boolean).join(' — ') }) }, { semAuditoria: true });
      const op = DB.get('oportunidades', p.oportunidadeId); if (op) DB.save('oportunidades', { ...op, ultimaInteracao: f.data }, { semAuditoria: true });
      UI.toast('Toque de pós-venda registrado.', 'ok'); onClose();
      const dem = f.reg.demanda;
      if (dem && dem !== 'Nenhuma' && await UI.confirmar(`Demanda aberta: ${dem}. Criar uma prospecção de recompra para ${R.nomeCliente(p.clienteId)}?`, { ok: 'Criar prospecção' })) recompra(p);
    };
    return html`<${Modal} icon="life" title=${'Pós-venda · ' + R.nomeCliente(p.clienteId)} sub=${p.codigo + ' — ' + (p.descricao || '')} onClose=${onClose}
      footer=${html`<div class="spacer"></div><${Btn} onClick=${onClose}>Cancelar</${Btn}><${Btn} v="primary" icon="check" onClick=${salvar}>Registrar</${Btn}>`}>
      <div class="ag-ctx mb">
        <div><span class="muted">Cliente</span><b>${R.nomeCliente(p.clienteId)}</b><div class="small muted">${localDe(p.clienteId, p.sedeId)}</div></div>
        <div><span class="muted">Entregue (pedido)</span><b>${U.data(x.base)}</b></div>
        <div><span class="muted">Valor</span><b>${U.brl(R.valorAprovado(p))}</b></div>
        <div><span class="muted">Responsável</span><b>${R.nomeUsuario(p.vendedorId) || '—'}</b></div>
        <div><span class="muted">Cadência</span><${Cadencia} x=${x}/><div class="small muted">${x.toques} toque(s) registrados</div></div>
      </div>
      <div class="form-section"><h4>Toque</h4><div class="form-grid">
        <${Field} c="6" label="Checkpoint" req err=${err.cp}><${Sel} value=${cp} onChange=${setCp} vazio=${false} options=${(pend.length ? pend : x.cad).map(c => ({ v: String(c.dias), l: c.dias + ' dias — ' + c.rotulo + (c.prevista ? ' (previsto ' + U.data(c.prevista) + ')' : '') + (c.feito ? ' · já registrado' : '') }))}/></${Field}>
        <${Field} c="3" label="Data do toque" err=${err.data}><${Inp} type="date" value=${f.data} onChange=${v => set('data', v)} err=${err.data}/></${Field}>
        <${Field} c="3" label="Responsável" req err=${err.responsavelId}><${Sel} value=${f.responsavelId} onChange=${v => set('responsavelId', v)} options=${R.optsUsuarios(f.responsavelId)} err=${err.responsavelId}/></${Field}>
        ${cfg.campos.map(c => html`<${Field} key=${c.k} c="4" label=${c.l}>${c.t === 's' ? html`<${Sel} value=${f.reg[c.k] || ''} onChange=${v => setReg(c.k, v)} options=${c.o || []} placeholder="—"/>` : html`<${Inp} type=${c.t === 'n' ? 'number' : 'text'} value=${f.reg[c.k] || ''} onChange=${v => setReg(c.k, v)}/>`}</${Field}>`)}
        <${Field} c="12" label="Observações"><${Txt} value=${f.obs} onChange=${v => set('obs', v)} rows=${2}/></${Field}>
      </div></div>
      <div class="form-section"><h4>Próxima ação (opcional)</h4><div class="form-grid">
        <${Field} c="8" label="Próxima ação"><${Inp} value=${f.proximaAcao} onChange=${v => set('proximaAcao', v)} placeholder="ex.: Enviar cotação de peças de desgaste"/></${Field}>
        <${Field} c="4" label="Data" err=${err.dataProxima}><${Inp} type="date" value=${f.dataProxima} onChange=${v => set('dataProxima', v)} err=${err.dataProxima}/></${Field}>
        <div class="field c12 small muted">Com data, a ação entra na agenda como atividade de pós-venda. Se a demanda aberta não for "Nenhuma", o sistema oferece criar a prospecção de recompra.</div>
      </div></div>
    </${Modal}>`;
  }
  CRM.MODAIS.agendaToquePosVenda = ToquePosVenda;

  /* =========================================================
     Filtros e exportação comuns
     ========================================================= */
  const filtrarAtv = (f, categoria) => {
    const t = U.normTxt(f.q || '');
    return DB.all('atividades').filter(a => (!categoria || a.categoria === categoria) && (!f.cat || a.categoria === f.cat) && (!f.resp || a.responsavelId === f.resp) && R.doUsuario(a, 'responsavelId')
      && (!f.prio || a.prioridade === f.prio) && (!f.status || (f.status === 'Atrasada' ? R.atrasada(a) : a.status === f.status)) && (!(f.ini || f.fim) || U.noPeriodo(a.data, f.ini, f.fim))
      && (!t || U.normTxt([a.titulo, a.descricao, a.resultado, R.nomeCliente(a.clienteId), (DB.get('propostas', a.propostaId) || {}).codigo, (opDaAtv(a) || {}).titulo].join(' ')).includes(t)));
  };
  const statusAtv = a => html`<${Status} s=${R.atrasada(a) ? 'Vencido' : a.status} label=${R.atrasada(a) ? 'Atrasada' : a.status}/>`;
  const propLink = a => { const p = propDaAtv(a); return p ? html`<a href="#" onClick=${e => abrirProposta(e, p)}>${p.codigo || '(sem código)'}</a>` : html`<span class="muted">—</span>`; };
  const exportarAtv = (rows, nome) => U.exportarExcel(nome + '_' + U.hoje() + '.xlsx', [{ nome: 'Atividades', linhas: rows.filter(a => !a.exemplo), colunas: [{ t: 'Data', v: a => a.data }, { t: 'Hora', v: a => a.hora }, { t: 'Categoria', v: a => a.categoria }, { t: 'Tipo', v: a => R.nomeLista(a.tipoAtividadeId) }, { t: 'Atividade', v: a => a.titulo }, { t: 'Cliente', v: a => R.nomeCliente(a.clienteId) }, { t: 'Cidade/UF', v: localAtv }, { t: 'Proposta', v: a => (propDaAtv(a) || {}).codigo }, { t: 'Oportunidade', v: a => (opDaAtv(a) || {}).titulo }, { t: 'Estágio', v: a => etapaOp(opDaAtv(a)) }, { t: 'Valor', v: a => valorDe(opDaAtv(a), propDaAtv(a)) || '' }, { t: 'Responsável', v: a => R.nomeUsuario(a.responsavelId) }, { t: 'Prioridade', v: a => a.prioridade }, { t: 'Status', v: a => R.atrasada(a) ? 'Atrasada' : a.status }, { t: 'Conclusão', v: a => a.dataConclusao }, { t: 'Resultado', v: a => a.resultado }, { t: 'Observações', v: a => a.observacoes }] }]);
  const filtrosBase = { q: '', cat: '', resp: '', prio: '', status: '', ini: '', fim: '' };
  const BarraFiltros = ({ F, semCat, right }) => html`<${Filtros} ativos=${F.ativos} limpar=${F.limpar} right=${right}>
    <${FBusca} value=${F.f.q} onChange=${v => F.set('q', v)} placeholder="Atividade, cliente, proposta"/>
    ${!semCat && html`<${FSel} label="Categoria" value=${F.f.cat} onChange=${v => F.set('cat', v)} options=${R.CATEGORIAS_ATIVIDADE}/>`}
    <${FSel} label="Responsável" value=${F.f.resp} onChange=${v => F.set('resp', v)} options=${R.optsUsuarios()}/>
    <${FSel} label="Prioridade" value=${F.f.prio} onChange=${v => F.set('prio', v)} options=${R.PRIORIDADES}/>
    <${FSel} label="Status" value=${F.f.status} onChange=${v => F.set('status', v)} options=${R.STATUS_ATIVIDADE.concat('Atrasada')}/>
    <${UI.FPeriodo} ini=${F.f.ini} fim=${F.f.fim} onIni=${v => F.set('ini', v)} onFim=${v => F.set('fim', v)}/>
  </${Filtros}>`;

  /** Relatório semanal de follow-up em CSV (mesmas colunas do R17). */
  const relatorioSemanal = (resp) => {
    const h = U.hoje(); const lim = h7();
    const linhas = [];
    oportunidadesAbertas(false).filter(x => R.doUsuario(x.op) && (!resp || x.op.vendedorId === resp)).forEach(({ op, fup }) => {
      const d = fup ? fup.data : '';
      if (d && d > lim) return;
      const p = propsDaOp(op)[0];
      linhas.push([faixaData(d), d, R.nomeUsuario((fup && fup.responsavelId) || op.vendedorId), R.nomeCliente(op.clienteId), localDe(op.clienteId, op.sedeId), codigosOp(op), op.titulo, etapaOp(op), p ? p.status : '', fup ? fup.titulo : '', R.valorOp(op)]);
    });
    // follow-ups da semana sem oportunidade vinculada (só cliente)
    DB.all('atividades').filter(a => fupAberto(a) && !a.exemplo && !opDaAtv(a) && R.doUsuario(a, 'responsavelId') && (!resp || a.responsavelId === resp) && (!a.data || a.data <= lim))
      .forEach(a => linhas.push([faixaData(a.data), a.data, R.nomeUsuario(a.responsavelId), R.nomeCliente(a.clienteId), localAtv(a), (DB.get('propostas', a.propostaId) || {}).codigo || '', '', '', '', a.titulo, '']));
    linhas.sort((a, b) => U.cmp(a[1] || '9999', b[1] || '9999'));
    const esc = v => { const s = v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = [['Faixa', 'Data follow-up', 'Responsável', 'Cliente', 'Cidade/UF', 'Código', 'Título', 'Estágio', 'Status', 'Próxima ação', 'Valor estimado']].concat(linhas).map(l => l.map(esc).join(';')).join('\n');
    U.download('follow-up_semana_' + h + '.csv', '﻿' + csv, 'text/csv;charset=utf-8');
    UI.toast('Relatório: ' + linhas.length + ' follow-up(s) na semana (atrasados, hoje, próximos 7 dias e sem follow-up).', 'ok');
  };

  /* =========================================================
     Painéis reutilizados (aniversários, pós-venda a fazer)
     ========================================================= */
  const aniversariantes = () => {
    const mes = U.hoje().slice(5, 7);
    return R.reais('contatos').filter(c => c.aniversario && c.aniversario.slice(5, 7) === mes && c.ativo !== false).sort((a, b) => U.cmp(a.aniversario.slice(8), b.aniversario.slice(8)));
  };
  function Aniversarios({ grade }) {
    const l = aniversariantes(); const dia = U.hoje().slice(8, 10);
    return html`<${Card} title=${'Aniversários do mês' + (l.length ? ' (' + l.length + ')' : '')}>
      ${l.length ? html`<div class=${grade ? 'ag-aniv' : ''}>${l.map(c => html`<div key=${c.id} class="list-item small" style=${{ alignItems: 'baseline' }}>
        <b class="num" style=${{ width: 22, color: c.aniversario.slice(8, 10) === dia ? 'var(--orange)' : '' }}>${c.aniversario.slice(8, 10)}</b>
        <div style=${{ minWidth: 0, flex: 1 }}><a href="#" onClick=${e => { e.preventDefault(); CRM.abrir('clienteFicha', { id: c.clienteId }); }}><b>${c.nome}</b></a>${c.cargo ? ' · ' + c.cargo : ''}<span class="muted"> — ${R.nomeCliente(c.clienteId)}</span>
          ${c.aniversario.slice(8, 10) === dia && html` <${Badge} c="orange">hoje</${Badge}>`}${c.notas && html`<div class="muted" style=${{ fontSize: 10.8 }}>${c.notas}</div>`}</div></div>`)}</div>`
        : html`<div class="small muted">Nenhum aniversário neste mês. Cadastre o aniversário nos contatos (ficha do cliente › Contatos) para os decisores aparecerem aqui.</div>`}
    </${Card}>`;
  }
  /** Pós-venda vencido e dos próximos 7 dias (bloco "Pós-venda a fazer" do R17). */
  function PosVendaAFazer({ resp, limite = 8 }) {
    const lim = h7(); const h = U.hoje();
    const l = pvProjetos().filter(x => !x.encerrado && x.prox && x.prox.prevista && x.prox.prevista <= lim && R.doUsuario(x.proposta) && (!resp || x.proposta.vendedorId === resp)).sort((a, b) => U.cmp(a.prox.prevista, b.prox.prevista));
    if (!l.length) return null;
    return html`<${Card} title=${'Pós-venda a fazer (' + l.length + ')'} sub="Vencidos e próximos 7 dias" right=${html`<${Btn} sm v="ghost" onClick=${() => irPara('agenda/posvenda')}>Ver todos</${Btn}>`}>
      ${l.slice(0, limite).map(x => html`<div key=${x.id} class="list-item small" style=${{ cursor: 'pointer' }} onClick=${() => registrarToque({ proposta: x.proposta, checkpoint: x.prox })} title="Registrar toque">
        <b class="num" style=${{ width: 70, color: x.prox.prevista < h ? 'var(--red)' : 'var(--muted)' }}>${U.data(x.prox.prevista)}</b>
        <div style=${{ minWidth: 0, flex: 1 }}><div class="ellipsis"><b>${R.nomeCliente(x.proposta.clienteId)}</b> <span class="muted">— ${x.prox.rotulo}</span></div><div class="muted ellipsis">${x.proposta.codigo} · ${R.curtoUsuario(x.proposta.vendedorId)}</div></div></div>`)}
      ${l.length > limite && html`<div class="small muted">+ ${l.length - limite}</div>`}
    </${Card}>`;
  }

  /* ---------- Painel de pendências (lateral do calendário) ---------- */
  function Pendencias() {
    const h = U.hoje(); const pend = DB.all('atividades').filter(a => a.status === 'A fazer' && R.doUsuario(a, 'responsavelId'));
    const reais = pend.filter(a => !a.exemplo);
    const atr = pend.filter(R.atrasada), hoje = pend.filter(a => a.data === h), sem = pend.filter(a => a.data > h && a.data <= U.addDias(h, 7));
    const lembr = pend.filter(a => a.lembrete && a.data >= h).sort((a, b) => U.cmp(a.data, b.data));
    const semFup = oportunidadesAbertas(false).filter(x => !x.fup && R.doUsuario(x.op)).length;
    const item = a => { const p = propDaAtv(a); return html`<div key=${a.id} class="list-item" style=${{ cursor: 'pointer', padding: '6px 0' }} onClick=${() => CRM.abrir('atividade', { id: a.id })}><span class="dot" style=${{ background: R.atrasada(a) ? 'var(--red)' : a.prioridade === 'Alta' ? 'var(--orange)' : 'var(--navy-2)' }}></span><div style=${{ minWidth: 0, flex: 1 }}><div class="ellipsis small strong">${a.titulo}${selo(a)}</div><div class="small muted ellipsis">${U.data(a.data)} · ${R.nomeCliente(a.clienteId) || a.categoria}${p && p.codigo ? ' · ' + p.codigo : ''} · ${R.curtoUsuario(a.responsavelId)}</div></div></div>`; };
    return html`<div class="col" style=${{ gap: 12 }}>
      <div class="grid g3"><${Kpi} label="Atrasadas" value=${reais.filter(R.atrasada).length} small/><${Kpi} label="Hoje" value=${reais.filter(a => a.data === h).length} small/><${Kpi} label="7 dias" value=${reais.filter(a => a.data > h && a.data <= U.addDias(h, 7)).length} small/></div>
      ${semFup > 0 && html`<div class="notice warn small" style=${{ cursor: 'pointer' }} onClick=${() => irPara('agenda/followup')}><${Icon} n="bell" s=${15}/><div><b>${semFup} oportunidade(s) aberta(s) sem follow-up definido.</b> Ver em Follow-up.</div></div>`}
      ${atr.length > 0 && html`<${Card} title="Atrasadas" sub="Notificação de pendências">${atr.sort((a, b) => U.cmp(a.data, b.data)).slice(0, 8).map(item)}${atr.length > 8 && html`<div class="small muted">+ ${atr.length - 8}</div>`}</${Card}>`}
      <${Card} title="Hoje e próximos 7 dias">${hoje.concat(sem).sort((a, b) => U.cmp(a.data + a.hora, b.data + b.hora)).slice(0, 10).map(item)}${!hoje.length && !sem.length && html`<div class="small muted">Nada agendado.</div>`}</${Card}>
      <${PosVendaAFazer}/>
      ${lembr.length > 0 && html`<${Card} title="Lembretes">${lembr.slice(0, 6).map(item)}</${Card}>`}
      <${Aniversarios}/>
    </div>`;
  }

  /* =========================================================
     Calendário (dia / semana / mês / lista)
     ========================================================= */
  function Calendario() {
    DB.useDB();
    const F = UI.useFiltros(filtrosBase, 'cal');
    const [vis, setVis] = useState('mes'); const [ref, setRef] = useState(U.hoje()); const [pv, setPv] = useState(true);
    const atvs = useMemo(() => filtrarAtv(F.f), [DB.version, F.f]);
    const pvEventos = useMemo(() => pv && (!F.f.cat || F.f.cat === 'Pós-venda') && (!F.f.status || F.f.status === 'A fazer') ? R.posVendaAgenda().filter(x => (!F.f.resp || x.proposta.vendedorId === F.f.resp) && R.doUsuario(x.proposta) && (!(F.f.ini || F.f.fim) || U.noPeriodo(x.prevista, F.f.ini, F.f.fim)) && (!F.f.q || U.normTxt(R.nomeCliente(x.proposta.clienteId) + ' ' + x.proposta.codigo).includes(U.normTxt(F.f.q)))).map(x => ({ id: 'pv' + x.proposta.id, virtual: x, categoria: 'Pós-venda', titulo: 'Pós-venda ' + x.checkpoint.dias + 'd — ' + R.nomeCliente(x.proposta.clienteId), clienteId: x.proposta.clienteId, propostaId: x.proposta.id, oportunidadeId: x.proposta.oportunidadeId, data: x.prevista, status: 'A fazer', hora: '', responsavelId: x.proposta.vendedorId, prioridade: 'Média' })) : [], [DB.version, pv, F.f]);
    const evs = atvs.concat(pvEventos);
    const porDia = U.groupBy(evs, a => a.data);
    const abrir = a => a.virtual ? registrarToque(a.virtual) : CRM.abrir('atividade', { id: a.id });
    const nova = d => CRM.abrir('atividade', { inicial: { data: d } });
    const navegar = n => setRef(r => vis === 'mes' ? U.addMeses(r.slice(0, 8) + '01', n) : U.addDias(r, n * (vis === 'semana' ? 7 : 1)));
    const dica = a => { const p = propDaAtv(a); const op = opDaAtv(a); return [a.titulo, R.nomeCliente(a.clienteId), p && p.codigo, etapaOp(op), (op || p) && U.brl(valorDe(op, p)), R.nomeUsuario(a.responsavelId), a.exemplo && 'EXEMPLO (teste)'].filter(Boolean).join(' · '); };
    const ev = a => html`<span key=${a.id} class=${'ev ' + a.categoria + (a.status === 'Feito' ? ' done' : '') + (R.atrasada(a) ? ' late' : '')} title=${dica(a)} onClick=${e => { e.stopPropagation(); abrir(a); }}>${a.exemplo && html`<i class="ag-ex-mini">Exemplo</i>`}${a.hora ? a.hora + ' ' : ''}${a.titulo}</span>`;
    const linhaDia = a => { const p = propDaAtv(a); const op = opDaAtv(a); return html`<div key=${a.id} class="list-item" style=${{ cursor: 'pointer' }} onClick=${() => abrir(a)}><b class="num" style=${{ width: 50 }}>${a.hora || '—'}</b><${Badge} c=${{ 'Follow-up': 'orange', Visita: 'blue', 'Pós-venda': 'green' }[a.categoria] || 'navy'}>${a.categoria}</${Badge}>
      <div style=${{ flex: 1, minWidth: 0 }}><div class="strong">${a.titulo}${selo(a)}</div><div class="small muted">${[R.nomeCliente(a.clienteId), localAtv(a), p && p.codigo, op && op.titulo, R.nomeUsuario(a.responsavelId)].filter(Boolean).join(' · ')}</div></div>
      ${op && html`<${Badge} c="navy">${etapaOp(op)}</${Badge}>`}${(op || p) && html`<span class="num small" style=${{ width: 110, textAlign: 'right' }}>${U.brl(valorDe(op, p))}</span>`}
      ${a.virtual ? html`<${Badge}>previsto</${Badge}>` : statusAtv(a)}</div>`; };
    let titulo = '', corpo;
    if (vis === 'mes') {
      const d1 = U.parse(ref.slice(0, 8) + '01'); titulo = U.MESES_LONGOS[d1.getMonth()] + ' ' + d1.getFullYear();
      const ini = U.inicioSemana(U.iso(d1)); const dias = Array.from({ length: 42 }, (_, i) => U.addDias(ini, i));
      corpo = html`<div class="cal">${U.DIAS_SEMANA.map(d => html`<div key=${d} class="dh">${d}</div>`)}${dias.map(d => { const l = (porDia[d] || []).sort((a, b) => U.cmp(a.hora, b.hora)); return html`<div key=${d} class=${'d' + (d.slice(5, 7) !== ref.slice(5, 7) ? ' out' : '') + (d === U.hoje() ? ' today' : '')} onClick=${() => nova(d)}>
        <div class="n">${Number(d.slice(8))}</div>${l.slice(0, 4).map(ev)}${l.length > 4 && html`<span class="small muted" onClick=${e => { e.stopPropagation(); setRef(d); setVis('dia'); }}>+${l.length - 4} mais</span>`}</div>`; })}</div>`;
    } else if (vis === 'semana') {
      const ini = U.inicioSemana(ref); const dias = Array.from({ length: 7 }, (_, i) => U.addDias(ini, i)); titulo = U.data(dias[0]) + ' a ' + U.data(dias[6]);
      corpo = html`<div class="cal">${dias.map((d, i) => html`<div key=${d} class="dh">${U.DIAS_SEMANA[i]} ${d.slice(8)}/${d.slice(5, 7)}</div>`)}${dias.map(d => html`<div key=${d} class=${'d' + (d === U.hoje() ? ' today' : '')} style=${{ minHeight: 320 }} onClick=${() => nova(d)}>${(porDia[d] || []).sort((a, b) => U.cmp(a.hora, b.hora)).map(ev)}</div>`)}</div>`;
    } else if (vis === 'dia') {
      titulo = U.DIAS_SEMANA[U.parse(ref).getDay()] + ', ' + U.data(ref); const l = (porDia[ref] || []).sort((a, b) => U.cmp(a.hora, b.hora));
      corpo = l.length ? html`<div>${l.map(linhaDia)}</div>` : html`<${UI.Empty} icon="calendar" title="Nenhuma atividade neste dia"><${Btn} sm v="primary" icon="plus" onClick=${() => nova(ref)}>Nova atividade</${Btn}></${UI.Empty}>`;
    } else {
      titulo = 'Lista de atividades';
      corpo = html`<${Table} rows=${atvs} sortInicial=${{ k: 'data', d: 'asc' }} onRow=${abrir} cols=${[{ k: 'data', t: 'Data', r: a => U.data(a.data) + (a.hora ? ' ' + a.hora : '') }, { k: 'categoria', t: 'Categoria' }, { k: 'titulo', t: 'Atividade', r: a => html`<span>${a.titulo}${selo(a)}</span>` },
        { k: 'cli', t: 'Cliente', v: a => R.nomeCliente(a.clienteId), r: a => html`<div>${R.nomeCliente(a.clienteId) || '—'}<div class="small muted">${localAtv(a)}</div></div>` }, { k: 'prop', t: 'Proposta', v: a => (propDaAtv(a) || {}).codigo, r: propLink },
        { k: 'etapa', t: 'Estágio', v: a => etapaOp(opDaAtv(a)), r: a => html`<span class="small">${etapaOp(opDaAtv(a))}</span>` }, { k: 'valor', t: 'Valor', al: 'r', v: a => valorDe(opDaAtv(a), propDaAtv(a)), r: a => { const v = valorDe(opDaAtv(a), propDaAtv(a)); return v ? html`<span class="num nowrap">${U.brl(v)}</span>` : ''; } },
        { k: 'resp', t: 'Responsável', v: a => R.nomeUsuario(a.responsavelId), r: a => R.curtoUsuario(a.responsavelId) }, { k: 'prioridade', t: 'Prioridade', r: a => html`<${Status} s=${a.prioridade}/>` }, { k: 'status', t: 'Status', v: a => a.status, r: a => a.virtual ? html`<${Badge}>previsto</${Badge}>` : statusAtv(a) }, { k: 'rec', t: 'Recorrência', r: a => a.recorrencia && a.recorrencia !== 'Nenhuma' ? a.recorrencia : '' }]}/>`;
    }
    return html`<div>
      <${BarraFiltros} F=${F} right=${html`<${Btn} icon="download" onClick=${() => exportarAtv(atvs, 'Agenda')}>Excel</${Btn}><${Btn} v="primary" icon="plus" onClick=${() => nova(U.hoje())}>Nova atividade</${Btn}>`}/>
      <div class="grid g-cal">
        <${Card} pad=${false}>
          <div class="card-h"><${Btn} sm icon="left" onClick=${() => navegar(-1)}/><${Btn} sm onClick=${() => setRef(U.hoje())}>Hoje</${Btn}><${Btn} sm icon="right" onClick=${() => navegar(1)}/><h3 style=${{ marginLeft: 6 }}>${titulo}</h3>
            <div class="right"><${UI.Check} checked=${pv} onChange=${setPv} label="Pós-venda previsto"/><${Seg} value=${vis} onChange=${setVis} options=${[{ v: 'dia', l: 'Dia' }, { v: 'semana', l: 'Semana' }, { v: 'mes', l: 'Mês' }, { v: 'lista', l: 'Lista' }]}/></div></div>
          <div style=${{ padding: vis === 'lista' ? 0 : 12 }}>${corpo}</div>
          <div class="card-b row small muted" style=${{ borderTop: '1px solid var(--line-2)' }}><span class="ev Follow-up" style=${{ display: 'inline-block' }}>Follow-up</span><span class="ev Visita" style=${{ display: 'inline-block' }}>Visita</span><span class="ev Pós-venda" style=${{ display: 'inline-block' }}>Pós-venda</span><span class="ev" style=${{ display: 'inline-block' }}>Tarefa / lembrete</span><span class="ev late" style=${{ display: 'inline-block' }}>Atrasada</span><span>· passe o mouse para ver cliente, proposta, estágio e valor · clique em um dia para criar</span></div>
        </${Card}>
        <${Pendencias}/>
      </div></div>`;
  }

  /* =========================================================
     Follow-up (Agenda de follow-up do R17)
     ========================================================= */
  function FollowUp() {
    DB.useDB();
    const F = UI.useFiltros({ ...filtrosBase, status: 'A fazer' }, 'fup');
    const rows = useMemo(() => filtrarAtv(F.f, 'Follow-up'), [DB.version, F.f]);
    const h = U.hoje(); const lim = h7();
    const abertas = useMemo(() => oportunidadesAbertas(true).filter(x => R.doUsuario(x.op)), [DB.version]);
    const t = U.normTxt(F.f.q || '');
    const semFup = abertas.filter(x => !x.fup && (!F.f.resp || x.op.vendedorId === F.f.resp) && (!t || U.normTxt([x.op.titulo, R.nomeCliente(x.op.clienteId), codigosOp(x.op)].join(' ')).includes(t)));
    const mostraSemFup = (!F.f.status || F.f.status === 'A fazer') && !F.f.prio && !F.f.ini && !F.f.fim;
    // indicadores (sem a linha de EXEMPLO)
    const pendReais = DB.all('atividades').filter(a => fupAberto(a) && !a.exemplo && R.doUsuario(a, 'responsavelId') && (!F.f.resp || a.responsavelId === F.f.resp));
    const abertasReais = abertas.filter(x => !x.op.exemplo && (!F.f.resp || x.op.vendedorId === F.f.resp));
    const k = { atr: pendReais.filter(a => a.data && a.data < h).length, hoje: pendReais.filter(a => a.data === h).length, sem: pendReais.filter(a => a.data > h && a.data <= lim).length, depois: pendReais.filter(a => a.data > lim).length, semFup: abertasReais.filter(x => !x.fup).length };
    const grupos = [['Atrasados', 'red', a => R.atrasada(a)], ['Hoje', 'amber', a => a.status === 'A fazer' && a.data === h], ['Próximos 7 dias', 'blue', a => a.status === 'A fazer' && a.data > h && a.data <= lim], ['Depois', '', a => a.status === 'A fazer' && a.data > lim], ['Sem data', 'amber', a => a.status === 'A fazer' && !a.data], ['Concluídos', 'green', a => a.status === 'Feito'], ['Cancelados', '', a => a.status === 'Cancelado']];
    // propostas enviadas sem follow-up agendado (alerta: paradas > 21 dias)
    const comFup = new Set(DB.all('atividades').filter(a => a.status === 'A fazer' && a.propostaId).map(a => a.propostaId));
    const paradas = R.reais('propostas').filter(p => !p.arquivada && p.categoria === 'Comercial' && R.resultado(p) === 'aberta' && p.dataEnvio && U.dias(p.dataEnvio, h) > 21 && !comFup.has(p.id) && R.doUsuario(p) && (!F.f.resp || p.vendedorId === F.f.resp)).sort((a, b) => U.cmp(a.dataEnvio, b.dataEnvio));
    const [verParadas, setVP] = useState(false);
    const prospSemVisita = useMemo(() => { const comVisita = new Set(DB.all('atividades').filter(a => a.categoria === 'Visita' && a.status === 'A fazer' && a.prospeccaoId).map(a => a.prospeccaoId)); const fim = ['Visitado', 'Evoluiu', 'Descartado'].map(n => R.idLista('statusProspeccao', n)); return R.reais('prospeccoes').filter(p => !comVisita.has(p.id) && !fim.includes(p.statusId) && !p.oportunidadeId && R.doUsuario(p, 'vendedorIds')).length; }, [DB.version]);
    const colCliente = { k: 'cli', t: 'Cliente', v: a => R.nomeCliente(a.clienteId), r: a => html`<div><b style=${{ fontWeight: 600 }}>${R.nomeCliente(a.clienteId) || '—'}</b>${selo(a)}<div class="small muted">${localAtv(a)}</div></div>` };
    const colOp = { k: 'op', t: 'Oportunidade', v: a => (opDaAtv(a) || {}).titulo, r: a => { const op = opDaAtv(a); return op ? html`<div style=${{ maxWidth: 240 }}><a href="#" class="ellipsis" style=${{ display: 'block' }} onClick=${e => abrirOp(e, op)} title=${op.titulo}>${op.titulo || '(sem título)'}</a><span class="small muted">${etapaOp(op)}</span></div>` : html`<span class="muted">—</span>`; } };
    const colValor = { k: 'valor', t: 'Valor', al: 'r', v: a => valorDe(opDaAtv(a), propDaAtv(a)), r: a => { const v = valorDe(opDaAtv(a), propDaAtv(a)); return v ? html`<span class="num nowrap">${U.brl(v)}</span>` : html`<span class="muted">—</span>`; } };
    const colsPend = [
      { k: 'data', t: 'Próximo contato', r: a => html`<b class=${R.atrasada(a) ? 'delta-down' : ''}>${U.data(a.data)}${a.hora ? ' ' + a.hora : ''}</b>` },
      colCliente, { k: 'prop', t: 'Proposta', v: a => (propDaAtv(a) || {}).codigo, r: propLink }, colOp, colValor,
      { k: 'titulo', t: 'Próxima ação', r: a => html`<span class="ellipsis" style=${{ maxWidth: 220, display: 'inline-block' }} title=${a.titulo}>${a.titulo}</span>` }, { k: 'resp', t: 'Responsável', v: a => R.nomeUsuario(a.responsavelId), r: a => R.curtoUsuario(a.responsavelId) },
      { k: 'prioridade', t: 'Prioridade', r: a => html`<${Status} s=${a.prioridade}/>` },
      { k: 'acoes', t: '', nosort: true, r: a => html`<${Btn} sm icon="refresh" title="Registrar contato e reagendar" onClick=${() => CRM.abrir('agendaRegistrarFollowup', { atividadeId: a.id })}>Registrar</${Btn}>` },
    ];
    const colsFeitos = [
      { k: 'dataConclusao', t: 'Data do contato', r: a => U.data(a.dataConclusao || a.data) }, colCliente, { k: 'prop', t: 'Proposta', v: a => (propDaAtv(a) || {}).codigo, r: propLink }, colOp,
      { k: 'titulo', t: 'Ação', r: a => html`<span class="ellipsis" style=${{ maxWidth: 220, display: 'inline-block' }}>${a.titulo}</span>` }, { k: 'tipo', t: 'Tipo', v: a => R.nomeLista(a.tipoAtividadeId), r: a => R.nomeLista(a.tipoAtividadeId) },
      { k: 'resp', t: 'Responsável', v: a => R.nomeUsuario(a.responsavelId), r: a => R.curtoUsuario(a.responsavelId) }, { k: 'status', t: 'Status', v: a => a.status, r: statusAtv }, { k: 'resultado', t: 'Resultado', r: a => html`<span class="small">${a.resultado}</span>` },
    ];
    const colsSem = [
      { k: 'cli', t: 'Cliente', v: x => R.nomeCliente(x.op.clienteId), r: x => html`<div><b style=${{ fontWeight: 600 }}>${R.nomeCliente(x.op.clienteId) || '—'}</b>${selo(x.op)}<div class="small muted">${localDe(x.op.clienteId, x.op.sedeId)}</div></div>` },
      { k: 'prop', t: 'Proposta', v: x => codigosOp(x.op), r: x => { const ps = propsDaOp(x.op); return ps.length ? html`<span>${ps.slice(0, 2).map((p, i) => html`<span key=${p.id}>${i ? ', ' : ''}<a href="#" onClick=${e => abrirProposta(e, p)}>${p.codigo || '(sem código)'}</a></span>`)}${ps.length > 2 ? ' +' + (ps.length - 2) : ''}</span>` : html`<span class="muted">—</span>`; } },
      { k: 'op', t: 'Oportunidade', v: x => x.op.titulo, r: x => html`<a href="#" class="ellipsis" style=${{ display: 'inline-block', maxWidth: 260 }} title=${x.op.titulo} onClick=${e => abrirOp(e, x.op)}>${x.op.titulo || '(sem título)'}</a>` },
      { k: 'etapa', t: 'Estágio', v: x => R.ordemEtapa(x.op.etapaId), r: x => html`<${Badge} c="navy">${etapaOp(x.op) || '—'}</${Badge}>` },
      { k: 'status', t: 'Status', v: x => (propsDaOp(x.op)[0] || {}).status, r: x => { const p = propsDaOp(x.op)[0]; return p ? html`<${Status} s=${p.status}/>` : html`<span class="muted">—</span>`; } },
      { k: 'valor', t: 'Valor', al: 'r', v: x => R.valorOp(x.op), r: x => html`<span class="num nowrap">${U.brl(R.valorOp(x.op))}</span>` },
      { k: 'ult', t: 'Última interação', v: x => x.op.ultimaInteracao || '', r: x => U.data(x.op.ultimaInteracao || (x.op.criadoEm || '').slice(0, 10)) },
      { k: 'resp', t: 'Responsável', v: x => R.nomeUsuario(x.op.vendedorId), r: x => R.curtoUsuario(x.op.vendedorId) },
      { k: 'acoes', t: '', nosort: true, r: x => html`<${Btn} sm icon="refresh" title="Registrar contato e agendar follow-up" onClick=${() => CRM.abrir('agendaRegistrarFollowup', { oportunidadeId: x.op.id })}>Agendar</${Btn}>` },
    ];
    const cardGrupo = (nome, cor, l, cols, ordem) => html`<${Card} key=${nome} className="mb" pad=${false} title=${html`<span class="row"><${Badge} c=${cor}>${l.length}</${Badge}> ${nome}</span>`}>
      <${Table} cols=${cols} rows=${l} pageSize=${15} sortInicial=${ordem} onRow=${a => a.op && !a.categoria ? CRM.abrir('oportunidade', { id: a.op.id }) : CRM.abrir('atividade', { id: a.id })}/></${Card}>`;
    const kpi = (label, v, cor, title) => html`<${Kpi} label=${html`<span class="dot" style=${{ background: cor }}></span>${label}`} value=${U.int(v)} small title=${title}/>`;
    return html`<div>
      <${BarraFiltros} F=${F} semCat=${true} right=${html`<${Btn} icon="download" onClick=${() => relatorioSemanal(F.f.resp)} title="CSV: atrasados, hoje, próximos 7 dias e oportunidades sem follow-up">Relatório semanal</${Btn}><${Btn} icon="download" onClick=${() => exportarAtv(rows, 'Followup')}>Excel</${Btn}><${Btn} v="primary" icon="plus" onClick=${() => CRM.abrir('atividade', { inicial: { categoria: 'Follow-up' } })}>Novo follow-up</${Btn}>`}/>
      <div class="ag-kpis mb">
        ${kpi('Atrasados', k.atr, 'var(--red)')}${kpi('Hoje', k.hoje, 'var(--amber)')}${kpi('Próximos 7 dias', k.sem, 'var(--blue)')}${kpi('Depois', k.depois, 'var(--muted)')}
        ${kpi('Sem follow-up definido', k.semFup, 'var(--orange)', 'Oportunidades abertas sem follow-up "A fazer"')}${kpi('Oportunidades abertas', abertasReais.length, 'var(--navy)')}
      </div>
      ${paradas.length > 0 && html`<div class="notice warn mb"><${Icon} n="bell" s=${16}/><div style=${{ flex: 1 }}><b>${paradas.length} proposta(s) enviada(s) há mais de 21 dias sem follow-up agendado.</b> <a href="#" onClick=${e => { e.preventDefault(); setVP(!verParadas); }}>${verParadas ? 'ocultar' : 'ver lista'}</a>
        ${verParadas && html`<div class="mt">${paradas.slice(0, 30).map(p => html`<div key=${p.id} class="list-item small"><span class="num">${p.codigo}</span><span class="ellipsis" style=${{ flex: 1 }}>${R.nomeCliente(p.clienteId)} — ${p.descricao}</span><span class="muted">enviada ${U.data(p.dataEnvio)}</span><${Btn} sm icon="plus" onClick=${() => CRM.abrir('agendaRegistrarFollowup', { oportunidadeId: p.oportunidadeId })}>Agendar</${Btn}></div>`)}</div>`}</div></div>`}
      <div class="grid g2 mb ag-topo"><${PosVendaAFazer} resp=${F.f.resp} limite=${6}/><${Aniversarios}/></div>
      ${grupos.slice(0, 5).map(([nome, cor, fn]) => { const l = rows.filter(fn); return l.length ? cardGrupo(nome, cor, l, colsPend, { k: 'data', d: 'asc' }) : null; })}
      ${mostraSemFup && semFup.length > 0 && html`<${Card} className="mb" pad=${false} title=${html`<span class="row"><${Badge} c="orange">${semFup.length}</${Badge}> Sem follow-up definido</span>`} sub="Oportunidades abertas sem follow-up a fazer — defina a próxima ação">
        <${Table} cols=${colsSem} rows=${semFup} pageSize=${15} sortInicial=${{ k: 'ult', d: 'asc' }} onRow=${x => CRM.abrir('oportunidade', { id: x.op.id })}/>
        ${prospSemVisita > 0 && html`<div class="card-b small muted" style=${{ borderTop: '1px solid var(--line-2)' }}>Além disso, ${prospSemVisita} prospecção(ões) em aberto sem visita agendada — <a href="#" onClick=${e => { e.preventDefault(); irPara('prospeccao/visitas'); }}>ver em Prospecção</a>.</div>`}</${Card}>`}
      ${grupos.slice(5).map(([nome, cor, fn]) => { const l = rows.filter(fn); return l.length ? cardGrupo(nome, cor, l, colsFeitos, { k: 'dataConclusao', d: 'desc' }) : null; })}
      ${!rows.length && !(mostraSemFup && semFup.length) && html`<${Card}><${UI.Empty} icon="calendar" title="Nenhum follow-up no filtro">Ajuste os filtros ou crie um novo follow-up.</${UI.Empty}></${Card}>`}
    </div>`;
  }

  /* =========================================================
     Pós-vendas (cadência 30/90/180/360 dias)
     ========================================================= */
  function PosVendas() {
    DB.useDB();
    const [modo, setModo] = useState('acomp');
    const F = UI.useFiltros({ ...filtrosBase, recentes: '0' }, 'posv2');
    const h = U.hoje();
    const t = U.normTxt(F.f.q || '');
    const todos = useMemo(() => pvProjetos(), [DB.version]);
    const filtra = x => (!F.f.resp || x.proposta.vendedorId === F.f.resp) && R.doUsuario(x.proposta) && (F.f.recentes !== '1' || x.base >= U.addDias(h, -400))
      && (!t || U.normTxt(R.nomeCliente(x.proposta.clienteId) + ' ' + x.proposta.codigo + ' ' + x.proposta.descricao).includes(t)) && (!(F.f.ini || F.f.fim) || (x.prox && U.noPeriodo(x.prox.prevista, F.f.ini, F.f.fim)));
    const ativos = todos.filter(x => !x.encerrado && filtra(x));
    const encerrados = todos.filter(x => x.encerrado && filtra(x));
    const manuais = filtrarAtv({ ...F.f, status: 'A fazer' }, 'Pós-venda');
    const feitos = filtrarAtv({ ...F.f, status: 'Feito' }, 'Pós-venda');
    const cfg = pvCfg();
    const cont = n => ativos.filter(x => x.faixa === n).length;
    const grupos = [['Atrasado', 'red'], ['Próximos 30 dias', 'amber'], ['Futuros', 'blue'], ['Ciclo completo', 'green'], ['Sem data', '']];
    const colsProj = [
      { k: 'prevista', t: 'Próximo toque', v: x => x.prox ? x.prox.prevista : '', r: x => x.prox && x.prox.prevista ? html`<${Badge} c=${x.prox.prevista < h ? 'red' : x.prox.prevista <= U.addDias(h, 7) ? 'amber' : 'blue'}>${U.data(x.prox.prevista)}</${Badge}>` : html`<span class="muted">—</span>` },
      { k: 'cli', t: 'Cliente', v: x => R.nomeCliente(x.proposta.clienteId), r: x => html`<div><b style=${{ fontWeight: 600 }}>${R.nomeCliente(x.proposta.clienteId)}</b><div class="small muted">${localDe(x.proposta.clienteId, x.proposta.sedeId)}</div></div>` },
      { k: 'prop', t: 'Proposta', v: x => x.proposta.codigo, r: x => html`<div style=${{ maxWidth: 260 }}><a href="#" onClick=${e => abrirProposta(e, x.proposta)}>${x.proposta.codigo || '(sem código)'}</a><div class="small muted ellipsis" title=${x.proposta.descricao}>${x.proposta.descricao}</div></div>` },
      { k: 'base', t: 'Entregue', v: x => x.base, r: x => U.data(x.base) },
      { k: 'valor', t: 'Valor', al: 'r', v: x => R.valorAprovado(x.proposta), r: x => html`<span class="num nowrap">${U.brl(R.valorAprovado(x.proposta))}</span>` },
      { k: 'cad', t: 'Cadência / próximo checkpoint', v: x => x.prox ? x.prox.dias : 9999, r: x => html`<div style=${{ maxWidth: 230 }}><${Cadencia} x=${x}/><div class="small">${x.prox ? html`<b>${x.prox.dias} dias</b> — ${x.prox.rotulo}` : html`<b style=${{ color: 'var(--green)' }}>ciclo completo</b>`}</div><div class="small muted">${x.toques} toque(s)</div></div>` },
      { k: 'resp', t: 'Responsável', v: x => R.nomeUsuario(x.proposta.vendedorId), r: x => R.curtoUsuario(x.proposta.vendedorId) },
      { k: 'acoes', t: '', nosort: true, r: x => html`${x.prox && html`<${Btn} sm v="primary" icon="check" onClick=${() => registrarToque({ proposta: x.proposta, checkpoint: x.prox })} title="Registrar toque de pós-venda">Toque</${Btn}>`}<${Btn} sm v="ghost" icon="compass" title="Recompra → cria prospecção" onClick=${() => recompra(x.proposta)}/><${Btn} sm v="ghost" icon="ban" title="Encerrar pós-venda" onClick=${() => encerrarPV(x.proposta)}/>` }];
    const campoCols = cfg.campos.map(c => ({ k: 'pv_' + c.k, t: c.l, v: a => (a.posVenda || {})[c.k] || '', r: a => html`<span class="small">${(a.posVenda || {})[c.k] || ''}</span>` }));
    return html`<div>
      <div class="row mb"><${Seg} value=${modo} onChange=${setModo} options=${[{ v: 'acomp', l: 'Em acompanhamento (' + ativos.length + ')' }, { v: 'feitos', l: 'Toques realizados (' + feitos.length + ')' }, { v: 'encerrados', l: 'Encerrados (' + encerrados.length + ')' }]}/><div class="spacer"></div>
        <${Btn} icon="download" onClick=${() => exportarAtv(modo === 'feitos' ? feitos : manuais, 'Pos_vendas')}>Excel</${Btn}><${Btn} v="primary" icon="plus" onClick=${() => CRM.abrir('atividade', { inicial: { categoria: 'Pós-venda' } })}>Nova atividade de pós-venda</${Btn}></div>
      <div class="ag-kpis mb">
        <${Kpi} label="Em acompanhamento" value=${U.int(ativos.length)} small/><${Kpi} label="Atrasados" value=${U.int(cont('Atrasado'))} small/><${Kpi} label="Próximos 30 dias" value=${U.int(cont('Próximos 30 dias'))} small/>
        <${Kpi} label="Ciclo completo" value=${U.int(cont('Ciclo completo'))} small/><${Kpi} label="Encerrados" value=${U.int(encerrados.length)} small/><${Kpi} label="Toques registrados" value=${U.int(feitos.filter(a => !a.exemplo && a.checkpointDias).length)} small/>
      </div>
      <${Filtros} ativos=${F.ativos} limpar=${F.limpar}>
        <${FBusca} value=${F.f.q} onChange=${v => F.set('q', v)} placeholder="Cliente, proposta ou descrição"/>
        <${FSel} label="Responsável" value=${F.f.resp} onChange=${v => F.set('resp', v)} options=${R.optsUsuarios()}/>
        ${modo !== 'feitos' && html`<${Field} label="Pedidos"><${Seg} value=${F.f.recentes} onChange=${v => F.set('recentes', v)} options=${[{ v: '0', l: 'Todos' }, { v: '1', l: 'Últimos 13 meses' }]}/></${Field}>`}
        <${UI.FPeriodo} label=${modo === 'feitos' ? 'Período' : 'Próximo toque'} ini=${F.f.ini} fim=${F.f.fim} onIni=${v => F.set('ini', v)} onFim=${v => F.set('fim', v)}/>
      </${Filtros}>
      ${modo === 'acomp' ? html`<div>
        <div class="notice mb small"><${Icon} n="life" s=${15}/><div>Projetos ganhos em acompanhamento por cadência (${cfg.checkpoints.map(c => c.dias).join('/')} dias a partir da data do pedido). A base instalada é onde nasce a recompra — peça, manutenção, aluguel e o próximo capex. Cadência e campos do toque em Cadastros › Pós-venda.</div></div>
        ${!ativos.length && html`<${Card} className="mb"><${UI.Empty} icon="life" title="Nenhum projeto em pós-venda">Propostas aprovadas entram aqui automaticamente.</${UI.Empty}></${Card}>`}
        ${grupos.map(([nome, cor]) => { const l = ativos.filter(x => x.faixa === nome); return l.length ? html`<${Card} key=${nome} className="mb" pad=${false} title=${html`<span class="row"><${Badge} c=${cor}>${l.length}</${Badge}> ${nome}</span>`}>
          <${Table} rows=${l} cols=${colsProj} pageSize=${15} sortInicial=${nome === 'Ciclo completo' ? { k: 'base', d: 'desc' } : { k: 'prevista', d: 'asc' }} onRow=${x => CRM.abrir('propostaDetalhe', { id: x.proposta.id })}/></${Card}>` : null; })}
        <${Card} pad=${false} title="Atividades de pós-venda a fazer" sub="Criadas manualmente ou como próxima ação de um toque">
          <${Table} rows=${manuais} pageSize=${20} onRow=${a => CRM.abrir('atividade', { id: a.id })} sortInicial=${{ k: 'data', d: 'asc' }} cols=${[{ k: 'data', t: 'Data prevista', r: a => html`<b class=${R.atrasada(a) ? 'delta-down' : ''}>${U.data(a.data)}</b>` }, { k: 'cli', t: 'Cliente', v: a => R.nomeCliente(a.clienteId), r: a => html`<span>${R.nomeCliente(a.clienteId)}${selo(a)}</span>` }, { k: 'prop', t: 'Proposta', v: a => (propDaAtv(a) || {}).codigo, r: propLink }, { k: 'resp', t: 'Responsável', r: a => R.curtoUsuario(a.responsavelId) }, { k: 'prioridade', t: 'Prioridade', r: a => html`<${Status} s=${a.prioridade}/>` }, { k: 'titulo', t: 'Descrição' }, { k: 'status', t: 'Status', r: statusAtv }]} vazio="Nenhuma atividade manual de pós-venda pendente."/></${Card}></div>`
      : modo === 'feitos' ? html`<${Card} pad=${false} title="Toques de pós-venda realizados"><${Table} rows=${feitos} pageSize=${25} onRow=${a => CRM.abrir('atividade', { id: a.id })} sortInicial=${{ k: 'dataConclusao', d: 'desc' }} cols=${[
            { k: 'dataConclusao', t: 'Data', r: a => U.data(a.dataConclusao || a.data) }, { k: 'cli', t: 'Cliente', v: a => R.nomeCliente(a.clienteId), r: a => R.nomeCliente(a.clienteId) }, { k: 'prop', t: 'Proposta', v: a => (propDaAtv(a) || {}).codigo, r: propLink },
            { k: 'chk', t: 'Checkpoint', v: a => Number(a.checkpointDias) || 0, r: a => a.checkpointDias ? a.checkpointDias + ' dias' : html`<span class="muted">avulso</span>` },
            ...campoCols, { k: 'resp', t: 'Responsável', r: a => R.curtoUsuario(a.responsavelId) }, { k: 'observacoes', t: 'Observações', r: a => html`<span class="small">${a.observacoes || (campoCols.length ? '' : a.resultado)}</span>` }]} vazio="Nenhum pós-venda registrado ainda."/></${Card}>`
      : html`<${Card} pad=${false} title="Pós-vendas encerrados" sub="Reabra para voltar a acompanhar a cadência"><${Table} rows=${encerrados} pageSize=${25} sortInicial=${{ k: 'cli', d: 'asc' }} onRow=${x => CRM.abrir('propostaDetalhe', { id: x.proposta.id })} cols=${[
            colsProj[1], colsProj[2], colsProj[3], colsProj[4], { k: 'cad', t: 'Toques', v: x => x.toques, r: x => html`<div><${Cadencia} x=${x}/><div class="small muted">${x.toques} toque(s)</div></div>` },
            { k: 'enc', t: 'Encerrado em', v: x => x.proposta.posVendaEncerradoEm || '', r: x => U.data(x.proposta.posVendaEncerradoEm) }, colsProj.find(c => c.k === 'resp'),
            { k: 'acoes', t: '', nosort: true, r: x => html`<${Btn} sm icon="restore" onClick=${() => reabrirPV(x.proposta)}>Reabrir</${Btn}>` }]} vazio="Nenhum pós-venda encerrado."/></${Card}>`}
    </div>`;
  }

  /* =========================================================
     Visitas
     ========================================================= */
  function Visitas() {
    DB.useDB();
    const F = UI.useFiltros(filtrosBase, 'visitas');
    const rows = useMemo(() => filtrarAtv(F.f, 'Visita'), [DB.version, F.f]);
    const nomeVisita = a => a.clienteId ? R.nomeCliente(a.clienteId) : (((DB.get('prospeccoes', a.prospeccaoId) || {}).empresa) || {}).nome || '—';
    return html`<div>
      <${BarraFiltros} F=${F} semCat=${true} right=${html`<${Btn} icon="download" onClick=${() => exportarAtv(rows, 'Visitas')}>Excel</${Btn}><${Btn} v="primary" icon="plus" onClick=${() => CRM.abrir('prospeccaoForm', {})}>Planejar visita</${Btn}>`}/>
      <div class="notice mb small"><${Icon} n="compass" s=${15}/>Visitas planejadas na Prospecção geram compromissos aqui automaticamente. Ao concluir a visita na Agenda, a prospecção é atualizada (status e resultado).</div>
      <${Card} pad=${false} title=${rows.length + ' visita(s)'}><${Table} rows=${rows} sortInicial=${{ k: 'data', d: 'desc' }} onRow=${a => CRM.abrir('atividade', { id: a.id })} cols=${[
        { k: 'data', t: 'Data', r: a => U.data(a.data) + (a.hora ? ' ' + a.hora : '') }, { k: 'emp', t: 'Empresa', v: nomeVisita, r: a => html`<b style=${{ fontWeight: 600 }}>${nomeVisita(a)}</b>${selo(a)}` },
        { k: 'local', t: 'Cidade/UF', r: a => { const p = DB.get('prospeccoes', a.prospeccaoId); const c = R.cliente(a.clienteId); return p ? [p.cidade || (c && c.cidade), p.uf || (c && c.uf)].filter(Boolean).join('/') : c ? [c.cidade, c.uf].filter(Boolean).join('/') : '—'; } },
        { k: 'descricao', t: 'Objetivo', r: a => html`<span class="small ellipsis" style=${{ maxWidth: 260, display: 'inline-block' }}>${a.descricao || a.titulo}</span>` }, { k: 'resp', t: 'Responsável', r: a => R.curtoUsuario(a.responsavelId) },
        { k: 'status', t: 'Status', v: a => a.status, r: statusAtv }, { k: 'resultado', t: 'Resultado', r: a => html`<span class="small">${a.resultado}</span>` },
        { k: 'acoes', t: '', nosort: true, r: a => a.prospeccaoId ? html`<${Btn} sm v="ghost" icon="compass" title="Abrir prospecção" onClick=${() => CRM.abrir('prospeccaoForm', { id: a.prospeccaoId })}/>` : '' }]}/></${Card}>
    </div>`;
  }

  Object.assign(CRM.ROTAS, { 'agenda/calendario': Calendario, 'agenda/followup': FollowUp, 'agenda/posvenda': PosVendas, 'agenda/visitas': Visitas });
})();
