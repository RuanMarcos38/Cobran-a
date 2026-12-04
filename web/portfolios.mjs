import {openBordero} from './borderos.mjs';
import {brl} from './money.mjs';
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

export async function renderPortfolios({api,guard,navigate,icon,creditorId},target){
 const [lookups,profile]=await Promise.all([api.rpc('lookups'),api.rpc('profile')]);
 const canImport=['admin','master','supervisor'].includes(profile.role);
 const creditors=lookups.creditors||[];
 const debtors=new Map((lookups.debtors||[]).map(row=>[row.id,row.name]));
 const amount=value=>value==null?'—':brl(value);
 let sequence=0;
 let page=1;
 let search=null;
 target.innerHTML=`<section class="panel debt-register portfolio-register" aria-label="Carteiras de credores">
  <form class="debt-query" data-wallet-search>
   <div class="debt-toolbar">
    <button type="button" data-wallet-clear>Limpar busca</button>
    <button type="button" data-portfolio-refresh>Atualizar carteira</button>
    <button type="button" data-open-wallet>Consultar processos</button>
    ${canImport?'<button type="button" data-import-bordero>Importar borderô CSV</button>':''}
   </div>
   <fieldset class="debt-fields"><legend>Critérios de busca</legend>
    <label class="field"><span>Carteira do credor</span><select name="creditor_id">
     <option value="">Selecione um credor</option>${creditors.map(row=>`<option value="${esc(row.id)}">${esc(row.name)}</option>`).join('')}
    </select></label>
    <label class="field"><span>Devedor</span><input type="search" name="debtor" placeholder="Nome do devedor"></label>
    <label class="field"><span>Referência do título</span><input type="search" name="reference"></label>
    <div class="field" style="align-self:end"><button type="submit" class="primary" data-wallet-query>${icon('search')} Buscar títulos</button></div>
   </fieldset>
  </form>
  <div data-portfolio aria-live="polite"></div>
 </section>`;
 const form=target.querySelector('[data-wallet-search]');
 const select=form.elements.creditor_id;
 const clear=form.querySelector('[data-wallet-clear]');
 const reload=form.querySelector('[data-portfolio-refresh]');
 const pane=target.querySelector('[data-portfolio]');
 const openWallet=(creditor,debtorId)=>navigate('Processo','Cobrança',{creditor_id:creditor,scope:'Todos',...(debtorId?{open_debtor_id:debtorId}:{})});
 const refresh=async()=>{
  const id=select.value;
  const current=++sequence;
  for(const button of form.querySelectorAll('button'))button.disabled=!id;
  clear.disabled=!id;
  reload.disabled=!search;
  form.elements.reference.disabled=!id;
  form.elements.debtor.disabled=!id;
  if(!id||!search){
   pane.removeAttribute('aria-busy');
   pane.innerHTML=`<p class="portfolio-feedback">${id?'Informe o nome do devedor ou a referência do título e clique em Buscar títulos.':'Selecione um credor para pesquisar na carteira.'}</p>`;
   return;
  }
  pane.setAttribute('aria-busy','true');
  pane.innerHTML='<p class="portfolio-feedback">Consultando carteira…</p>';
  try{
   const data=await api.rpc('processes',{filters:{creditor_id:id,scope:'Todos',...search},page,sort:'created_at',direction:'desc'});
   if(current!==sequence||!pane.isConnected)return;
   const pages=Math.max(1,Math.ceil(data.count/25));
   if(page>pages){page=pages;return refresh();}
   const rows=data.rows.map((row,index)=>`<tr><td>${esc(row.external_ref||'—')}</td>
    <td>${row.debtor_id?`<button type="button" data-title-debtor="${index}">${esc(row.debtor_name||debtors.get(row.debtor_id)||'Abrir ficha')}</button>`:'—'}</td>
    <td>${row.due_date?esc(String(row.due_date).slice(0,10).split('-').reverse().join('/')):'—'}</td>
    <td class="debt-value">${amount(row.original_amount)}</td><td class="debt-value">${amount(row.current_amount)}</td><td>${esc(row.app_status||'—')}</td></tr>`).join('');
   pane.innerHTML=`<div class="debt-summary"><span><strong>${esc(data.count)}</strong> título(s)</span><span>Saldo da consulta <strong>${amount(data.total)}</strong></span></div>
    <div class="table-wrap"><table aria-label="Títulos da carteira"><thead><tr><th>Título</th><th>Devedor</th><th>Vencimento</th><th class="debt-value">Valor original</th><th class="debt-value">Saldo atual</th><th>Situação</th></tr></thead>
    <tbody>${rows||'<tr><td colspan="6">Nenhum título encontrado.</td></tr>'}</tbody></table></div>
    <div class="debt-toolbar debt-pagination"><span>Página ${page} de ${pages}</span>
     <button type="button" data-wallet-page="-1" ${page<=1?'disabled':''}>Anterior</button>
     <button type="button" data-wallet-page="1" ${page>=pages?'disabled':''}>Próxima</button>
    </div>`;
   pane.querySelectorAll('[data-title-debtor]').forEach(button=>{
    button.onclick=()=>guard(()=>openWallet(id,data.rows[Number(button.dataset.titleDebtor)].debtor_id));
   });
   pane.querySelectorAll('[data-wallet-page]').forEach(button=>{
    button.onclick=()=>{page+=Number(button.dataset.walletPage);guard(refresh);};
   });
  }catch(error){
   if(current!==sequence||!pane.isConnected)return;
   pane.innerHTML='<p class="portfolio-feedback" role="alert">Não foi possível consultar a carteira. Clique em Atualizar carteira para tentar novamente.</p>';
   throw error;
  }finally{
   if(current===sequence)pane.removeAttribute('aria-busy');
  }
 };
 const resetSearch=()=>{
  page=1;
  search=null;
  guard(refresh);
 };
 select.onchange=resetSearch;
 clear.onclick=()=>{
  form.elements.reference.value='';
  form.elements.debtor.value='';
  resetSearch();
 };
 for(const field of [form.elements.debtor,form.elements.reference])field.oninput=resetSearch;
 form.onsubmit=event=>{
  event.preventDefault();
  const debtor=form.elements.debtor.value.trim();
  const process=form.elements.reference.value.trim();
  if(!debtor&&!process){resetSearch();form.elements.debtor.focus();return;}
  search={debtor,process};
  page=1;
  guard(refresh);
 };
 reload.onclick=()=>guard(refresh);
 form.querySelector('[data-open-wallet]').onclick=()=>guard(()=>openWallet(select.value));
 if(canImport)form.querySelector('[data-import-bordero]').onclick=()=>guard(()=>openBordero({api,guard,creditor_id:select.value,onImported:refresh}));
 if(creditorId&&creditors.some(row=>row.id===creditorId))select.value=creditorId;
 await refresh();
}
