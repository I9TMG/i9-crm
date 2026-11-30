# CRM Comercial I9 TMG — Estrutura técnica

## Arquivos

```
CRM_I9TMG/
├── index.html                 ← abre o sistema (duplo clique)
├── assets/logo.jpg            ← logo oficial (cores #013D59 e #F46F22)
├── css/tema.css               ← identidade visual (Segoe UI, paleta da logo)
├── css/modulos/*.css          ← estilos específicos de cada módulo
├── data/base_estruturacao.js  ← base inicial gerada SÓ a partir do CRM R17 (lida ao clicar em "Carregar base")
├── tools/gerar_base_r17.js    ← gera a base a partir do HTML R17 (node tools/gerar_base_r17.js "<caminho>/crm_i9tmg_offline_R17.html")
├── tools/cadastros_base.json  ← listas estruturais (status, faixas, tipos…) usadas pelo gerador
├── vendor/                    ← React 18, Recharts 2, htm, SheetJS (offline)
├── docs/                      ← manual de uso e esta documentação
└── js/
    ├── core/
    │   ├── util.js            ← formatação, datas, regiões, CNPJ, Excel
    │   ├── db.js              ← IndexedDB + cache em memória + auditoria + backup
    │   ├── regras.js          ← regras de negócio (resultado, situação, consumo, códigos…)
    │   ├── ui.js              ← componentes (tabela, filtros, modais, combos, ícones)
    │   ├── graficos.js        ← gráficos com a paleta da marca
    │   └── formularios.js     ← cadastro mestre de clientes e atividade (compartilhados)
    ├── modulos/               ← um arquivo por módulo
    └── app.js                 ← barra lateral, rotas, cabeçalho
```

Não há etapa de compilação: os arquivos JavaScript são carregados diretamente pelo `index.html`, na ordem acima. As telas usam `htm` (sintaxe parecida com HTML) sobre React.

## Banco de dados (IndexedDB `crm_i9tmg`)

Cada tabela é um object store, com chave `id` (em `config`, a chave é `k`). Os registros guardam **somente o ID** dos cadastros relacionados.

| Tabela | Conteúdo | Principais vínculos |
|---|---|---|
| `listas` | Cadastros simples: segmento, produto, origem, etapa, statusProposta, statusElaboracao, statusCapex, motivoPerda, tipoAtividade, tipoVisita, statusProspeccao, faixaValor, categoriaContrato, itemAluguel, itemManutencao, tipoProjeto, tipoFrete, tipoSede, areaContato, papelContato | campo `tipo` |
| `usuarios` | Vendedores e responsáveis | — |
| `equipamentos` | Catálogo do STO com premissas técnicas | `segmentoIds[]` |
| `clientes` / `sedes` / `contatos` | Cadastro mestre | sede → cliente; contato → cliente/sede |
| `metas` | Meta anual (geral ou por vendedor) | `vendedorId` |
| `oportunidades` | Funil (etapa, probabilidade, qualificação, histórico de etapas) | cliente, sede, contato, vendedor, prospecção |
| `propostas` | Comercial **e** CAPEX (campo `categoria`), valores por linha em `valores{produtoId: valor}` | oportunidade (obrigatória), STO, contrato (demanda) |
| `stos` | Solicitações técnicas | cliente, oportunidade, proposta, equipamentos |
| `prospeccoes` | Visitas/contatos; `empresa{}` quando ainda não é cliente | cliente, atividade (agenda), oportunidade gerada |
| `atividades` | Agenda: Follow-up, Visita, Pós-venda, Tarefa, Lembrete | cliente, proposta, oportunidade, prospecção, contrato |
| `contratos` | Guarda-chuva (teto, vigência) | cliente, proposta de origem; demandas = propostas com `contratoId` |
| `auditoria` | Registro de inclusões, alterações e exclusões | tabela + id |
| `config` | Preferências (backup, visão, modo admin, cadência de pós-venda) | — |

**Valores calculados (não gravados):** valor total da proposta, resultado (pelo status), situação da oportunidade (pelas propostas), consumo e saldo de contrato, região (pela UF), dias de elaboração, faixa de valor, agenda de pós-venda e todos os indicadores. Isso substitui as colunas auxiliares da planilha (AH–AS) e as abas "Funil de vendas" e "RADAR".

## Migração futura para servidor (multiusuário)

A estrutura já está normalizada, com IDs únicos e chaves estrangeiras, e pode ser levada a SharePoint Lists, Dataverse ou SQL. Os passos seriam:

1. Criar uma tabela por store, com as mesmas colunas.
2. Importar o backup `.json`, que já vem separado por tabela.
3. Substituir `js/core/db.js` por uma camada que leia e grave na API. As telas usam apenas `DB.all`, `DB.get`, `DB.save`, `DB.remove` e `DB.cfg`.

## Testes realizados (16/11/2026)

- **Navegação:** as 38 telas foram abertas com a base carregada, sem erros.
- **Testes funcionais automatizados no Edge:** 46 de 46 aprovados. Cobriram:
  - cadastro, validação, CNPJ duplicado/inválido e código automático;
  - proposta → oportunidade automática, valor por linha, follow-up e código duplicado;
  - aprovação → etapa, pós-venda e contrato com demandas e saldo;
  - duplicar, arquivar e arrastar no Kanban;
  - prospecção ↔ Agenda, conversão em cliente e atividade recorrente;
  - filtros, limpar filtros, seletor de ano e ordenação;
  - exportação para Excel, backup, validação, restauração e persistência após recarregar;
  - importação da planilha original (detecta códigos existentes);
  - modo "Ocultar R$" e visão por vendedor.
- **Janelas:** ficha do cliente (todas as abas), formulários e detalhes abertos sem erros. O layout responsivo foi verificado em 820 px.

## Reestruturação de 19/11/2026 (mescla R17 + nova versão)

- **Dados:** a base vem somente do CRM R17 (sem a planilha `Controle_de_Propostas_2026`). As oportunidades Capex do R17 viraram propostas `categoria: 'CAPEX'`. Valores de propostas com mais de um tipo ficam em `valores.nd` ("Não detalhado").
- **Linha de exemplo:** registros com `exemplo: true` (proposta `EX_000126`, cliente "Cliente Exemplo (TESTE)") demonstram o preenchimento e **nunca entram em indicadores**. Use `R.reais(store)`, `R.ops()`, `R.propostasAtivas()` ou `CRM.filtrarPropostas(cat, { semExemplo: true })`.
- **Dashboard:** abas Visão geral · Vendas e projeção · Indicadores comerciais · Análise de propostas · Equipe e agenda · Comparativos. As fórmulas reproduzem o R17 (`CRM.registrosComerciais()` monta uma linha por oportunidade no formato do R17). Todo indicador abre o drill-down (`CRM.MODAIS.dashDrill`) e cada linha abre a oportunidade.
- **Contratos:** consumo calculado pela regra do R17 (`CRM.consumoContratoR17`): demandas ganhas pelo consolidado/fechado, demais pelo proposto, mais `demandasLegado`.
- **Novos campos:** atividades `contatoId` e `posVenda`; propostas `posVendaEncerradoEm`, `dataDecisao`, `valorConsolidado`; oportunidades `dataEfetivacao`, `ultimaInteracao`; sedes `cep`, `vendedorId`, `observacoes`; contatos `observacoes`. Nova janela `CRM.MODAIS.clienteMesclar`.

## Ajustes de 23/11/2026

- **STO é o precursor da proposta:** ao salvar uma STO nova, a linha é criada automaticamente no Controle de Propostas (código = número da STO sem `_STO`, status "Recebida", elaboração "Não iniciado"). "Aprovar p/ elaboração" exige a STO completa (ISO 9001), move a oportunidade para a etapa 3 e abre a linha para o orçamentista. Não há mais "vincular à proposta": o histórico do R17 é ligado pelo código (`XX_nnnnaa_STO` → `XX_nnnnaa`); STO sem código fica só como histórico.
- **CAPEX na STO:** deixou de ser "tipo de orçamento" e virou a marcação `capex: true` ("Esta proposta é CAPEX"); a linha vai para o Controle CAPEX.
- **Acompanhamento de proposta** (Propostas › Acompanhamento de proposta): nova tabela `acompanhamentos` `{ propostaId, descricao, responsavelId, dataLimite, concluida, dataConclusao }` (IndexedDB versão 2). Visões em tabela (agrupada por proposta) e calendário.
- **Radar de prazos:** vermelho = não iniciado · amarelo = iniciado · azul = concluído/entregue · verde = vendido; tamanho da bolha = valor em R$.
- **Contratos:** aba única, sem subpastas (indicadores gerais ficam no Dashboard).

## Ajustes de 30/11/2026

- **Funil de vendas (formato da planilha):** `G.FunilTabela` mostra frequência por etapa, preço por etapa, acumulados (chegaram até a etapa ou além), preço acumulado e % sobre a etapa anterior, mais o gráfico laranja sobre azul. Conta todas as propostas do período, inclusive as perdidas pela etapa em que pararam (opção para tirar). Filtros de segmento e tipo (unidade de negócio). Usado no Dashboard e em Funil › Indicadores.
- **Projeção calibrada:** `CRM.calibracaoHistorica()` usa a conversão do recorte mais específico com ≥ 5 decididas: estágio + segmento + unidade de negócio → estágio + segmento → estágio + unidade → estágio → global.
- **Exclusão de proposta:** liberada para todos, com confirmação (digitar EXCLUIR). Bloqueada se a proposta for origem de contrato; a STO de origem fica como "Cancelada" e os acompanhamentos são removidos.
- **Formulário da proposta:** blocos por responsável (STO / orçamentista / comercial). A identificação vinda da STO fica bloqueada. Saíram "Estimativa anterior" e "Validade da proposta".
- **STO:** saiu a marcação "consulta de preço"; fica só "Esta proposta é CAPEX".
