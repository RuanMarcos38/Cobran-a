
import {brl} from './money.mjs';

export function collectionHero(login=false){
 return `<section class="collection-hero${login?' collection-hero-login':''}" aria-label="Gestão de cobrança">
  <img src="https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?auto=format&amp;fit=crop&amp;w=1800&amp;q=85" alt="" referrerpolicy="no-referrer" fetchpriority="high">
  <div class="collection-hero-copy"><span>Recuperação de crédito</span>
   <h2>Gestão profissional para <em>cobrança</em>, acordos e carteira em aberto</h2>
   <p>Credores, devedores, títulos, contatos, negociações, recebimentos e repasses em uma plataforma.</p>
   ${login?'':`<div class="collection-hero-actions"><a href="#/Processo/Cobran%C3%A7a">Abrir cobranças</a><a href="#/Relat%C3%B3rios/Painel%20gerencial">Ver relatórios</a></div>`}
  </div></section>`;
}

const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const dateOnly=value=>String(value??'').slice(0,10);
const dateMillis=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?Date.parse(value+'T00:00:00Z'):NaN;
const businessDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const cents=value=>Math.round(Number(value??0)*100);
const agingLabels=['A vencer','1–30 dias','31–60 dias','61–90 dias','Acima de 90 dias','Sem vencimento disponível'];
const statuses=['Novo','Em análise','Aguardando contato','Em cobrança','Em negociação','Acordo formalizado','Aguardando pagamento','Parcialmente pago','Quitado','Acordo descumprido','Suspenso','Devolvido ao cliente','Encerrado'];
function agingBucket(row,asOf){
 const due=dateMillis(dateOnly(row.due_date));
 if(!Number.isFinite(due))return agingLabels[5];
 const days=(dateMillis(asOf)-due)/86400000;
 return agingLabels[days<=0?0:days<=30?1:days<=60?2:days<=90?3:4];
}
function add(group,key,amount){
 const totals=group.get(key)??{label:key,titles:0,balance:0};
 totals.titles++;totals.balance+=amount;group.set(key,totals);
}
export function summarizeCollection(rows,filters={},asOf=businessDate()){
 const status=new Map(),collectors=new Map(),aging=new Map(),months=new Map(),creditors=new Set(),debtors=new Set();
 for(const label of agingLabels)aging.set(label,{label,titles:0,balance:0});
 let titles=0,balance=0,original=0,missingOriginal=0,overdue=0,negotiating=0,broken=0,agreementBalance=0;
 for(const row of rows){
  const bucket=agingBucket(row,asOf);
  if(filters.debtor_id&&row.debtor_id!==filters.debtor_id||filters.aging&&filters.aging!==bucket)continue;
  const amount=cents(row.current_amount);
  titles++;balance+=amount;
  if(row.original_amount==null)missingOriginal++;else original+=cents(row.original_amount);
  if(row.creditor_id)creditors.add(row.creditor_id);
  if(row.debtor_id)debtors.add(row.debtor_id);
  if(row.app_status==='Acordo formalizado')agreementBalance+=amount;
  if(row.app_status==='Em negociação')negotiating++;
  if(row.app_status==='Acordo descumprido')broken++;
  if(amount>0&&bucket!==agingLabels[0]&&bucket!==agingLabels[5]&&!['Quitado','Encerrado','Devolvido ao cliente'].includes(row.app_status)){
   overdue+=amount;
  }
  add(status,row.app_status||'Sem situação',amount);
  add(collectors,row.collector_name||'Sem cobrador',amount);
  add(aging,bucket,amount);
  const month=dateOnly(row.created_at).slice(0,7);
  if(/^\d{4}-\d{2}$/.test(month))add(months,month,amount);
 }
 return {titles,balance,original:missingOriginal?null:original,overdue,negotiating,broken,agreementBalance,creditors:creditors.size,debtors:debtors.size,
  status:[...status.values()].sort((a,b)=>b.titles-a.titles),aging:[...aging.values()],
  collectors:[...collectors.values()].sort((a,b)=>b.titles-a.titles),
  months:[...months.values()].sort((a,b)=>a.label.localeCompare(b.label)).slice(-12).map(row=>({...row,label:row.label.slice(5)+'/'+row.label.slice(0,4)}))};
}
export async function loadCollectionDashboard(api,filters={}){
 const {debtor_id,aging,...requestFilters}=filters;
 const selected={creditor_id:requestFilters.creditor_id,assigned_to:requestFilters.assigned_to,status:requestFilters.status,
  start:requestFilters.start,end:requestFilters.end,process:requestFilters.process,commercial:requestFilters.commercial,carrier:requestFilters.carrier,
  scope:requestFilters.scope||'Abertos'};
 const fetchPage=page=>api.rpc('processes',{filters:selected,page,sort:'created_at',direction:'desc'});
 const first=await fetchPage(1);
 const pages=Math.ceil(first.count/25);
 if(pages>80)return {tooLarge:true};
 const rows=new Map(first.rows.map(row=>[row.id,row]));
 for(let page=2;page<=pages;page+=5){
  const batch=await Promise.all(Array.from({length:Math.min(5,pages-page+1)},(_,index)=>fetchPage(page+index)));
  for(const result of batch)for(const row of result.rows)rows.set(row.id,row);
 }
 if(rows.size!==first.count)return {changed:true};
 return summarizeCollection([...rows.values()],{debtor_id,aging});
}
const amounts=value=>brl(value/100);
const select=(name,label,options,value)=>'<label>'+esc(label)+'<select name="'+name+'"><option value="">Todos</option>'+options.map(option=>
 '<option value="'+esc(option.id)+'"'+(option.id===value?' selected':'')+'>'+esc(option.name)+'</option>').join('')+'</select></label>';
const input=(name,label,value,type='text')=>'<label>'+esc(label)+'<input type="'+type+'" name="'+name+'" value="'+esc(value)+'"></label>';
const options=values=>values.map(name=>({id:name,name}));
function breakdown(title,rows,field,format){
 const max=Math.max(1,...rows.map(row=>row[field]));
 return '<section class="panel corporate-dashboard-panel"><h3>'+esc(title)+'</h3>'+
  (rows.length?'<ul class="corporate-bars">'+rows.map(row=>'<li><div><span>'+esc(row.label)+'</span><strong>'+esc(format(row[field]))+
  '</strong></div><meter min="0" max="'+max+'" value="'+Math.max(0,row[field])+'" aria-label="'+esc(row.label)+'"></meter></li>').join('')+'</ul>':
  '<p>Nenhum título no recorte selecionado.</p>')+'</section>';
}

const metricPaths={
 wallet:'M3 6h17v13H3z M3 6l13-3v3 M20 10h-5v5h5',
 balance:'M4 5h16v14H4z M7 10h10 M7 14h6',
 chart:'M4 19h16 M6 16v-4 M12 16V8 M18 16V4',
 agreement:'M6 3h9l3 3v15H6z M9 10h6 M9 14h6 M9 17h4'
};
function metricIcon(name){
 return '<span class="executive-metric-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+metricPaths[name]+'"/></svg></span>';
}
function portfolioChart(months){
 const rows=months.slice(-6);
 if(!rows.length)return '<section class="panel corporate-dashboard-panel"><h3>Evolução da carteira</h3><p>Nenhum título no recorte selecionado.</p></section>';
 const step=Math.max(1,Math.ceil(Math.max(...rows.map(row=>row.titles))/4));
 const ceiling=step*4;
 const lane=500/rows.length;
 const barWidth=Math.min(54,lane*.57);
 const axis=[0,1,2,3,4].map(index=>{
  const y=142-index*29;
  return '<path class="executive-gridline" d="M48 '+y+'H548"/><text x="40" y="'+(y+4)+'" text-anchor="end">'+(step*index)+'</text>';
 }).join('');
 const bars=rows.map((row,index)=>{
  const x=48+lane*(index+.5),height=116*row.titles/ceiling,y=142-height;
  return '<g><title>'+esc(row.label+': '+row.titles+' títulos')+'</title><rect class="executive-column" x="'+(x-barWidth/2)+'" y="'+y+'" width="'+barWidth+'" height="'+height+'" rx="4"/>'+
   '<text class="executive-column-value" x="'+x+'" y="'+(y-7)+'" text-anchor="middle">'+row.titles+'</text><text x="'+x+'" y="164" text-anchor="middle">'+esc(row.label)+'</text></g>';
 }).join('');
 return '<section class="panel corporate-dashboard-panel executive-chart"><h3>Evolução da carteira</h3><p>Títulos por mês de cadastro</p>'+
  '<svg viewBox="0 0 570 174" role="img" aria-label="'+esc(rows.map(row=>row.label+': '+row.titles+' títulos').join(', '))+'">'+axis+bars+'</svg></section>';
}

function statusChart(rows){
 const visible=rows.slice(0,4);
 const other=rows.slice(4).reduce((sum,row)=>sum+row.titles,0);
 if(other)visible.push({label:'Outras situações',titles:other});
 const total=visible.reduce((sum,row)=>sum+row.titles,0);
 if(!total)return '<section class="panel corporate-dashboard-panel"><h3>Títulos por situação</h3><p>Nenhum título no recorte selecionado.</p></section>';
 let offset=0;
 const arcs=visible.map((row,index)=>{
  const length=100*row.titles/total;
  const arc='<circle class="status-color-'+index+'" cx="55" cy="55" r="43" pathLength="100" stroke-dasharray="'+length+' '+(100-length)+'" stroke-dashoffset="'+(-offset)+'"/>';
  offset+=length;
  return arc;
 }).join('');
 return '<section class="panel corporate-dashboard-panel executive-status-chart"><h3>Títulos por situação</h3><div>'+
  '<svg viewBox="0 0 110 110" aria-hidden="true"><g transform="rotate(-90 55 55)">'+arcs+'</g><text x="55" y="53">'+total+'</text><text class="status-caption" x="55" y="67">Títulos</text></svg>'+
  '<ul>'+visible.map((row,index)=>'<li><i class="status-color-'+index+'"></i><span>'+esc(row.label)+'</span><strong>'+row.titles+' <small>'+new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(row.titles/total)+'</small></strong></li>').join('')+'</ul></div></section>';
}


function recoveryChart(receipts,filters){
 const start='<section class="panel corporate-dashboard-panel executive-chart"><h3>Recuperação e honorários</h3>';
 if(!Array.isArray(receipts))return start+'<p>Dados de recebimentos indisponíveis para esta consulta.</p></section>';
 const months=new Map();
 for(const row of receipts){
  const month=dateOnly(row.paid_date).slice(0,7);
  if(row.reversed||!/^\d{4}-\d{2}$/.test(month))continue;
  const totals=months.get(month)||{recovered:0,fees:0};
  totals.recovered+=cents(row.amount);
  totals.fees+=cents(row.fee_amount);
  months.set(month,totals);
 }
 const last=(filters.end||businessDate()).slice(0,7);
 const end=Date.parse(last+'-01T00:00:00Z');
 const first=(filters.start||'').slice(0,7);
 const rows=Array.from({length:6},(_,index)=>{
  const date=new Date(end);date.setUTCMonth(date.getUTCMonth()+index-5);
  const key=date.toISOString().slice(0,7);
  return {key,label:key.slice(5)+'/'+key.slice(0,4),...(months.get(key)||{recovered:0,fees:0})};
 }).filter(row=>!first||row.key>=first);
 const max=Math.max(1,...rows.flatMap(row=>[row.recovered,row.fees]));
 const x=index=>rows.length===1?320:93+index*455/(rows.length-1);
 const y=value=>135-105*value/max;
 const axis=[0,1,2,3].map(index=>{
  const value=Math.round(max*index/3),position=y(value);
  return '<path class="executive-gridline" d="M93 '+position+'H548"/><text x="87" y="'+(position+4)+'" text-anchor="end">'+esc(amounts(value))+'</text>';
 }).join('');
 const series=[['recovered','Recuperado'],['fees','Honorários']];
 const lines=series.map(([key,label])=>'<g class="executive-series-'+key+'"><polyline points="'+rows.map((row,index)=>x(index)+','+y(row[key])).join(' ')+'"/>'+
  rows.map((row,index)=>'<circle cx="'+x(index)+'" cy="'+y(row[key])+'" r="4"><title>'+esc(row.label+' · '+label+': '+amounts(row[key]))+'</title></circle>').join('')+'</g>').join('');
 const description=rows.map(row=>row.label+': recuperado '+amounts(row.recovered)+', honorários '+amounts(row.fees)).join('; ');
 return start+'<p>'+(months.size?'Últimos seis meses do período · por data de pagamento':'Nenhum recebimento confirmado no período')+'</p><svg viewBox="0 0 570 165" role="img" aria-label="'+esc(description)+'">'+axis+lines+
  rows.map((row,index)=>'<text x="'+x(index)+'" y="157" text-anchor="middle">'+esc(row.label)+'</text>').join('')+
  '</svg><ul class="executive-recovery-legend"><li class="executive-series-recovered">Recuperado</li><li class="executive-series-fees">Honorários</li></ul></section>';
}

export function renderCollectionDashboard({target,data,financial,receipts,filters,lookups,guard,apply,read}){
 const debtors=(lookups.debtors||[]).filter(row=>!filters.creditor_id||row.creditor_id===filters.creditor_id);
 const titleOptions=debtors.map(row=>({id:row.id,name:row.name+' · '+((lookups.creditors||[]).find(c=>c.id===row.creditor_id)?.name||'')+' · '+row.id.slice(-6)}));
 const scopes=['Abertos','Todos','Encerrados','Suspensos'];
 const metrics=[
  ['Carteira total',data.original==null?'—':amounts(data.original),'wallet','Valor original dos títulos no recorte'],
  ['Saldo atualizado',amounts(data.balance),'balance','Saldo dos títulos no recorte'],
  ['Total recuperado',financial?.recovered==null?'—':brl(financial.recovered),'chart','Recebimentos no período do relatório financeiro'],
  ['Honorários gerados',financial?.fees==null?'—':brl(financial.fees),'chart','Honorários dos recebimentos no período'],
  ['Valores a repassar',financial?.remittances==null?'—':brl(financial.remittances),'wallet','Recebimentos descontados os honorários'],
  ['Saldo em acordos',amounts(data.agreementBalance),'agreement','Saldo atual dos títulos com acordo formalizado'],
  ['Saldo vencido',amounts(data.overdue),'balance','Saldo positivo de títulos vencidos no recorte'],
  ['Em negociação',data.negotiating,'agreement','Títulos em negociação no recorte'],
  ['Acordos descumpridos',data.broken,'agreement','Títulos com acordo descumprido no recorte'],
  ['Acordos ativos',financial?.agreements==null?'—':financial.agreements,'agreement','Conforme relatório financeiro']
 ];
 const financialDetails=[['fees','Honorários gerados'],['remittances','Valores a repassar']]
  .filter(([key])=>financial?.[key]!=null);
 const problem=data.tooLarge?'O recorte contém mais de 2.000 títulos. Selecione uma carteira ou um período menor.':
  data.changed?'A carteira mudou durante a consulta. Aplique os filtros novamente.':'';
 const activeFilters=Object.entries(filters).some(([key,value])=>value&&(key!=='scope'||value!=='Abertos'));
 target.innerHTML='<div class="corporate-dashboard executive-dashboard">'+
  '<details class="panel executive-filter"'+(activeFilters||problem?' open':'')+'><summary>Filtrar painel</summary><form class="corporate-dashboard-filters">'+
  select('creditor_id','Carteira / credor',lookups.creditors||[],filters.creditor_id)+select('debtor_id','Devedor',titleOptions,filters.debtor_id)+
  select('assigned_to','Cobrador',lookups.users||[],filters.assigned_to)+select('status','Situação',options(statuses),filters.status)+
  input('start','Cadastro a partir de',filters.start,'date')+input('end','Cadastro até',filters.end,'date')+
  '<details'+(['aging','process','commercial','carrier','scope'].some(key=>filters[key])?' open':'')+'><summary>Mais filtros</summary><div>'+
  select('aging','Faixa de atraso',options(agingLabels),filters.aging)+input('process','Título / processo',filters.process)+
  input('commercial','Comercial',filters.commercial)+input('carrier','Portador',filters.carrier)+
  '<label>Processos<select name="scope">'+scopes.map(s=>'<option'+(s===(filters.scope||'Abertos')?' selected':'')+'>'+s+'</option>').join('')+'</select></label></div></details>'+
  '<div class="corporate-filter-actions"><button class="primary" type="submit">Aplicar filtros</button><button type="button" data-clear>Limpar filtros</button></div></form>'+'</details>'+
  '<div data-dashboard-status><span role="status"></span> <button type="button" data-refresh-dashboard>Atualizar agora</button></div><div data-dashboard-results>'+(problem?'<p class="notice" role="status">'+esc(problem)+'</p>':
   '<div class="metrics executive-metrics">'+metrics.map(([label,value,icon,description])=>'<article class="metric executive-metric">'+
    metricIcon(icon)+'<div><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(description)+'</small></div></article>').join('')+'</div>'+
   '<div class="executive-charts">'+recoveryChart(receipts,filters)+portfolioChart(data.months)+statusChart(data.status)+breakdown('Saldo por faixa de atraso',data.aging,'balance',amounts)+breakdown('Títulos por cobrador',data.collectors.slice(0,4),'titles',String)+'</div>'+
   '<details class="panel executive-details"><summary>Detalhamento da carteira</summary><div class="corporate-dashboard-grid">'+
   breakdown('Títulos por situação',data.status,'titles',String)+
   breakdown('Títulos por cobrador',data.collectors,'titles',String)+'</div>'+
   (financialDetails.length?'<dl class="executive-financial">'+financialDetails.map(([key,label])=>
    '<div><dt>'+esc(label)+'</dt><dd>'+esc(brl(financial[key]))+'</dd></div>').join('')+'</dl>':'')+'</details>')+'</div></div>';
 const root=target.firstElementChild;
 const status=root.querySelector('[data-dashboard-status] span');
 const refreshButton=root.querySelector('[data-refresh-dashboard]');
 const results=root.querySelector('[data-dashboard-results]');
 const stamp=()=>new Date().toLocaleTimeString('pt-BR',{timeZone:'America/Sao_Paulo'});
 let last=stamp(),pending=false;
 status.textContent=(data.changed||data.tooLarge?'Consulta incompleta':'Atualizado às '+last)+' · atualização automática a cada 10 s';
 refreshButton.hidden=!read;
 if(read){
  const refresh=async()=>{
   if(pending||!root.isConnected)return;
   pending=true;
   refreshButton.disabled=true;
   try{
    const next=await read();
    if(!root.isConnected)return;
    if(next.data.changed||next.data.tooLarge)throw Error('Consulta incompleta');
    const staging=document.createElement('div');
    renderCollectionDashboard({target:staging,...next,filters,lookups,guard,apply});
    const updated=staging.querySelector('[data-dashboard-results]');
    if(results.innerHTML!==updated.innerHTML){
     const expanded=results.querySelector('.executive-details')?.open;
     results.replaceChildren(...updated.childNodes);
     const details=results.querySelector('.executive-details');
     if(details)details.open=Boolean(expanded);
    }
    last=stamp();
    status.textContent='Atualizado às '+last+' · atualização automática a cada 10 s';
   }catch{
    status.textContent='Atualização indisponível · última consulta às '+last;
   }finally{
    pending=false;
    refreshButton.disabled=false;
   }
  };
  refreshButton.onclick=()=>void refresh();
  const timer=setInterval(()=>{
   if(!root.isConnected)clearInterval(timer);
   else if(document.visibilityState==='visible')void refresh();
  },10000);
 }
 const form=target.querySelector('form');
 form.elements.creditor_id.onchange=()=>{
  const creditor=form.elements.creditor_id.value;
  const previous=form.elements.debtor_id.value;
  for(const option of form.elements.debtor_id.options){
   const debtor=(lookups.debtors||[]).find(row=>row.id===option.value);
   option.hidden=Boolean(creditor&&debtor&&debtor.creditor_id!==creditor);
  }
  if(previous&&form.elements.debtor_id.selectedOptions[0]?.hidden)form.elements.debtor_id.value='';
 };
 form.onsubmit=event=>{event.preventDefault();guard(async()=>{
  const selected=Object.fromEntries(new FormData(form));
  if(selected.start&&selected.end&&selected.start>selected.end)throw Error('A data inicial deve ser anterior à data final.');
  await apply(selected);
 });};
 target.querySelector('[data-clear]').onclick=()=>guard(()=>apply({}));
}
