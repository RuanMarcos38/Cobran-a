import {openBordero} from './borderos.mjs';
import {brl} from './money.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export async function renderPortfolios({api,guard,navigate,creditorId},target){
 const [lookups,profile]=await Promise.all([api.rpc('lookups'),api.rpc('profile')]);
 const canImport=['admin','master','supervisor'].includes(profile.role);
 const debtors=new Map((lookups.debtors||[]).map(row=>[row.id,row.name]));
 let sequence=0;
 let page=1;
 let reference='';
 target.innerHTML=`<section class="panel collection-directory">
  <header class="collection-directory-header"><h2>Carteiras de credores</h2><button type="button" data-portfolio-refresh>Atualizar carteira</button></header>
  <label class="field collection-directory-search">Carteira do credor
   <select aria-label="Carteira do credor"><option value="">Selecione um credor</option>${lookups.creditors.map(row=>`<option value="${esc(row.id)}">${esc(row.name)}</option>`).join('')}</select>
  </label>
  <div data-portfolio></div>
 </section>`;
 const select=target.querySelector('select');
 const pane=target.querySelector('[data-portfolio]');
 const refresh=async()=>{
  const id=select.value;
  const current=++sequence;
  const creditor=lookups.creditors.find(row=>row.id===id);
  if(!creditor){pane.removeAttribute('aria-busy');pane.innerHTML='<p>Selecione um credor para consultar a carteira.</p>';return;}
  pane.setAttribute('aria-busy','true');
  try {
   const data=await api.rpc('processes',{filters:{creditor_id:id,scope:'Todos',process:reference},page,sort:'created_at',direction:'desc'});
   if(current!==sequence||!pane.isConnected)return;
   const pages=Math.max(1,Math.ceil(data.count/25));
   if(page>pages){page=pages;return refresh();}
   const rows=data.rows.map((row,index)=>`<tr><td>${esc(row.external_ref||'—')}</td>
    <td>${row.debtor_id?`<button type="button" data-title-debtor="${index}">${esc(row.debtor_name||debtors.get(row.debtor_id)||'Abrir ficha')}</button>`:'—'}</td>
    <td>${esc(row.app_status||'—')}</td><td>${brl(row.current_amount)}</td></tr>`).join('');
   pane.innerHTML=`<h3>${esc(creditor.name)}</h3>
    <form class="report-tools" data-wallet-search><label>Referência do título <input type="search" name="reference" value="${esc(reference)}"></label><button type="submit" class="primary">Buscar</button></form>
    <p>${data.count} título(s) · Saldo da consulta <strong>${brl(data.total)}</strong></p>
    <div class="collection-controls"><button type="button" data-open-wallet>Consultar processos desta carteira</button>${canImport?' <button type="button" data-import-bordero>Importar borderô CSV</button>':''}</div>
    ${rows?`<div class="table-wrap"><table><thead><tr><th>Título</th><th>Devedor</th><th>Situação</th><th>Saldo atual</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p>Nenhum título encontrado.</p>'}
    <div class="pager"><button type="button" data-wallet-page="-1" ${page<=1?'disabled':''}>Anterior</button><span>Página ${page} de ${pages}</span><button type="button" data-wallet-page="1" ${page>=pages?'disabled':''}>Próxima</button></div>`;
   const openWallet=debtorId=>navigate('Processo','Cobrança',{creditor_id:id,scope:'Todos',...(debtorId?{open_debtor_id:debtorId}:{})});
   pane.querySelector('[data-open-wallet]').onclick=()=>guard(()=>openWallet());
   pane.querySelectorAll('[data-title-debtor]').forEach(button=>{button.onclick=()=>guard(()=>openWallet(data.rows[Number(button.dataset.titleDebtor)].debtor_id));});
   pane.querySelectorAll('[data-wallet-page]').forEach(button=>{button.onclick=()=>{page+=Number(button.dataset.walletPage);guard(refresh);};});
   pane.querySelector('[data-wallet-search]').onsubmit=event=>{
    event.preventDefault();
    reference=new FormData(event.currentTarget).get('reference').trim();
    page=1;
    guard(refresh);
   };
   if(canImport)pane.querySelector('[data-import-bordero]').onclick=()=>guard(()=>openBordero({api,guard,creditor_id:id,onImported:refresh}));
  } catch(error){
   if(current!==sequence||!pane.isConnected)return;
   pane.innerHTML='<p>Não foi possível consultar a carteira. Use Atualizar carteira para tentar novamente.</p>';
   throw error;
  } finally {
   if(current===sequence)pane.removeAttribute('aria-busy');
  }
 };
 select.onchange=()=>{page=1;reference='';pane.textContent='Carregando carteira…';guard(refresh);};
 target.querySelector('[data-portfolio-refresh]').onclick=()=>guard(refresh);
 if(creditorId&&lookups.creditors.some(row=>row.id===creditorId))select.value=creditorId;
 await refresh();
}
