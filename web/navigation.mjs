// Presentation only. Legacy module/section pairs continue to own routing and authorization.
const item=(module,section,label=section,icon='file',aliases=[])=>({module,section,label,icon,aliases});
const previousNavigation=[
 {label:'Negociação',icon:'file',items:[
  item('Processo','Cobrança','Cobranças e acordos','file',[['Processo','Processo']]),
  item('Processo','Acordos gerados'),
  item('Processo','WhatsApp da cobrança'),item('Atendimento','Central de atendimento','E-mail de atendimento'),item('Processo','Agenda da cobrança','Agenda de cobrança','calendar')]},
 {label:'Relatórios',icon:'chart',items:[
  item('Relatórios','Acompanhamento do credor','Área do credor'),item('Relatórios','Painel gerencial'),item('Relatórios','Financeiro','Recebimentos, honorários e repasses','money',[['Financeiro','Recebimentos'],['Processo','Consulta de Recebimentos'],['Financeiro','Honorários e Repasses']]),
  ...['Títulos Cadastrados','Títulos Captados','Processos do Cliente — Totais','Histórico do Processo','E-mail de Clientes','Clientes Inativos','Análise Gerencial'].map(s=>item('Relatórios',s)),
  item('Financeiro','Resultado da Cobrança'),item('Financeiro','Histórico dos clientes','Histórico financeiro dos clientes')]},
 {label:'Configurações',icon:'gear',items:[item('Cadastro','Usuários','Usuários e permissões','user'),item('Cadastro','Regras de comissão'),item('Cadastro','Integrações / API'),item('Comercial','Integração n8n'),item('Financeiro','Integrações ERP'),item('Financeiro','Integração bancária / Boletos')]},
 {label:'Carteiras e Borderôs',icon:'folder',items:[item('Processo','Carteiras de credores','Carteiras e importação de borderôs'),item('Cadastro','Distribuição automática')]},
 {label:'Cadastros',icon:'user',items:['Minha empresa','Credores / Clientes','Devedores','Cadastros auxiliares'].map(s=>item('Cadastro',s))},
 {label:'Financeiro',icon:'money',items:['Despesas','Contas a pagar','Contas a receber','Faturamento','Crédito','Conciliação bancária','Precificação e Honorários','Simulador financeiro','Fechamento mensal'].map(s=>item('Financeiro',s)).concat(item('Comercial','Comissões comerciais'))},
 {label:'Comercial',icon:'user',items:[item('Comercial','Prospecção','Prospecção e funil','user',[['Comercial','Funil / Kanban']]),item('Comercial','Atendimento','WhatsApp comercial'),item('Comercial','E-mail comercial'),item('Comercial','Agendamentos','Agenda comercial','calendar')]}
];
const menuSections=[
 ['Painéis e relatórios','chart',['Dashboard Geral','Painel gerencial','Análise Gerencial','Resultado da Cobrança','Histórico do Processo']],
 ['Cobranças','file',['Cobrança','Acordos gerados','Agenda da cobrança','WhatsApp da cobrança','Central de atendimento']],
 ['Carteiras','folder',['Carteiras de credores','Acompanhamento do credor','Distribuição automática','Títulos Cadastrados','Títulos Captados','Processos do Cliente — Totais']],
 ['Cadastros','user',['Credores / Clientes','Devedores','Minha empresa','Cadastros auxiliares','Usuários']],
 ['Financeiro','money',['Financeiro','Histórico dos clientes','Despesas','Contas a pagar','Contas a receber','Faturamento','Crédito','Conciliação bancária','Precificação e Honorários','Simulador financeiro','Fechamento mensal','Comissões comerciais']],
 ['Comercial','user',['Prospecção','Atendimento','E-mail comercial','Agendamentos','E-mail de Clientes','Clientes Inativos']],
 ['Configurações','gear',['Regras de comissão','Integrações / API','Integração n8n','Integrações ERP','Integração bancária / Boletos']]
];
const entries=[item('Relatórios','Dashboard Geral','Dashboard Geral','chart'),...previousNavigation.flatMap(group=>group.items)];
export const navigation=menuSections.map(([label,icon,sections])=>({
 label,icon,items:sections.map(section=>entries.find(entry=>entry.section===section))
}));
export function navigationGroups(allowed){return navigation.map(g=>({...g,items:g.items.flatMap(i=>{const route=[[i.module,i.section],...i.aliases].find(([m,s])=>allowed(m,s));return route?[{...i,module:route[0],section:route[1]}]:[];})})).filter(g=>g.items.length);}
export function navigationLocation(module,section){for(const g of navigation)for(const i of g.items)if([[i.module,i.section],...i.aliases].some(([m,s])=>m===module&&s===section))return {group:g.label,label:i.label};return {group:module,label:section};}
export const routeHash=(module,section)=>'#/'+encodeURIComponent(module)+'/'+encodeURIComponent(section);
export function parseRoute(hash){try{const p=hash.replace(/^#\//,'').split('/');return hash.startsWith('#/')&&p.length===2?{module:decodeURIComponent(p[0]),section:decodeURIComponent(p[1])}:null;}catch{return null;}}

const ribbonCategories={
 'Cobranças':[['Operação',['Cobrança','Acordos gerados']],['Atendimento',['Agenda da cobrança','WhatsApp da cobrança','Central de atendimento']]],
 'Carteiras':[['Carteira',['Carteiras de credores','Acompanhamento do credor','Distribuição automática']],['Títulos',['Títulos Cadastrados','Títulos Captados','Processos do Cliente — Totais']]],
 'Cadastros':[['Pessoas',['Credores / Clientes','Devedores']],['Empresa e administração',['Minha empresa','Cadastros auxiliares','Usuários']]],
 'Financeiro':[['Recebimentos e repasses',['Financeiro','Histórico dos clientes','Comissões comerciais']],['Contas e faturamento',['Despesas','Contas a pagar','Contas a receber','Faturamento','Crédito']],['Controle financeiro',['Conciliação bancária','Precificação e Honorários','Simulador financeiro','Fechamento mensal']]],
 'Comercial':[['Prospecção',['Prospecção','Agendamentos']],['Canais',['Atendimento','E-mail comercial','E-mail de Clientes','Clientes Inativos']]],
 'Painéis e relatórios':[['Indicadores',['Dashboard Geral','Painel gerencial','Análise Gerencial']],['Operação',['Resultado da Cobrança','Histórico do Processo']]]
};

const routeSymbols={
 'Cobrança':'checklist','Acordos gerados':'handshake','Agenda da cobrança':'calendar',
 'WhatsApp da cobrança':'messages','Central de atendimento':'mail','Carteiras de credores':'binders',
 'Acompanhamento do credor':'people','Distribuição automática':'distribute','Títulos Cadastrados':'binders',
 'Títulos Captados':'receipt','Histórico do Processo':'history','Histórico dos clientes':'history',
 'Credores / Clientes':'people','Devedores':'people','Minha empresa':'bank','Financeiro':'receipt',
 'Recebimentos':'receipt','Consulta de Recebimentos':'receipt','Honorários e Repasses':'receipt',
 'Contas a pagar':'receipt','Contas a receber':'receipt','Conciliação bancária':'bank',
 'Prospecção':'target','Funil / Kanban':'target','Atendimento':'messages','Agendamentos':'calendar',
 'E-mail comercial':'mail','E-mail de Clientes':'mail','Integração bancária / Boletos':'bank'
};
export function ribbonGroups(group){
 const definitions=ribbonCategories[group.label]||[];
 const groups=definitions.map(([label,sections])=>({
  label,items:group.items.filter(item=>sections.includes(item.section)||(item.aliases||[]).some(([,section])=>sections.includes(section)))
 }));
 const placed=new Set(groups.flatMap(entry=>entry.items));
 groups.push({label:group.label,items:group.items.filter(item=>!placed.has(item))});
 return groups.filter(entry=>entry.items.length).map(entry=>({...entry,items:entry.items.map(item=>({...item,symbol:routeSymbols[item.section],featured:['Cobrança','Carteiras de credores','Prospecção'].includes(item.section)}))}));
}
