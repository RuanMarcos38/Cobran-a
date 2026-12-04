import {brl} from './money.mjs';
import {financialStatement,statementNote} from './negotiation-statement.mjs';
import {authorizeProposalExport,canExportProposal,downloadProposal} from './proposal-export.mjs';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function recoveredStatement(data){
 if(data.components_missing)return null;
 const f=financialStatement(data.quote,data.simulation);
 if(data.original_missing){f.contractUnavailable=true;f.note='Acordo histórico: a composição contratual anterior à redução das taxas não foi preservada. O comparativo utiliza exclusivamente a cotação gravada antes do desconto geral; reduções anteriores não são reconstruídas. O rateio por componente é apenas de apresentação.';}
 return f;
}
const cents=value=>Math.round(Number(value||0)*100);
function installmentsFor(record,id){
 return (record.installments||[]).filter(row=>row.agreement_id===id);
}
async function recordedInstallments(api,data,id,titleId){
 const ids=[...new Set([titleId,...(data.quote?.items||[]).map(item=>item.id)].filter(Boolean))];
 const payments=new Map();
 let unavailable=false;
 for(let offset=0;offset<ids.length;offset+=6){
  const batch=await Promise.allSettled(ids.slice(offset,offset+6).map(async processId=>{
   const record=await api.rpc('detail',{id:processId});
   if(processId===titleId)return installmentsFor(record,id);
   const grouped=(record.agreements||[]).find(agreement=>agreement.group_id===data.simulation.reference);
   if(grouped)return installmentsFor(record,grouped.id);
   for(const agreement of record.agreements||[]){
    const statement=await api.agreementStatement(agreement.id);
    if(statement.simulation.reference===data.simulation.reference)return installmentsFor(record,agreement.id);
   }
   throw Error('Título sem vínculo confirmado com o acordo.');
  }));
  for(const [index,item] of batch.entries()){
   if(item.status==='fulfilled'&&item.value.length)payments.set(ids[offset+index],item.value);
   else unavailable=true;
  }
 }
 return {payments,unavailable};
}
function installmentBalance(row){return Math.max(0,cents(row.amount)-cents(row.paid_amount));}
function firstPending(rows){
 return rows.filter(row=>installmentBalance(row)>0).sort((left,right)=>
  String(left.due_date).localeCompare(String(right.due_date))||Number(left.installment_number)-Number(right.installment_number))[0];
}
export async function openAgreementStatement({api,modal,guard,profile,payment,titleId,switchTitle},id){
 const data=await api.agreementStatement(id),s=data.simulation,f=recoveredStatement(data);s.statement=f;
 const {payments,unavailable}=await recordedInstallments(api,data,id,titleId);
 const next=payment&&firstPending(payments.get(payment.titleId)||[]);
 const recorded=[...payments.values()].flat();
 const titles=(data.quote?.items||[]).filter(item=>payments.get(item.id)?.some(row=>installmentBalance(row)>0));
 const switcher=switchTitle&&titles.some(item=>item.id!==titleId)?`<div class="toolbar">
  <label>Título para baixar <select data-agreement-title>${titles.map(item=>`<option value="${esc(item.id)}"${item.id===titleId?' selected':''}>${esc(item.reference)}</option>`).join('')}</select></label>
  <button type="button" data-switch-agreement-title>Carregar parcelas do título</button></div>`:'';
 const table=rows=>'<div class="table-wrap"><table><thead><tr><th>Composição</th><th>'+esc(f?.contractUnavailable?'Saldo registrado antes do desconto geral':'Dívida contratual registrada')+'</th><th>Acordo formalizado</th><th>Desconto</th></tr></thead><tbody>'+rows.map(r=>'<tr><th>'+esc(r.label)+'</th><td>'+brl(r.before)+'</td><td>'+brl(r.after)+'</td><td>'+brl(r.discount)+'</td></tr>').join('')+'</tbody></table></div>';
 const calculation=f?`<details class="collection-disclosure"><summary>Memória de cálculo e títulos vinculados</summary>
  ${table([...f.rows,{label:'Total',before:f.before,after:f.total,discount:f.discount}])}
  <p>Data-base registrada: ${esc(data.quote.as_of)} · Situação: ${esc(data.status)}</p>
  <p>${esc(f.note||statementNote)}</p>
  ${f.titles.map(t=>`<details><summary>${esc(t.reference)} · ${brl(t.total)}</summary>${table(t.rows)}</details>`).join('')}
 </details>`:'';
 const receipt=payment?`<details class="collection-disclosure agreement-receipt"><summary>Registrar pagamento · ${esc(payment.title)}</summary>
  <p>Saldo atual deste título: <strong>${brl(payment.balance)}</strong></p>
  ${payment.fields}
  <p data-payment-application role="status"></p><div class="toolbar"><button type="button" data-use-title-balance>Aplicar ao saldo do título</button></div>
  <div class="toolbar"><button class="primary" type="submit">Confirmar baixa</button></div>
 </details>`:'';
 const html=`<section class="negotiation">
  <h3>Acordo · ${esc(s.reference)}</h3>
  <p>${esc(data.detail.debtor.name)} · ${esc(data.detail.creditor.name)}</p>
  <p>Valor acordado: <strong>${brl(s.total)}</strong> · Entrada acordada: ${brl(s.entry)} · Valor parcelado: ${brl(s.remaining)}</p>
  ${payment?'<div class="toolbar agreement-receipt-toolbar"><button type="button" class="primary" data-open-agreement-payment>Registrar pagamento</button></div>':''}
  ${switcher}
  ${receipt}
  <details class="collection-disclosure" open><summary>Parcelas do acordo (${s.schedule.length})</summary>
   ${unavailable?'<p role="status">Saldo consolidado indisponível enquanto houver títulos sem consulta.</p>':
    `<p>Total baixado: <strong>${brl(recorded.reduce((sum,row)=>sum+cents(row.paid_amount),0)/100)}</strong> · Saldo das parcelas: <strong>${brl(recorded.reduce((sum,row)=>sum+installmentBalance(row),0)/100)}</strong></p>`}
   <div class="table-wrap"><table><thead><tr><th>Pagamento</th><th>Vencimento</th><th>Valor contratado</th><th>Valor pago</th><th>Em aberto</th><th>Situação</th>${payment?'<th>Ação</th>':''}</tr></thead><tbody>
    ${s.schedule.map(p=>{
     const number=Number(p.number);
     const parts=recorded.filter(row=>Number(row.installment_number)===number);
     const paid=parts.reduce((sum,row)=>sum+cents(row.paid_amount),0);
     const due=parts.reduce((sum,row)=>sum+installmentBalance(row),0);
     const verified=!unavailable&&parts.length>0;
     const action=next&&number===Number(next.installment_number)?'<button type="button" data-pay-installment>Baixar parcela</button>':'';
     const date=String(p.due_date||'').slice(0,10).split('-').reverse().join('/');
     return `<tr><td>${esc(p.label)}</td><td>${esc(date)}</td><td>${brl(p.amount)}</td>
      <td>${verified?brl(paid/100):'—'}</td><td>${verified?brl(due/100):'—'}</td>
      <td>${verified?(due===0?'Paga':paid>0?'Parcial':'Em aberto'):'Indisponível'}</td>${payment?`<td>${action}</td>`:''}</tr>`;
    }).join('')}
   </tbody></table></div>
   ${payment?'<p>As baixas seguem a ordem de vencimento do título selecionado. O botão da próxima parcela é liberado após a quitação da anterior.</p>':''}
  </details>
  ${calculation}
  ${f&&canExportProposal(profile)?'<div class="toolbar"><button type="button" data-recorded-pdf>Baixar PDF</button><button type="button" data-recorded-xlsx>Baixar Excel</button></div>':''}
 </section>`;
 let installmentSelected=false;
 const save=payment?async values=>{
  if(installmentSelected){
   const fresh=await api.rpc('detail',{id:payment.titleId});
   const pending=firstPending(installmentsFor(fresh,id));
   if(!pending||pending.id!==next.id||cents(values.amount)>installmentBalance(pending)){
    throw Error('O valor supera o saldo desta parcela ou a parcela mudou. Para um recebimento maior, clique em Aplicar ao saldo do título.');
   }
  }
  await payment.save(values);
 }:null;
 const dialog=modal('Demonstrativo do acordo gravado',html,save,{inlineSubmit:true,inlineErrors:true,afterSubmit:payment?.refresh});
 dialog.classList.add('negotiation-dialog');
 const switchButton=dialog.querySelector('[data-switch-agreement-title]');
 if(switchButton)switchButton.onclick=()=>guard(async()=>{
  const processId=dialog.querySelector('[data-agreement-title]').value;
  const agreementId=payments.get(processId)?.[0]?.agreement_id;
  if(agreementId)await switchTitle(processId,agreementId);
 });
 if(payment){
  payment.bind(dialog);
  const openPayment=(amount,selectInstallment=false)=>{
   installmentSelected=selectInstallment;
   const receipt=dialog.querySelector('.agreement-receipt');
   receipt.open=true;
   const field=receipt.querySelector('[name=amount]');
   field.value=amount;
   receipt.querySelector('[data-payment-application]').textContent=selectInstallment?'Baixa limitada ao saldo desta parcela.':'Baixa sobre o saldo do título, em ordem de vencimento.';
   const feedback=dialog.querySelector('[data-modal-error]');
   if(feedback){feedback.hidden=true;feedback.textContent='';}
   field.focus();
  };
  dialog.querySelector('[data-open-agreement-payment]').onclick=()=>openPayment('');
  dialog.querySelector('[data-use-title-balance]').onclick=()=>openPayment(dialog.querySelector('[name=amount]').value);
  const parcelButton=dialog.querySelector('[data-pay-installment]');
  if(parcelButton)parcelButton.onclick=()=>openPayment((installmentBalance(next)/100).toFixed(2),true);
 }
 if(f&&canExportProposal(profile))for(const format of ['pdf','xlsx'])dialog.querySelector('[data-recorded-'+format+']').onclick=()=>guard(async()=>{const authorized=await authorizeProposalExport(api);const fresh=await api.agreementStatement(id);fresh.simulation.statement=recoveredStatement(fresh);if(!fresh.simulation.statement)throw Error('Memória financeira indisponível. Reabra o demonstrativo.');downloadProposal(fresh.detail,fresh.quote,fresh.simulation,format,authorized);});
 return dialog;
}
