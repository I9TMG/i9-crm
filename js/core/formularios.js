/* =========================================================
   Formulários compartilhados entre módulos
   - Cadastro mestre de clientes (com sedes e contatos)
   - Atividade da agenda (follow-up, visita, pós-venda, tarefa)
   - Seletor de cliente com "Novo cliente"
   - Abertura de janelas entre módulos (CRM.abrir)
   ========================================================= */
(function () {
  const { html } = CRM.U; const U = CRM.U, DB = CRM.DB, R = CRM.R, UI = CRM.UI;
  const { useState, useMemo } = React;
  const { Field, Inp, Sel, Txt, Btn, Modal, Check, Chips, Money, Combo, Badge, Icon } = UI;

  /* ---------- Abertura de janelas entre módulos ---------- */
  CRM.MODAIS = CRM.MODAIS || {};
  /** CRM.abrir('cliente', {id}) — abre a janela registrada por qualquer módulo. */
  CRM.abrir = (tipo, props = {}) => window.dispatchEvent(new CustomEvent('crm-abrir', { detail: { tipo, props } }));
  CRM.irPara = (rota) => { window.location.hash = '#/' + rota; };

  /* ---------- Seletor de cliente (cadastro mestre) ---------- */
  UI.ClienteSelect = ({ value, onChange, err, disabled, inativos }) => {
    DB.useDB();
    const opts = useMemo(() => R.optsClientes(inativos), [DB.version]);
    return html`<${Combo} value=${value} onChange=${onChange} options=${opts} err=${err} disabled=${disabled} placeholder="Pesquisar cliente por nome, código ou CNPJ…"
      acao=${{ l: 'Novo cliente (cadastro mestre)', onClick: (q) => CRM.abrir('clienteForm', { inicial: { nomeFantasia: q, razaoSocial: q }, onSalvo: c => onChange(c.id) }) }}/>`;
  };

  /* ---------- Cadastro mestre de clientes ---------- */
  const UFS = U.UFS.concat(['EX']);
  const ANALISES_CREDITO = ['Não avaliado', 'Aprovado', 'Aprovado com ressalva', 'Reprovado'];
  /** CNPJ aceito: completo e válido (14 dígitos) ou raiz (8 dígitos), como no cadastro do R17. */
  const cnpjOk = c => { const d = U.soDigitos(c); return !d || d.length === 8 || U.cnpjValido(c); };
  const fmtCnpj = c => { const d = U.soDigitos(c); return d.length === 8 ? d.replace(/(\d{2})(\d{3})(\d{3})/, '$1.$2.$3') : c ? U.fmtCNPJ(c) : ''; };
  let tmpSeq = 0; const tmpId = () => '__tmp' + (++tmpSeq);
  /** Uso de sedes e contatos em registros comerciais (impede excluir o que já está vinculado). */
  const usoSedesContatos = () => {
    const sede = {}, contato = {};
    ['oportunidades', 'propostas', 'stos', 'prospeccoes', 'contratos', 'atividades'].forEach(s => DB.all(s).forEach(r => {
      if (r.sedeId) sede[r.sedeId] = (sede[r.sedeId] || 0) + 1; if (r.contatoId) contato[r.contatoId] = (contato[r.contatoId] || 0) + 1;
    }));
    return { sede, contato };
  };

  function ClienteForm({ id, inicial, onClose, onSalvo }) {
    DB.useDB();
    const orig = id ? DB.get('clientes', id) : null;
    const [f, setF] = useState(() => orig ? { ...orig } : { codigo: '', nomeFantasia: '', razaoSocial: '', cnpj: '', segmentoId: '', segmentosSecundarios: [], vendedorId: R.vendoComo() || '', origemId: '', status: 'Prospect', site: '', pastaNuvem: '', endereco: '', cidade: '', uf: '', pais: 'Brasil', cep: '', telefone: '', email: '', analiseCredito: '', limiteCredito: null, validadeCredito: '', observacoes: '', dataCadastro: U.hoje(), ...(inicial || {}) });
    const [sedes, setSedes] = useState(() => id ? (R.idx().sedesPorCliente[id] || []).map(s => ({ ...s, _k: s.id })) : []);
    const [contatos, setContatos] = useState(() => id ? (R.idx().contatosPorCliente[id] || []).map(c => ({ ...c, _k: c.id })).sort((a, b) => (b.principal ? 1 : 0) - (a.principal ? 1 : 0)) : []);
    const [removidos, setRemovidos] = useState({ sedes: [], contatos: [] });
    const [err, setErr] = useState({}); const [aba, setAba] = useState('dados'); const [forcar, setForcar] = useState(false);
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const upS = (i, k, v) => setSedes(a => a.map((x, j) => j === i ? { ...x, [k]: v } : x));
    /* Contato principal: um por sede (no R17 cada sede tem seu contato principal). */
    const upC = (i, k, v) => setContatos(a => a.map((x, j) => j === i ? { ...x, [k]: v } : k === 'principal' && v && (x.sedeId || '') === (a[i].sedeId || '') ? { ...x, principal: false } : x));
    const uso = useMemo(usoSedesContatos, [DB.version]);
    const dups = useMemo(() => (f.nomeFantasia || f.cnpj || f.razaoSocial) ? R.duplicidadesCliente({ ...f, id: id || '__novo' }) : [], [f.nomeFantasia, f.razaoSocial, f.cnpj, f.codigo]);

    const salvar = () => {
      const e = {};
      if (!(f.razaoSocial || '').trim()) e.razaoSocial = 'Obrigatório';
      if (!(f.nomeFantasia || '').trim()) e.nomeFantasia = 'Obrigatório';
      if (!f.segmentoId) e.segmentoId = 'Obrigatório';
      if (!f.origemId) e.origemId = 'Obrigatório';
      if (!cnpjOk(f.cnpj)) e.cnpj = 'CNPJ inválido';
      if (f.validadeCredito && !U.dataValida(f.validadeCredito)) e.validadeCredito = 'Data inválida';
      sedes.forEach((s, i) => { if (!(s.nome || '').trim()) e['sede' + i] = 'Obrigatório'; if (!cnpjOk(s.cnpj)) e['sedeCnpj' + i] = 'CNPJ inválido'; });
      contatos.forEach((c, i) => { if (!(c.nome || '').trim()) e['ct' + i] = 'Obrigatório'; if (c.aniversario && !/^\d{4}-\d{2}-\d{2}$/.test(c.aniversario)) e['ctAniv' + i] = 'Data inválida'; });
      setErr(e);
      if (Object.keys(e).length) { UI.toast('Verifique os campos destacados.', 'err'); const ks = Object.keys(e); setAba(ks.some(k => !k.startsWith('sede') && !k.startsWith('ct')) ? 'dados' : ks.some(k => k.startsWith('sede')) ? 'sedes' : 'contatos'); return; }
      const bloqueio = dups.find(d => d.motivo === 'mesmo CNPJ' || d.motivo === 'mesmo código');
      if (bloqueio) { UI.toast(`Já existe o cliente "${bloqueio.c.nomeFantasia}" com ${bloqueio.motivo}. Cadastro duplicado não permitido.`, 'err'); return; }
      if (dups.length && !forcar) { setForcar(true); UI.toast('Possível duplicidade encontrada. Revise o aviso e clique em Salvar novamente para confirmar.', 'err'); return; }
      const rec = { ...f, codigo: (f.codigo || R.novoCodigoCliente(f.nomeFantasia || f.razaoSocial)).toUpperCase(), cnpj: fmtCnpj(f.cnpj) };
      const c = DB.save('clientes', rec, { resumo: (id ? 'Cliente alterado: ' : 'Cliente incluído: ') + rec.nomeFantasia });
      let ss = sedes;
      if (!ss.filter(s => s.ativo !== false).length) ss = ss.concat({ _k: tmpId(), nome: c.nomeFantasia + (c.cidade ? ' — ' + c.cidade : ''), tipo: R.idLista('tipoSede', 'Matriz') ? 'Matriz' : '', cidade: c.cidade, uf: c.uf, pais: c.pais, cnpj: c.cnpj, logradouro: c.endereco, cep: c.cep, segmentoId: c.segmentoId, vendedorId: c.vendedorId, ativo: true });
      const mapa = {};
      ss.forEach(s => { const { _k, ...dado } = s; const salvo = DB.save('sedes', { ...dado, cnpj: fmtCnpj(dado.cnpj), clienteId: c.id }, { silencioso: true, semAuditoria: !!s.id }); mapa[_k] = salvo.id; });
      contatos.forEach(ct => { const { _k, ...dado } = ct; DB.save('contatos', { ...dado, clienteId: c.id, sedeId: mapa[dado.sedeId] || dado.sedeId || '' }, { silencioso: true, semAuditoria: !!ct.id }); });
      removidos.sedes.forEach(sid => DB.remove('sedes', sid, { silencioso: true, resumo: 'Sede excluída do cliente ' + c.nomeFantasia }));
      removidos.contatos.forEach(cid => DB.remove('contatos', cid, { silencioso: true, resumo: 'Contato excluído do cliente ' + c.nomeFantasia }));
      DB.setCfg('_ultimaAlteracao', U.agora());
      UI.toast(id ? 'Cliente atualizado.' : 'Cliente cadastrado: ' + c.nomeFantasia + ' (' + c.codigo + ')', 'ok');
      onSalvo && onSalvo(c); onClose();
    };
    const vinculos = id ? ['propostasPorCliente', 'oppsPorCliente', 'stosPorCliente', 'prospPorCliente', 'contratosPorCliente', 'atividadesPorCliente'].reduce((a, k) => a + (R.idx()[k][id] || []).length, 0) : 0;
    const inativar = async () => {
      if (!await UI.confirmar(`Inativar o cliente "${f.nomeFantasia}"?\nO histórico é preservado e ele deixa de aparecer nas listas de seleção.`, { ok: 'Inativar' })) return;
      DB.save('clientes', { ...orig, status: 'Inativo' }, { resumo: 'Cliente inativado' }); UI.toast('Cliente inativado.', 'ok'); onClose();
    };
    const excluir = async () => {
      if (vinculos) { UI.toast(`Não é possível excluir: o cliente tem ${vinculos} registro(s) vinculado(s). Use "Inativar" ou "Mesclar".`, 'err'); return; }
      if (!await UI.confirmar(`Excluir definitivamente o cliente "${f.nomeFantasia}"?`, { perigo: true, ok: 'Excluir' })) return;
      (R.idx().sedesPorCliente[id] || []).forEach(s => DB.remove('sedes', s.id, { silencioso: true }));
      (R.idx().contatosPorCliente[id] || []).forEach(s => DB.remove('contatos', s.id, { silencioso: true }));
      DB.remove('clientes', id, { resumo: 'Cliente excluído: ' + f.nomeFantasia }); UI.toast('Cliente excluído.', 'ok'); onClose();
    };
    /* Sedes: excluir só se não houver vínculo; com vínculo, apenas inativar (como no R17: "sede em uso não pode ser excluída"). */
    const removerSede = async (s, i) => {
      if (!s.id) { setSedes(a => a.filter((x, j) => j !== i)); setContatos(a => a.map(c => c.sedeId === s._k ? { ...c, sedeId: '' } : c)); return; }
      const n = uso.sede[s.id] || 0;
      if (n) { UI.toast(`Sede em uso por ${n} registro(s) (propostas, oportunidades, STO, visitas…). Ela foi marcada como inativa.`, 'err'); upS(i, 'ativo', false); return; }
      if (!await UI.confirmar(`Excluir a sede "${s.nome}"?\nOs contatos dessa sede ficam sem sede. A exclusão é gravada ao salvar o cliente.`, { perigo: true, ok: 'Excluir' })) return;
      setSedes(a => a.filter((x, j) => j !== i)); setContatos(a => a.map(c => c.sedeId === s.id ? { ...c, sedeId: '' } : c));
      setRemovidos(r => ({ ...r, sedes: r.sedes.concat(s.id) }));
    };
    const removerContato = async (c, i) => {
      if (!c.id) { setContatos(a => a.filter((x, j) => j !== i)); return; }
      const n = uso.contato[c.id] || 0;
      if (n) { UI.toast(`Contato vinculado a ${n} registro(s). Ele foi marcado como inativo.`, 'err'); upC(i, 'ativo', false); return; }
      if (!await UI.confirmar(`Excluir o contato "${c.nome}"? A exclusão é gravada ao salvar o cliente.`, { perigo: true, ok: 'Excluir' })) return;
      setContatos(a => a.filter((x, j) => j !== i)); setRemovidos(r => ({ ...r, contatos: r.contatos.concat(c.id) }));
    };
    const optsSede = sedes.map(s => ({ v: s.id || s._k, l: (s.nome || '(sem nome)') + (s.ativo === false ? ' (inativa)' : '') }));
    const segOpts = R.opts('segmento', f.segmentoId);
    const nomeSeg = id => (segOpts.find(o => o.v === id) || {}).l || '';
    const credVencida = f.validadeCredito && f.validadeCredito < U.hoje();
    const novaSede = () => { setSedes(a => a.concat({ _k: tmpId(), nome: f.nomeFantasia ? f.nomeFantasia + (a.length ? ' — ' : '') : '', tipo: a.length ? 'Planta' : (R.idLista('tipoSede', 'Matriz') ? 'Matriz' : 'Planta'), cidade: '', uf: '', pais: 'Brasil', cep: '', cnpj: '', logradouro: '', segmentoId: '', vendedorId: f.vendedorId, observacoes: '', ativo: true })); setAba('sedes'); };
    const novoContato = () => { setContatos(a => a.concat({ _k: tmpId(), nome: '', cargo: '', area: '', papel: '', sedeId: optsSede[0] ? optsSede[0].v : '', telefone: '', celular: '', email: '', linkedin: '', aniversario: '', notas: '', observacoes: '', principal: !a.some(x => x.principal && x.ativo !== false && x.sedeId === (optsSede[0] ? optsSede[0].v : '')), ativo: true })); setAba('contatos'); };

    const AcaoItem = ({ item, onRemover, onReativar, rotulo }) => item.ativo === false
      ? html`<${Btn} sm icon="restore" onClick=${onReativar}>Reativar</${Btn}>`
      : html`<${Btn} sm v="ghost" icon=${item.id ? 'trash' : 'x'} title=${item.id ? 'Excluir (ou inativar, se estiver em uso)' : 'Remover'} onClick=${onRemover}>${item.id ? 'Excluir' : 'Remover'}</${Btn}>`;

    return html`<${Modal} size="lg" icon="building" title=${id ? 'Editar cliente — ' + (orig.nomeFantasia || '') : 'Novo cliente'} sub=${id ? [f.codigo, 'Cadastro mestre: usado em todos os módulos do CRM'].filter(Boolean).join(' · ') : 'Cadastro mestre: usado em todos os módulos do CRM'} onClose=${onClose}
      footer=${html`${id && orig.status !== 'Inativo' && html`<${Btn} icon="ban" onClick=${inativar}>Inativar</${Btn}>`}
        ${id && DB.cfg('admin', false) && html`<${Btn} v="danger" icon="trash" onClick=${excluir}>Excluir</${Btn}>`}
        <div class="spacer"></div><span class="small muted"><span class="req" style=${{ color: 'var(--orange)' }}>*</span> obrigatório</span>
        <${Btn} onClick=${onClose}>Cancelar</${Btn}><${Btn} v="primary" icon="check" onClick=${salvar}>Salvar</${Btn}>`}>
      ${dups.length > 0 && html`<div class="notice warn mb"><${Icon} n="alert" s=${16}/><div><b>Possível cadastro duplicado:</b> ${dups.slice(0, 4).map((d, i) => html`<span key=${i}>${i ? '; ' : ' '}<a href="#" onClick=${e => { e.preventDefault(); onClose(); CRM.abrir('clienteFicha', { id: d.c.id }); }}>${d.c.nomeFantasia}</a> (${d.motivo})</span>`)}
        ${id && html`<div class="small mt-xs">Se for o mesmo cliente, use <a href="#" onClick=${e => { e.preventDefault(); CRM.abrir('clienteMesclar', { destino: dups[0].c.id, origem: id }); }}>Mesclar clientes</a> para unir os cadastros.</div>`}</div></div>`}
      <${UI.Tabs} value=${aba} onChange=${setAba} options=${[{ v: 'dados', l: 'Dados cadastrais' }, { v: 'sedes', l: 'Sedes / unidades', n: sedes.filter(s => s.ativo !== false).length }, { v: 'contatos', l: 'Contatos', n: contatos.filter(c => c.ativo !== false).length }]}/>
      ${aba === 'dados' && html`<div>
        <div class="form-section"><h4><${Icon} n="building" s=${14}/>Identificação</h4><div class="form-grid">
          <${Field} c="7" label="Razão social" req err=${err.razaoSocial}><${Inp} value=${f.razaoSocial} onChange=${v => setF(x => ({ ...x, razaoSocial: v, nomeFantasia: !id && (!x.nomeFantasia || x.nomeFantasia === x.razaoSocial) ? v : x.nomeFantasia }))} err=${err.razaoSocial} autoFocus=${!id}/></${Field}>
          <${Field} c="5" label="Nome fantasia" req err=${err.nomeFantasia}><${Inp} value=${f.nomeFantasia} onChange=${v => set('nomeFantasia', v)} err=${err.nomeFantasia}/></${Field}>
          <${Field} c="3" label="Código do cliente" hint=${f.codigo ? '' : 'Gerado ao salvar (ex.: AM_34)'}><div class="row" style=${{ flexWrap: 'nowrap', gap: 6 }}><${Inp} value=${f.codigo} onChange=${v => set('codigo', v.toUpperCase())} placeholder="automático"/><${Btn} sm onClick=${() => { const n = f.nomeFantasia || f.razaoSocial; if (!n) return UI.toast('Informe o nome antes de gerar o código.', 'err'); const cod = R.novoCodigoCliente(n); set('codigo', cod); UI.toast('Código gerado: ' + cod); }}>Gerar</${Btn}></div></${Field}>
          <${Field} c="4" label="CNPJ" err=${err.cnpj} hint=${f.cnpj && U.cnpjValido(f.cnpj) ? '✓ CNPJ válido' : U.soDigitos(f.cnpj).length === 8 ? 'CNPJ raiz (8 dígitos)' : 'Completo ou raiz (8 dígitos)'}><${Inp} value=${f.cnpj} onChange=${v => set('cnpj', v)} placeholder="00.000.000/0000-00" err=${err.cnpj}/></${Field}>
          <${Field} c="2" label="Status"><${Sel} value=${f.status} onChange=${v => set('status', v)} options=${R.STATUS_CLIENTE} vazio=${false}/></${Field}>
          <${Field} c="3" label="Cadastrado em"><${Inp} type="date" value=${f.dataCadastro} onChange=${v => set('dataCadastro', v)}/></${Field}>
        </div></div>
        <div class="form-section"><h4><${Icon} n="target" s=${14}/>Classificação comercial</h4><div class="form-grid">
          <${Field} c="4" label="Segmento principal" req err=${err.segmentoId}><${Sel} value=${f.segmentoId} onChange=${v => setF(x => ({ ...x, segmentoId: v, segmentosSecundarios: (x.segmentosSecundarios || []).filter(s => s !== v) }))} options=${segOpts} err=${err.segmentoId}/></${Field}>
          <${Field} c="4" label="Responsável comercial"><${Sel} value=${f.vendedorId} onChange=${v => set('vendedorId', v)} options=${R.optsUsuarios(f.vendedorId)}/></${Field}>
          <${Field} c="4" label="Origem do lead" req err=${err.origemId}><${Sel} value=${f.origemId} onChange=${v => set('origemId', v)} options=${R.opts('origem', f.origemId)} err=${err.origemId}/></${Field}>
          <${Field} c="12" label="Segmentos adicionais" hint="O cliente pode atuar em mais de um segmento"><${Chips} value=${f.segmentosSecundarios || []} onChange=${v => set('segmentosSecundarios', v)} options=${segOpts.filter(o => o.v !== f.segmentoId)}/></${Field}>
        </div></div>
        <div class="form-section"><h4><${Icon} n="shield" s=${14}/>Crédito</h4><div class="form-grid">
          <${Field} c="4" label="Análise de crédito"><${Sel} value=${f.analiseCredito} onChange=${v => set('analiseCredito', v)} options=${ANALISES_CREDITO}/></${Field}>
          <${Field} c="4" label="Limite de crédito (R$)"><${Money} value=${f.limiteCredito} onChange=${v => set('limiteCredito', v)}/></${Field}>
          <${Field} c="4" label="Validade da análise" err=${err.validadeCredito} hint=${credVencida ? '⚠ Análise vencida' : ''}><${Inp} type="date" value=${f.validadeCredito} onChange=${v => set('validadeCredito', v)} err=${err.validadeCredito}/></${Field}>
        </div></div>
        <div class="form-section"><h4><${Icon} n="pin" s=${14}/>Endereço principal e contato geral</h4><div class="form-grid">
          <${Field} c="6" label="Endereço"><${Inp} value=${f.endereco} onChange=${v => set('endereco', v)}/></${Field}>
          <${Field} c="3" label="Cidade"><${Inp} value=${f.cidade} onChange=${v => set('cidade', v)}/></${Field}>
          <${Field} c="1" label="UF"><${Sel} value=${f.uf} onChange=${v => set('uf', v)} options=${UFS} placeholder="—"/></${Field}>
          <${Field} c="2" label="País"><${Inp} value=${f.pais} onChange=${v => set('pais', v)}/></${Field}>
          <${Field} c="3" label="CEP"><${Inp} value=${f.cep} onChange=${v => set('cep', v)}/></${Field}>
          <${Field} c="3" label="Telefone"><${Inp} value=${f.telefone} onChange=${v => set('telefone', v)}/></${Field}>
          <${Field} c="6" label="E-mail"><${Inp} type="email" value=${f.email} onChange=${v => set('email', v)}/></${Field}>
        </div></div>
        <div class="form-section"><h4><${Icon} n="link" s=${14}/>Links e observações</h4><div class="form-grid">
          <${Field} c="6" label="Pasta na nuvem (link)"><${Inp} value=${f.pastaNuvem} onChange=${v => set('pastaNuvem', v)} placeholder="URL da pasta (Drive/SharePoint/OneDrive)"/></${Field}>
          <${Field} c="6" label="Site"><${Inp} value=${f.site} onChange=${v => set('site', v)} placeholder="www.empresa.com.br"/></${Field}>
          <${Field} c="12" label="Observações"><${Txt} value=${f.observacoes} onChange=${v => set('observacoes', v)}/></${Field}>
        </div></div></div>`}
      ${aba === 'sedes' && html`<div>
        <div class="notice mb small"><${Icon} n="pin" s=${15}/><div>Sedes são as plantas, terminais ou escritórios do cliente. Propostas, STO e visitas são vinculadas a uma sede (cidade, UF e região). Sede em uso não pode ser excluída, apenas inativada.</div></div>
        ${sedes.map((s, i) => html`<div key=${s._k || i} class=${'cf-item' + (s.ativo === false ? ' off' : '')}>
          <div class="cf-item-h"><span class="cf-ic"><${Icon} n="pin" s=${14}/></span><b>${s.nome || 'Nova sede'}</b>${s.tipo && html`<${Badge}>${s.tipo}</${Badge}>`}${s.uf && html`<span class="small muted">${U.regiao(s.uf)}</span>`}
            ${s.id && uso.sede[s.id] ? html`<span class="small muted">· ${uso.sede[s.id]} vínculo(s)</span>` : null}${s.ativo === false && html`<${Badge} c="red">Inativa</${Badge}>`}
            <div class="spacer"></div><${AcaoItem} item=${s} onRemover=${() => removerSede(s, i)} onReativar=${() => upS(i, 'ativo', true)}/></div>
          <div class="form-grid">
            <${Field} c="5" label="Nome da sede" req err=${err['sede' + i]}><${Inp} value=${s.nome} onChange=${v => upS(i, 'nome', v)} err=${err['sede' + i]}/></${Field}>
            <${Field} c="3" label="Tipo"><${Sel} value=${s.tipo} onChange=${v => upS(i, 'tipo', v)} options=${R.lista('tipoSede').map(x => x.nome).concat(s.tipo && !R.lista('tipoSede').some(x => x.nome === s.tipo) ? [s.tipo] : [])}/></${Field}>
            <${Field} c="4" label="CNPJ da sede" err=${err['sedeCnpj' + i]}><${Inp} value=${s.cnpj} onChange=${v => upS(i, 'cnpj', v)} placeholder="00.000.000/0000-00" err=${err['sedeCnpj' + i]}/></${Field}>
            <${Field} c="6" label="Logradouro"><${Inp} value=${s.logradouro} onChange=${v => upS(i, 'logradouro', v)}/></${Field}>
            <${Field} c="3" label="Cidade"><${Inp} value=${s.cidade} onChange=${v => upS(i, 'cidade', v)}/></${Field}>
            <${Field} c="1" label="UF"><${Sel} value=${s.uf} onChange=${v => upS(i, 'uf', v)} options=${UFS} placeholder="—"/></${Field}>
            <${Field} c="2" label="CEP"><${Inp} value=${s.cep} onChange=${v => upS(i, 'cep', v)}/></${Field}>
            <${Field} c="4" label="Segmento da sede" hint=${s.segmentoId && s.segmentoId !== f.segmentoId ? 'Diferente do cliente (' + (nomeSeg(f.segmentoId) || '—') + '): as oportunidades desta sede usam "' + nomeSeg(s.segmentoId) + '".' : ''}><${Sel} value=${s.segmentoId} onChange=${v => upS(i, 'segmentoId', v)} options=${segOpts} placeholder="(usa o do cliente)"/></${Field}>
            <${Field} c="4" label="Responsável pela sede"><${Sel} value=${s.vendedorId} onChange=${v => upS(i, 'vendedorId', v)} options=${R.optsUsuarios(s.vendedorId)} placeholder="(usa o do cliente)"/></${Field}>
            <${Field} c="4" label="Região"><${Inp} value=${U.regiao(s.uf) || '—'} disabled=${true}/></${Field}>
            <${Field} c="12" label="Observações da sede"><${Inp} value=${s.observacoes} onChange=${v => upS(i, 'observacoes', v)} placeholder="Acesso, portaria, particularidades da planta…"/></${Field}>
          </div></div>`)}
        <${Btn} icon="plus" onClick=${novaSede}>Adicionar sede</${Btn}>
        ${!sedes.length && html`<div class="small muted mt">Se nenhuma sede for informada, será criada automaticamente uma sede principal com a cidade/UF do cadastro.</div>`}</div>`}
      ${aba === 'contatos' && html`<div>
        ${!contatos.length && html`<div class="notice mb small"><${Icon} n="users" s=${15}/><div>Nenhum contato cadastrado. Inclua compradores, engenheiros e decisores, com a sede em que trabalham.</div></div>`}
        ${contatos.map((c, i) => html`<div key=${c._k || i} class=${'cf-item' + (c.ativo === false ? ' off' : '')}>
          <div class="cf-item-h"><span class="cf-ic av">${U.iniciais(c.nome || '?')}</span><b>${c.nome || 'Novo contato'}</b>${c.cargo && html`<span class="small muted">${c.cargo}</span>`}
            ${c.principal && html`<${Badge} c="orange">Principal</${Badge}>`}${c.ativo === false && html`<${Badge} c="red">Inativo</${Badge}>`}
            <div class="spacer"></div>${c.ativo !== false && html`<${Check} checked=${c.principal} label="Principal da sede" onChange=${v => upC(i, 'principal', v)}/>`}
            <${AcaoItem} item=${c} onRemover=${() => removerContato(c, i)} onReativar=${() => upC(i, 'ativo', true)}/></div>
          <div class="form-grid">
            <${Field} c="4" label="Nome" req err=${err['ct' + i]}><${Inp} value=${c.nome} onChange=${v => upC(i, 'nome', v)} err=${err['ct' + i]}/></${Field}>
            <${Field} c="3" label="Cargo"><${Inp} value=${c.cargo} onChange=${v => upC(i, 'cargo', v)}/></${Field}>
            <${Field} c="2" label="Área"><${Sel} value=${c.area} onChange=${v => upC(i, 'area', v)} options=${R.lista('areaContato').map(x => x.nome)}/></${Field}>
            <${Field} c="3" label="Papel na decisão"><${Sel} value=${c.papel} onChange=${v => upC(i, 'papel', v)} options=${R.lista('papelContato').map(x => x.nome)}/></${Field}>
            <${Field} c="4" label="Sede"><${Sel} value=${c.sedeId} onChange=${v => upC(i, 'sedeId', v)} options=${optsSede} placeholder=${optsSede.length ? 'Selecione…' : 'Cadastre uma sede'}/></${Field}>
            <${Field} c="4" label="E-mail"><${Inp} type="email" value=${c.email} onChange=${v => upC(i, 'email', v)}/></${Field}>
            <${Field} c="2" label="Celular"><${Inp} value=${c.celular} onChange=${v => upC(i, 'celular', v)}/></${Field}>
            <${Field} c="2" label="Telefone"><${Inp} value=${c.telefone} onChange=${v => upC(i, 'telefone', v)}/></${Field}>
            <${Field} c="3" label="Aniversário" err=${err['ctAniv' + i]}><${Inp} type="date" value=${c.aniversario} onChange=${v => upC(i, 'aniversario', v)}/></${Field}>
            <${Field} c="4" label="LinkedIn"><${Inp} value=${c.linkedin} onChange=${v => upC(i, 'linkedin', v)} placeholder="perfil ou URL"/></${Field}>
            <${Field} c="5" label="Notas pessoais (rapport)"><${Inp} value=${c.notas} onChange=${v => upC(i, 'notas', v)} placeholder="ex.: engenheiro, 2 filhos, torce pelo Coritiba"/></${Field}>
            <${Field} c="12" label="Observações"><${Txt} rows=${2} value=${c.observacoes} onChange=${v => upC(i, 'observacoes', v)}/></${Field}>
          </div></div>`)}
        <${Btn} icon="plus" onClick=${novoContato}>Adicionar contato</${Btn}></div>`}
    </${Modal}>`;
  }
  CRM.MODAIS.clienteForm = ClienteForm;

  /* ---------- Mesclar clientes duplicados (cadastro único) ----------
     Une dois cadastros do mesmo cliente: sedes, contatos e todos os registros comerciais da origem passam
     para o destino; o segmento do destino é mantido e os demais viram segmentos adicionais (regra do R17). */
  function ClienteMesclar({ destino, origem, onClose }) {
    DB.useDB();
    const [dest, setDest] = useState(destino || ''); const [orig, setOrig] = useState(origem || '');
    const idx = R.idx();
    const STORES = ['propostas', 'oportunidades', 'stos', 'prospeccoes', 'atividades', 'contratos'];
    const conta = cid => ['propostasPorCliente', 'oppsPorCliente', 'stosPorCliente', 'prospPorCliente', 'atividadesPorCliente', 'contratosPorCliente'].reduce((a, k) => a + (idx[k][cid] || []).length, 0);
    const sugest = useMemo(() => {
      const vistos = new Set(), out = [];
      DB.all('clientes').forEach(c => { if (vistos.has(c.id)) return; const ds = R.duplicidadesCliente(c); if (ds.length) { ds.forEach(d => vistos.add(d.c.id)); vistos.add(c.id); out.push({ grupo: [c].concat(ds.map(d => d.c)), motivo: ds[0].motivo }); } });
      const porPrefixo = U.groupBy(DB.all('clientes').filter(c => !vistos.has(c.id) && U.norm(c.nomeFantasia).length >= 4), c => U.norm(c.nomeFantasia).slice(0, 8));
      Object.values(porPrefixo).filter(a => a.length > 1).forEach(a => out.push({ grupo: a, motivo: 'nomes semelhantes' }));
      return out.slice(0, 15);
    }, [DB.version]);
    const d = DB.get('clientes', dest), o = DB.get('clientes', orig);
    const nS = cid => (idx.sedesPorCliente[cid] || []).length, nC = cid => (idx.contatosPorCliente[cid] || []).length;
    const executar = async () => {
      if (!dest || !orig) return UI.toast('Escolha os dois clientes.', 'err'); if (dest === orig) return UI.toast('Escolha clientes diferentes.', 'err');
      if (!await UI.confirmar(`Mesclar "${o.nomeFantasia}" em "${d.nomeFantasia}"?\n\nSedes, contatos, propostas, oportunidades, STO, visitas, atividades e contratos serão transferidos. O cadastro "${o.nomeFantasia}" (${o.codigo || 'sem código'}) será removido.`, { perigo: true, ok: 'Mesclar' })) return;
      const temPrincipal = (idx.contatosPorCliente[dest] || []).some(c => c.principal);
      DB.saveMany('sedes', DB.all('sedes').filter(r => r.clienteId === orig).map(r => ({ ...r, clienteId: dest })), { semAuditoria: true });
      DB.saveMany('contatos', DB.all('contatos').filter(r => r.clienteId === orig).map(r => ({ ...r, clienteId: dest, principal: temPrincipal ? false : r.principal })), { semAuditoria: true });
      STORES.forEach(s => DB.saveMany(s, DB.all(s).filter(r => r.clienteId === orig).map(r => ({ ...r, clienteId: dest })), { semAuditoria: true }));
      const segs = [...new Set([...(d.segmentosSecundarios || []), ...(o.segmentosSecundarios || []), o.segmentoId].filter(s => s && s !== d.segmentoId))];
      const vazioEm = ['cnpj', 'site', 'pastaNuvem', 'endereco', 'cidade', 'uf', 'cep', 'telefone', 'email', 'origemId', 'vendedorId', 'analiseCredito', 'limiteCredito', 'validadeCredito'].reduce((a, k) => (d[k] === '' || d[k] === null || d[k] === undefined) && o[k] ? { ...a, [k]: o[k] } : a, {});
      DB.save('clientes', { ...d, ...vazioEm, codigo: d.codigo || o.codigo, segmentosSecundarios: segs, status: d.status === 'Ativo' || o.status === 'Ativo' ? 'Ativo' : d.status,
        dataCadastro: [d.dataCadastro, o.dataCadastro].filter(Boolean).sort()[0] || d.dataCadastro,
        observacoes: [d.observacoes, o.observacoes, `Mesclado com "${o.nomeFantasia}" (${o.codigo || 'sem código'}) em ${U.data(U.hoje())}.`].filter(Boolean).join('\n') }, { resumo: 'Mesclagem: recebeu ' + o.nomeFantasia });
      DB.remove('clientes', orig, { resumo: 'Mesclado em ' + d.nomeFantasia });
      UI.toast(`"${o.nomeFantasia}" mesclado em "${d.nomeFantasia}".`, 'ok'); onClose();
    };
    const Lado = ({ c, papel }) => c ? html`<div class="mg-card"><div class="small muted">${papel}</div><b>${c.nomeFantasia}</b><div class="small muted">${[c.codigo, c.razaoSocial !== c.nomeFantasia ? c.razaoSocial : '', c.cnpj].filter(Boolean).join(' · ')}</div>
      <div class="small mt-xs">${R.nomeLista(c.segmentoId) || 'sem segmento'} · ${R.nomeUsuario(c.vendedorId) || 'sem responsável'}</div>
      <div class="small mt-xs">${nS(c.id)} sede(s) · ${nC(c.id)} contato(s) · ${conta(c.id)} registro(s) comerciais</div></div>` : html`<div class="mg-card vazio small muted">Selecione o cliente ${papel.toLowerCase()}</div>`;
    return html`<${Modal} icon="merge" title="Mesclar clientes duplicados" sub="Une dois cadastros do mesmo cliente" onClose=${onClose}
      footer=${html`<div class="spacer"></div><${Btn} onClick=${onClose}>Cancelar</${Btn}><${Btn} v="danger" icon="merge" disabled=${!dest || !orig || dest === orig} onClick=${executar}>Confirmar mesclagem</${Btn}>`}>
      <div class="notice mb small"><${Icon} n="merge" s=${15}/><div>As sedes, os contatos e <b>todas as propostas, oportunidades, STO, visitas, atividades e contratos</b> do cliente de origem passam para o cliente destino. O segmento do destino é mantido e os demais viram segmentos adicionais; campos vazios do destino são completados com os dados da origem.</div></div>
      <div class="form-grid">
        <${Field} c="6" label="Cliente destino (o que permanece)" req><${UI.ClienteSelect} value=${dest} onChange=${setDest} inativos=${true}/></${Field}>
        <${Field} c="6" label="Cliente de origem (será absorvido e removido)" req><${UI.ClienteSelect} value=${orig} onChange=${setOrig} inativos=${true}/></${Field}>
      </div>
      <div class="mg-lados mt"><${Lado} c=${d} papel="Destino"/><span class="mg-seta"><${Icon} n="left" s=${18}/></span><${Lado} c=${o} papel="Origem"/></div>
      ${d && o && dest !== orig && html`<div class="notice mt"><${Icon} n="check" s=${15}/><div>Resultado: <b>${d.nomeFantasia}</b> ficará com ${nS(dest) + nS(orig)} sede(s), ${nC(dest) + nC(orig)} contato(s) e receberá ${conta(orig)} registro(s) comerciais de <b>${o.nomeFantasia}</b>.</div></div>`}
      ${dest && dest === orig && html`<div class="notice err mt small">Escolha clientes diferentes.</div>`}
      ${sugest.length > 0 && html`<div class="mt"><div class="section-title">Possíveis duplicidades</div>${sugest.map((g, i) => html`<div key=${i} class="mg-sug"><span class="small muted">${g.motivo}:</span> ${g.grupo.map((c, j) => html`<span key=${c.id}>${j ? ' · ' : ''}<a href="#" title="Clique: destino · Shift+clique: origem" onClick=${e => { e.preventDefault(); if (e.shiftKey || (dest && dest !== c.id && !orig)) setOrig(c.id); else setDest(c.id); }}>${c.nomeFantasia} (${c.codigo || 's/ código'})</a></span>`)}</div>`)}
        <div class="small muted mt-xs">Clique em um nome para defini-lo como destino; clique novamente em outro para a origem (ou Shift+clique).</div></div>`}
    </${Modal}>`;
  }
  CRM.MODAIS.clienteMesclar = ClienteMesclar;

  /* ---------- Atividade (Agenda) ---------- */
  function AtividadeForm({ id, inicial, onClose, onSalvo }) {
    DB.useDB();
    const orig = id ? DB.get('atividades', id) : null;
    const [f, setF] = useState(() => orig ? { ...orig } : { categoria: 'Follow-up', tipoAtividadeId: '', titulo: '', descricao: '', clienteId: '', oportunidadeId: '', propostaId: '', prospeccaoId: '', contratoId: '', responsavelId: R.vendoComo() || '', data: U.hoje(), hora: '', prioridade: 'Média', status: 'A fazer', dataConclusao: '', resultado: '', observacoes: '', recorrencia: 'Nenhuma', lembrete: false, proximoContato: '', ...(inicial || {}) });
    const [err, setErr] = useState({});
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const propostasCli = f.clienteId ? (R.idx().propostasPorCliente[f.clienteId] || []).filter(p => !p.arquivada).sort((a, b) => U.cmp(b.dataEntrada, a.dataEntrada)).map(p => ({ v: p.id, l: p.codigo + ' — ' + p.descricao })) : [];
    const salvar = (concluir) => {
      const e = {};
      if (!f.titulo.trim()) e.titulo = 'Obrigatório';
      if (!f.data) e.data = 'Obrigatório'; else if (!U.dataValida(f.data)) e.data = 'Data inválida';
      if (!U.dataValida(f.dataConclusao)) e.dataConclusao = 'Data inválida';
      if (!U.dataValida(f.proximoContato)) e.proximoContato = 'Data inválida';
      if (!f.responsavelId) e.responsavelId = 'Obrigatório';
      if (['Follow-up', 'Visita', 'Pós-venda'].includes(f.categoria) && !f.clienteId && !f.prospeccaoId) e.clienteId = 'Obrigatório para ' + f.categoria;
      setErr(e); if (Object.keys(e).length) { UI.toast('Preencha os campos obrigatórios.', 'err'); return; }
      let rec = { ...f };
      if (concluir) { rec.status = 'Feito'; rec.dataConclusao = rec.dataConclusao || U.hoje(); }
      if (rec.status === 'Feito' && !rec.dataConclusao) rec.dataConclusao = U.hoje();
      const salvo = DB.save('atividades', rec, { resumo: f.categoria + ': ' + f.titulo });
      // recorrência: ao concluir, gera a próxima ocorrência
      const virouFeito = rec.status === 'Feito' && (!orig || orig.status !== 'Feito');
      if (virouFeito && rec.recorrencia && rec.recorrencia !== 'Nenhuma') {
        const passo = { 'Diária': [1, 0], 'Semanal': [7, 0], 'Quinzenal': [14, 0], 'Mensal': [0, 1], 'Trimestral': [0, 3] }[rec.recorrencia];
        const prox = passo[1] ? U.addMeses(rec.data, passo[1]) : U.addDias(rec.data, passo[0]);
        DB.save('atividades', { ...rec, id: undefined, criadoEm: undefined, data: prox, status: 'A fazer', dataConclusao: '', resultado: '' }, { resumo: 'Recorrência gerada' });
        UI.toast('Próxima ocorrência agendada para ' + U.data(prox) + '.');
      }
      // próximo contato: gera novo follow-up
      if (virouFeito && rec.proximoContato) {
        DB.save('atividades', { categoria: rec.categoria === 'Pós-venda' ? 'Follow-up' : rec.categoria === 'Visita' ? 'Follow-up' : rec.categoria, titulo: 'Próximo contato — ' + (R.nomeCliente(rec.clienteId) || rec.titulo), clienteId: rec.clienteId, propostaId: rec.propostaId, oportunidadeId: rec.oportunidadeId, prospeccaoId: rec.prospeccaoId, responsavelId: rec.responsavelId, data: rec.proximoContato, prioridade: rec.prioridade, status: 'A fazer', recorrencia: 'Nenhuma', descricao: '', resultado: '', observacoes: '' });
      }
      // sincroniza visita ↔ prospecção
      if (rec.prospeccaoId && rec.categoria === 'Visita') {
        const pr = DB.get('prospeccoes', rec.prospeccaoId);
        if (pr) DB.save('prospeccoes', { ...pr, dataPrevista: rec.data, dataRealizada: rec.status === 'Feito' ? rec.dataConclusao : pr.dataRealizada, statusId: rec.status === 'Feito' ? (R.idLista('statusProspeccao', 'Visitado') || pr.statusId) : pr.statusId, resultado: rec.status === 'Feito' && rec.resultado ? rec.resultado : pr.resultado, atividadeId: salvo.id }, { resumo: 'Atualizada pela agenda' });
      }
      if (rec.propostaId) { const p = DB.get('propostas', rec.propostaId); if (p) DB.save('propostas', { ...p, historico: (p.historico || []).concat({ data: U.agora(), usuario: DB.usuarioAtual(), acao: rec.categoria + (rec.status === 'Feito' ? ' realizado' : ' agendado'), detalhe: rec.titulo + (rec.resultado ? ' — ' + rec.resultado : '') }) }, { semAuditoria: true }); }
      UI.toast(concluir ? 'Atividade concluída.' : 'Atividade salva.', 'ok'); onSalvo && onSalvo(salvo); onClose();
    };
    const excluir = async () => { if (!await UI.confirmar('Excluir esta atividade?', { perigo: true, ok: 'Excluir' })) return; DB.remove('atividades', id, { resumo: 'Atividade excluída: ' + f.titulo }); UI.toast('Atividade excluída.', 'ok'); onClose(); };
    return html`<${Modal} icon="calendar" title=${id ? 'Atividade' : 'Nova atividade'} sub=${f.categoria} onClose=${onClose}
      footer=${html`${id && html`<${Btn} v="danger" icon="trash" onClick=${excluir}>Excluir</${Btn}>`}<div class="spacer"></div>
        <${Btn} onClick=${onClose}>Cancelar</${Btn}>${f.status === 'A fazer' && html`<${Btn} icon="check" onClick=${() => salvar(true)}>Salvar e concluir</${Btn}>`}<${Btn} v="primary" onClick=${() => salvar(false)}>Salvar</${Btn}>`}>
      <div class="form-section"><h4>Atividade</h4><div class="form-grid">
        <${Field} c="4" label="Categoria" req><${Sel} value=${f.categoria} onChange=${v => set('categoria', v)} options=${R.CATEGORIAS_ATIVIDADE} vazio=${false}/></${Field}>
        <${Field} c="4" label="Tipo de atividade"><${Sel} value=${f.tipoAtividadeId} onChange=${v => set('tipoAtividadeId', v)} options=${R.opts('tipoAtividade', f.tipoAtividadeId)}/></${Field}>
        <${Field} c="4" label="Prioridade"><${Sel} value=${f.prioridade} onChange=${v => set('prioridade', v)} options=${R.PRIORIDADES} vazio=${false}/></${Field}>
        <${Field} c="12" label="Título / descrição curta" req err=${err.titulo}><${Inp} value=${f.titulo} onChange=${v => set('titulo', v)} err=${err.titulo} placeholder="ex.: Retornar sobre revisão da proposta"/></${Field}>
        <${Field} c="3" label="Data" req err=${err.data}><${Inp} type="date" value=${f.data} onChange=${v => set('data', v)} err=${err.data}/></${Field}>
        <${Field} c="2" label="Hora"><${Inp} type="time" value=${f.hora} onChange=${v => set('hora', v)}/></${Field}>
        <${Field} c="4" label="Responsável" req err=${err.responsavelId}><${Sel} value=${f.responsavelId} onChange=${v => set('responsavelId', v)} options=${R.optsUsuarios(f.responsavelId)} err=${err.responsavelId}/></${Field}>
        <${Field} c="3" label="Recorrência"><${Sel} value=${f.recorrencia} onChange=${v => set('recorrencia', v)} options=${R.RECORRENCIAS} vazio=${false}/></${Field}>
        <${Field} c="12" label="Detalhes"><${Txt} value=${f.descricao} onChange=${v => set('descricao', v)} rows=${2}/></${Field}>
        <div class="field c12"><${Check} checked=${f.lembrete} onChange=${v => set('lembrete', v)} label="Lembrete: destacar no painel de pendências até a data"/></div>
      </div></div>
      <div class="form-section"><h4>Vínculos</h4><div class="form-grid">
        <${Field} c="6" label="Cliente" req=${['Follow-up', 'Visita', 'Pós-venda'].includes(f.categoria) && !f.prospeccaoId} err=${err.clienteId}><${UI.ClienteSelect} value=${f.clienteId} onChange=${v => setF(x => ({ ...x, clienteId: v, propostaId: '' }))} err=${err.clienteId}/></${Field}>
        <${Field} c="6" label="Proposta vinculada (opcional)"><${Sel} value=${f.propostaId} onChange=${v => { const p = DB.get('propostas', v); setF(x => ({ ...x, propostaId: v, oportunidadeId: p ? p.oportunidadeId : x.oportunidadeId })); }} options=${propostasCli} placeholder=${f.clienteId ? 'Nenhuma' : 'Selecione o cliente primeiro'}/></${Field}>
        ${f.prospeccaoId && html`<div class="field c12 small muted">Vinculada à prospecção/visita do cliente — ao concluir, a prospecção é atualizada.</div>`}
      </div></div>
      <div class="form-section"><h4>Resultado</h4><div class="form-grid">
        <${Field} c="4" label="Status"><${Sel} value=${f.status} onChange=${v => set('status', v)} options=${R.STATUS_ATIVIDADE} vazio=${false}/></${Field}>
        <${Field} c="4" label="Data de conclusão" err=${err.dataConclusao}><${Inp} type="date" value=${f.dataConclusao} onChange=${v => set('dataConclusao', v)}/></${Field}>
        <${Field} c="4" label="Próximo contato" hint="Gera um novo follow-up ao concluir" err=${err.proximoContato}><${Inp} type="date" value=${f.proximoContato} onChange=${v => set('proximoContato', v)}/></${Field}>
        <${Field} c="12" label="Resultado / observações"><${Txt} value=${f.resultado} onChange=${v => set('resultado', v)} rows=${2}/></${Field}>
      </div></div>
    </${Modal}>`;
  }
  CRM.MODAIS.atividade = AtividadeForm;

  /* ---------- Linha do tempo genérica ---------- */
  UI.Timeline = ({ itens }) => itens.length ? html`<div class="timeline">${itens.map((t, i) => html`<div key=${i} class="ti"><div class="small muted">${U.data((t.data || '').slice(0, 10))}${t.usuario ? ' · ' + t.usuario : ''}</div><div><b>${t.acao}</b>${t.detalhe ? html` — <span>${t.detalhe}</span>` : null}</div></div>`)}</div>` : html`<div class="small muted">Sem registros.</div>`;
})();
