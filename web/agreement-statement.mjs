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
export async function openAgreementStatement({api,modal,guard,profile,payment},id){
 const data=await api.agreementStatement(id),s=data.simulation,f=recoveredStatement(data);s.statement=f;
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
  <div class="toolbar"><button class="primary" type="submit">Confirmar baixa</button></div>
 </details>`:'';
 const html=`<section class="negotiation">
  <h3>Acordo · ${esc(s.reference)}</h3>
  <p>${esc(data.detail.debtor.name)} · ${esc(data.detail.creditor.name)}</p>
  <p>Valor acordado: <strong>${brl(s.total)}</strong> · Entrada acordada: ${brl(s.entry)} · Valor parcelado: ${brl(s.remaining)}</p>
  ${payment?'<div class="toolbar agreement-receipt-toolbar"><button type="button" class="primary" data-open-agreement-payment>Registrar pagamento</button></div>':''}
  ${receipt}
  <details class="collection-disclosure"><summary>Parcelas contratadas (${s.schedule.length})</summary>
   <div class="table-wrap"><table><thead><tr><th>Pagamento</th><th>Vencimento</th><th>Valor contratado</th></tr></thead><tbody>
    ${s.schedule.map(p=>`<tr><td>${esc(p.label)}</td><td>${esc(p.due_date)}</td><td>${brl(p.amount)}</td></tr>`).join('')}
   </tbody></table></div>
  </details>
  ${calculation}
  ${f&&canExportProposal(profile)?'<div class="toolbar"><button type="button" data-recorded-pdf>Baixar PDF</button><button type="button" data-recorded-xlsx>Baixar Excel</button></div>':''}
 </section>`;
 const dialog=modal('Demonstrativo do acordo gravado',html,payment?.save,{inlineSubmit:true,inlineErrors:true});
 dialog.classList.add('negotiation-dialog');
 if(payment){
  payment.bind(dialog);
  dialog.querySelector('[data-open-agreement-payment]').onclick=()=>{
   const receipt=dialog.querySelector('.agreement-receipt');
   receipt.open=true;
   receipt.querySelector('[name=amount]').focus();
  };
 }
 if(f&&canExportProposal(profile))for(const format of ['pdf','xlsx'])dialog.querySelector('[data-recorded-'+format+']').onclick=()=>guard(async()=>{const authorized=await authorizeProposalExport(api);const fresh=await api.agreementStatement(id);fresh.simulation.statement=recoveredStatement(fresh);if(!fresh.simulation.statement)throw Error('Memória financeira indisponível. Reabra o demonstrativo.');downloadProposal(fresh.detail,fresh.quote,fresh.simulation,format,authorized);});
 return dialog;
}
