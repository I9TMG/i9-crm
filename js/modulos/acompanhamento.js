/* =========================================================
   ACOMPANHAMENTO DE PROPOSTA — micro gerenciamento das atividades
   internas de cada proposta (ex.: "Acompanhamento do orçamento de
   elétrica — Gustavo — 27/11"). Tabela própria (store acompanhamentos):
   { propostaId, descricao, responsavelId, dataLimite, concluida, dataConclusao }
   Duas visões: tabela (agrupada por proposta) e calendário.
   ========================================================= */
(function () {
  const { html } = CRM.U; const U = CRM.U, DB = CRM.DB, R = CRM.R, UI = CRM.UI;
  const { useState, useMemo } = React;
  const { Field, Inp, Sel, Txt, Btn, Modal, Check, Badge, Icon, Card, Filtros, FSel, FBusca, Kpi, Seg } = UI;

  /** Propostas ativas do controle (não arquivadas e em andamento) para a lista suspensa. */
  const optsPropostas = atualId => R.propostasAtivas(null, true)
    .filter(p => R.resultado(p) === 'aberta' || p.id === atualId)
    .sort((a, b) => U.cmp(a.codigo, b.codigo))
    .map(p => ({ v: p.id, l: (p.codigo || '(sem código)') + ' — ' + R.nomeCliente(p.clienteId), s: p.descricao + (p.categoria === 'CAPEX' ? ' · CAPEX' : ''), k: U.normTxt([p.codigo, R.nomeCliente(p.clienteId), p.descricao].join(' ')) }));
  const rotuloProp = p => p ? [p.codigo || '(sem código)', R.nomeCliente(p.clienteId), p.descricao].filter(Boolean).join(' — ') : '(proposta removida)';
  const atrasada = a => !a.concluida && a.dataLimite && a.dataLimite < U.hoje();
  const concluir = (a, v) => DB.save('acompanhamentos', { ...a, concluida: v, dataConclusao: v ? U.hoje() : '' }, { resumo: (v ? 'Atividade concluída: ' : 'Atividade reaberta: ') + a.descricao });

  /* ---------- Janela de edição ---------- */
  function AcompForm({ id, inicial, onClose }) {
    DB.useDB();
    const orig = id ? DB.get('acompanhamentos', id) : null;
    const [f, setF] = useState(() => orig ? { ...orig } : { propostaId: '', descricao: '', responsavelId: R.vendoComo() || '', dataLimite: '', concluida: false, dataConclusao: '', ...(inicial || {}) });
    const [err, setErr] = useState({});
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const salvar = () => {
      const e = {}; if (!f.propostaId) e.propostaId = 'Selecione a proposta'; if (!(f.descricao || '').trim()) e.descricao = 'Obrigatório'; if (!f.responsavelId) e.responsavelId = 'Obrigatório';
      setErr(e); if (Object.keys(e).length) return UI.toast('Preencha os campos obrigatórios.', 'err');
      DB.save('acompanhamentos', { ...f, descricao: f.descricao.trim(), dataConclusao: f.concluida ? (f.dataConclusao || U.hoje()) : '' }, { resumo: (orig ? 'Atividade alterada: ' : 'Atividade incluída: ') + f.descricao });
      UI.toast('Atividade salva.', 'ok'); onClose();
    };
    const excluir = async () => { if (await UI.confirmar('Excluir esta atividade de acompanhamento?', { perigo: true, ok: 'Excluir' })) { DB.remove('acompanhamentos', id, { resumo: 'Atividade excluída: ' + f.descricao }); UI.toast('Atividade excluída.', 'ok'); onClose(); } };
    const p = DB.get('propostas', f.propostaId);
    return html`<${Modal} size="sm" icon="list" title=${orig ? 'Atividade de acompanhamento' : 'Nova atividade de acompanhamento'} sub=${p ? rotuloProp(p) : 'Acompanhamento de proposta'} onClose=${onClose}
      footer=${html`${orig && html`<${Btn} v="danger" icon="trash" onClick=${excluir}>Excluir</${Btn}>`}<div class="spacer"></div><${Btn} onClick=${onClose}>Cancelar</${Btn}><${Btn} v="primary" icon="check" onClick=${salvar}>Salvar</${Btn}>`}>
      <div class="form-grid">
        <${Field} c="12" label="Código da proposta" req err=${err.propostaId}><${UI.Combo} value=${f.propostaId} onChange=${v => set('propostaId', v)} options=${optsPropostas(f.propostaId)} placeholder="Pesquisar código, cliente ou descrição…" err=${err.propostaId}/></${Field}>
        <${Field} c="12" label="Descrição da atividade" req err=${err.descricao}><${Txt} value=${f.descricao} onChange=${v => set('descricao', v)} rows=${3} placeholder="ex.: Acompanhamento do orçamento de elétrica"/></${Field}>
        <${Field} c="6" label="Usuário" req err=${err.responsavelId}><${Sel} value=${f.responsavelId} onChange=${v => set('responsavelId', v)} options=${R.optsUsuarios(f.responsavelId)} err=${err.responsavelId}/></${Field}>
        <${Field} c="6" label="Data limite"><${Inp} type="date" value=${f.dataLimite} onChange=${v => set('dataLimite', v)}/></${Field}>
        <div class="field c12"><${Check} checked=${f.concluida} onChange=${v => set('concluida', v)} label="Atividade concluída"/>${f.concluida && f.dataConclusao && html`<span class="small muted"> em ${U.data(f.dataConclusao)}</span>`}</div>
      </div>
    </${Modal}>`;
  }
  CRM.MODAIS.acompanhamento = AcompForm;

  /* ---------- Linha de inclusão rápida ---------- */
  function NovaLinha() {
    const vazio = { propostaId: '', descricao: '', responsavelId: R.vendoComo() || '', dataLimite: '' };
    const [f, setF] = useState(vazio);
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const add = () => {
      if (!f.propostaId || !f.descricao.trim() || !f.responsavelId) return UI.toast('Informe proposta, descrição e usuário.', 'err');
      DB.save('acompanhamentos', { ...f, descricao: f.descricao.trim(), concluida: false, dataConclusao: '' }, { resumo: 'Atividade incluída: ' + f.descricao });
      UI.toast('Atividade adicionada.', 'ok'); setF({ ...vazio, propostaId: f.propostaId, responsavelId: f.responsavelId });
    };
    return html`<div class="card acomp-nova mb"><div class="card-b">
      <div class="acomp-nova-g">
        <${Field} label="Código da proposta"><${UI.Combo} value=${f.propostaId} onChange=${v => set('propostaId', v)} options=${optsPropostas()} placeholder="Selecione a proposta ativa…"/></${Field}>
        <${Field} label="Descrição da atividade"><${Inp} value=${f.descricao} onChange=${v => set('descricao', v)} placeholder="ex.: Verificar valor" onKeyDown=${e => { if (e.key === 'Enter') add(); }}/></${Field}>
        <${Field} label="Usuário"><${Sel} value=${f.responsavelId} onChange=${v => set('responsavelId', v)} options=${R.optsUsuarios()}/></${Field}>
        <${Field} label="Data limite"><${Inp} type="date" value=${f.dataLimite} onChange=${v => set('dataLimite', v)}/></${Field}>
        <div class="field" style=${{ justifyContent: 'flex-end' }}><${Btn} v="primary" icon="plus" onClick=${add}>Adicionar</${Btn}></div>
      </div></div></div>`;
  }

  /* ---------- Visão em tabela (agrupada por proposta) ---------- */
  function Tabela({ rows }) {
    const grupos = U.groupBy(rows, a => a.propostaId);
    const ordem = Object.keys(grupos).sort((a, b) => U.cmp((DB.get('propostas', a) || {}).codigo, (DB.get('propostas', b) || {}).codigo));
    if (!rows.length) return html`<${Card}><div class="empty">Nenhuma atividade no filtro. Use a linha acima para adicionar.</div></${Card}>`;
    return html`<${Card} pad=${false} title=${rows.length + ' atividade(s) em ' + ordem.length + ' proposta(s)'} sub="Marque a caixa para concluir · clique na linha para editar">
      <div class="tbl-wrap"><table class="tbl acomp-tbl">
        <thead><tr><th style=${{ width: 44 }}>Feita</th><th style=${{ width: 150 }}>Cód. da proposta</th><th>Descrição da atividade</th><th style=${{ width: 170 }}>Usuário</th><th style=${{ width: 150 }}>Data limite</th><th style=${{ width: 40 }}></th></tr></thead>
        <tbody>${ordem.map(pid => { const p = DB.get('propostas', pid); const l = grupos[pid].slice().sort((a, b) => (a.concluida - b.concluida) || U.cmp(a.dataLimite || '9999', b.dataLimite || '9999'));
          return [html`<tr key=${'g' + pid} class="acomp-grp"><td colspan="6"><a href="#" onClick=${e => { e.preventDefault(); p && CRM.abrir('propostaDetalhe', { id: p.id }); }}><b class="num">${p ? p.codigo || '(sem código)' : '—'}</b></a>
              <span> — ${p ? R.nomeCliente(p.clienteId) : ''}</span><span class="muted"> — ${p ? p.descricao : '(proposta removida)'}</span>
              ${p && p.categoria === 'CAPEX' && html` <${Badge} c="violet">CAPEX</${Badge}>`}${p && p.exemplo && html` <${Badge} c="amber">Exemplo</${Badge}>`}
              <span class="small muted acomp-cont">${l.filter(a => !a.concluida).length} pendente(s)</span></td></tr>`,
            ...l.map(a => html`<tr key=${a.id} class=${'click' + (a.concluida ? ' feita' : '') + (atrasada(a) ? ' late' : '')} onClick=${e => { if (!e.target.closest('input,button,a')) CRM.abrir('acompanhamento', { id: a.id }); }}>
              <td><input type="checkbox" checked=${!!a.concluida} title=${a.concluida ? 'Reabrir' : 'Concluir'} onChange=${e => concluir(a, e.target.checked)}/></td>
              <td class="num small muted">${p ? p.codigo : ''}</td>
              <td class="acomp-desc">${a.descricao}</td>
              <td>${R.nomeUsuario(a.responsavelId) || html`<span class="muted">—</span>`}</td>
              <td>${a.dataLimite ? html`<${Badge} c=${a.concluida ? 'green' : atrasada(a) ? 'red' : a.dataLimite <= U.addDias(U.hoje(), 3) ? 'amber' : 'blue'}>${U.data(a.dataLimite)}</${Badge}>` : html`<span class="muted small">sem data</span>`}${a.concluida && a.dataConclusao && html`<div class="small muted">feita ${U.data(a.dataConclusao)}</div>`}</td>
              <td><${Btn} sm v="ghost" icon="edit" title="Editar" onClick=${() => CRM.abrir('acompanhamento', { id: a.id })}/></td></tr>`)]; })}</tbody>
      </table></div></${Card}>`;
  }

  /* ---------- Visão em calendário ---------- */
  function Calendario({ rows }) {
    const [ref, setRef] = useState(U.hoje().slice(0, 8) + '01');
    const d0 = U.parse(ref); const ini = U.addDias(ref, -d0.getDay());
    const dias = Array.from({ length: 42 }, (_, i) => U.addDias(ini, i));
    const porDia = U.groupBy(rows.filter(a => a.dataLimite), a => a.dataLimite);
    const semData = rows.filter(a => !a.dataLimite && !a.concluida);
    const mover = n => setRef(U.addMeses(ref, n).slice(0, 8) + '01');
    return html`<div class="grid g-cal">
      <${Card} title=${U.MESES_LONGOS[d0.getMonth()] + ' de ' + d0.getFullYear()} right=${html`<${Btn} sm icon="left" onClick=${() => mover(-1)}/><${Btn} sm onClick=${() => setRef(U.hoje().slice(0, 8) + '01')}>Hoje</${Btn}><${Btn} sm icon="right" onClick=${() => mover(1)}/>`}>
        <div class="cal">${U.DIAS_SEMANA.map(d => html`<div key=${d} class="dh">${d}</div>`)}
          ${dias.map(d => html`<div key=${d} class=${'d' + (d.slice(5, 7) !== ref.slice(5, 7) ? ' out' : '') + (d === U.hoje() ? ' today' : '')} onClick=${e => { if (e.target === e.currentTarget || e.target.classList.contains('n')) CRM.abrir('acompanhamento', { inicial: { dataLimite: d } }); }}>
            <div class="n">${Number(d.slice(8))}</div>
            ${(porDia[d] || []).map(a => { const p = DB.get('propostas', a.propostaId); return html`<span key=${a.id} class=${'ev acomp-ev' + (a.concluida ? ' done' : '') + (atrasada(a) ? ' late' : '')} title=${(p ? p.codigo + ' — ' + R.nomeCliente(p.clienteId) + '\n' : '') + a.descricao + '\n' + R.nomeUsuario(a.responsavelId)} onClick=${() => CRM.abrir('acompanhamento', { id: a.id })}><b>${p ? p.codigo : ''}</b> ${a.descricao}</span>`; })}
          </div>`)}</div>
        <div class="small muted mt">Clique em um dia vazio para criar uma atividade com essa data limite.</div>
      </${Card}>
      <${Card} title="Sem data limite" sub=${semData.length + ' pendente(s)'}>
        ${semData.length ? semData.map(a => { const p = DB.get('propostas', a.propostaId); return html`<div key=${a.id} class="list-item small" style=${{ cursor: 'pointer' }} onClick=${() => CRM.abrir('acompanhamento', { id: a.id })}><b class="num">${p ? p.codigo : ''}</b><span class="ellipsis" style=${{ flex: 1 }}>${a.descricao}</span><span class="muted">${R.curtoUsuario(a.responsavelId)}</span></div>`; }) : html`<div class="small muted">Todas as atividades pendentes têm data.</div>`}
        <div class="section-title">Legenda</div>
        <div class="small"><span class="ev acomp-ev">pendente</span><span class="ev acomp-ev late">atrasada</span><span class="ev acomp-ev done">concluída</span></div>
      </${Card}>
    </div>`;
  }

  /* ---------- Página ---------- */
  function Acompanhamento() {
    DB.useDB();
    const { f, set, limpar, ativos } = UI.useFiltros({ q: '', prop: '', resp: '', sit: 'pend' }, 'acomp');
    const [visao, setVisao] = useState(() => { try { return localStorage.getItem('acomp:visao') || 'tabela'; } catch (e) { return 'tabela'; } });
    const trocar = v => { setVisao(v); try { localStorage.setItem('acomp:visao', v); } catch (e) { } };
    const todas = DB.all('acompanhamentos');
    const t = U.normTxt(f.q);
    const rows = useMemo(() => todas.filter(a => {
      const p = DB.get('propostas', a.propostaId);
      if (f.prop && a.propostaId !== f.prop) return false;
      if (f.resp && a.responsavelId !== f.resp) return false;
      if (f.sit === 'pend' && a.concluida) return false; if (f.sit === 'feitas' && !a.concluida) return false; if (f.sit === 'atrasadas' && !atrasada(a)) return false;
      if (!R.doUsuario(a, 'responsavelId')) return false;
      if (t && !U.normTxt([a.descricao, p && p.codigo, p && p.descricao, p && R.nomeCliente(p.clienteId), R.nomeUsuario(a.responsavelId)].join(' ')).includes(t)) return false;
      return true;
    }), [DB.version, f]);
    const reais = todas.filter(a => !a.exemplo && R.doUsuario(a, 'responsavelId'));
    const pend = reais.filter(a => !a.concluida);
    const exportar = () => U.exportarExcel('Acompanhamento_propostas_' + U.hoje() + '.xlsx', [{ nome: 'Acompanhamento', linhas: rows, colunas: [
      { t: 'Cód. da proposta', v: a => (DB.get('propostas', a.propostaId) || {}).codigo }, { t: 'Cliente', v: a => R.nomeCliente((DB.get('propostas', a.propostaId) || {}).clienteId) }, { t: 'Proposta', v: a => (DB.get('propostas', a.propostaId) || {}).descricao },
      { t: 'Descrição da atividade', v: a => a.descricao }, { t: 'Usuário', v: a => R.nomeUsuario(a.responsavelId) }, { t: 'Data limite', v: a => a.dataLimite }, { t: 'Concluída', v: a => a.concluida ? 'Sim' : 'Não' }, { t: 'Data de conclusão', v: a => a.dataConclusao }] }]);
    return html`<div>
      <div class="row mb acomp-top">
        <div><div class="strong" style=${{ color: 'var(--navy)' }}>Micro gerenciamento das atividades de cada proposta</div><div class="small muted">Quem faz o quê, até quando — separado da Agenda comercial.</div></div>
        <div class="spacer"></div>
        <${Seg} value=${visao} onChange=${trocar} options=${[{ v: 'tabela', l: 'Tabela' }, { v: 'calendario', l: 'Calendário' }]}/>
        <${Btn} icon="download" onClick=${exportar}>Excel</${Btn}>
      </div>
      <div class="grid g4 mb">
        <${Kpi} icon="list" label="Pendentes" value=${U.int(pend.length)} foot=${U.int(U.uniq(pend.map(a => a.propostaId)).length) + ' proposta(s)'}/>
        <${Kpi} icon="alert" label="Atrasadas" value=${U.int(pend.filter(atrasada).length)} foot="data limite já passou" accent/>
        <${Kpi} icon="clock" label="Vencem em 7 dias" value=${U.int(pend.filter(a => a.dataLimite && a.dataLimite >= U.hoje() && a.dataLimite <= U.addDias(U.hoje(), 7)).length)}/>
        <${Kpi} icon="check" label="Concluídas" value=${U.int(reais.filter(a => a.concluida).length)}/>
      </div>
      <${NovaLinha}/>
      <${Filtros} ativos=${ativos} limpar=${limpar}>
        <${FBusca} value=${f.q} onChange=${v => set('q', v)} placeholder="Código, cliente, atividade ou usuário"/>
        <${Field} label="Proposta" className="wide"><${UI.Combo} value=${f.prop} onChange=${v => set('prop', v)} options=${optsPropostas(f.prop)} placeholder="Todas"/></${Field}>
        <${FSel} label="Usuário" value=${f.resp} onChange=${v => set('resp', v)} options=${R.optsUsuarios()}/>
        <${Field} label="Situação"><${Seg} value=${f.sit} onChange=${v => set('sit', v)} options=${[{ v: 'pend', l: 'Pendentes' }, { v: 'atrasadas', l: 'Atrasadas' }, { v: 'feitas', l: 'Concluídas' }, { v: 'todas', l: 'Todas' }]}/></${Field}>
      </${Filtros}>
      ${visao === 'tabela' ? html`<${Tabela} rows=${rows}/>` : html`<${Calendario} rows=${rows}/>`}
    </div>`;
  }
  CRM.ROTAS['propostas/acompanhamento'] = Acompanhamento;
})();
