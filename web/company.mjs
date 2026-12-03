const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const companyFields=[['name','Nome / Razão social','text',true],['trade_name','Nome fantasia'],['document','CPF/CNPJ','text',true],['state_registration','Inscrição estadual'],['email','E-mail','email'],['phone','Telefone','tel'],['contact_name','Nome do contato'],['contact_role','Cargo do contato'],['address','Endereço'],['zip_code','CEP'],['city','Cidade/UF'],['business_area','Ramo de atividade'],['website','Site','url'],['group','Grupo econômico'],['bank','Informações bancárias'],['default_interest','Juros por período do contrato (%)','number'],['default_fine','Multa única (%)','number'],['grace_days','Carência em dias','number'],['fee_percent','Honorários contratuais (%)','number']];
function companyInputs(record,fields){return fields.map(([k,l,t='text',required=false])=>`<label>${esc(l)}<input name="${k}" type="${t}" value="${esc(record[k]??(!record.id&&k==='default_interest'?'1':!record.id&&k==='default_fine'?'2':t==='number'?'0':''))}" ${required?'required':''} ${t==='number'?`min="0" step="${k==='grace_days'?'1':'0.01'}" ${k==='grace_days'?'max="3650"':''}`:''} maxlength="1000"></label>`).join('');}
function calculationFields(record){return `<label>Base dos honorários<select name="fee_basis"><option value="principal" ${record.fee_basis!=='updated'?'selected':''}>Principal em atraso</option><option value="updated" ${record.fee_basis==='updated'?'selected':''}>Saldo com juros e multa</option></select></label><label>Juros previstos no contrato<select name="financial_mode">${[['none','Sem juros'],['monthly','Juros simples mensais — proporcional por dia / 30'],['daily','Juros simples diários']].map(([id,label])=>`<option value="${id}" ${(record.financial_mode||(record.id?'none':'monthly'))===id?'selected':''}>${label}</option>`).join('')}</select></label><fieldset class="creditor-fee-schedule"><legend>Honorários do devedor por idade do atraso</legend><label>Modelo de honorários<select name="fee_schedule_mode"><option value="fixed" ${record.fee_schedule_mode!=='age'?'selected':''}>Percentual fixo acima</option><option value="age" ${record.fee_schedule_mode==='age'?'selected':''}>Faixas pelo atraso na negociação</option></select></label>${[['fee_age_rate_1','1 a 60 dias',8],['fee_age_rate_2','61 a 180 dias',9],['fee_age_rate_3','181 a 365 dias',10],['fee_age_rate_4','366 a 730 dias',12],['fee_age_rate_over','Acima de 730 dias — definir no contrato','']].map(([k,label,value])=>`<label>${label} (%)<input name="${k}" type="number" min="0" max="100" step="0.01" value="${esc(record[k]??value)}"></label>`).join('')}<p>As faixas usam o atraso total desde o vencimento original até a negociação, sem descontar a carência. O percentual da faixa incide uma única vez na base dos honorários escolhida. Após a carência, continuam incidindo os juros proporcionais e a multa única. Acima de 730 dias, a formalização exige um percentual configurado.</p></fieldset><p class="contract-period-help">Encargos do devedor: a taxa acima corresponde ao período escolhido. Juros mensais são calculados por dia, dividindo a taxa por 30; juros diários usam a taxa a cada dia. A carência é contada após o vencimento. A multa é única, após a carência. Honorários usam o percentual e a base selecionados. Comissão escalonada da assessoria é configurada nos contratos de honorários.</p>`;}
export function companyForm(record={},options={}){
 const financial=new Set(['default_interest','default_fine','grace_days','fee_percent']);
 const additional=new Set(['business_area','website','group','bank']);
 const panels=[
  ['cadastro','Dados cadastrais',companyInputs(record,companyFields.filter(([name])=>!financial.has(name)&&!additional.has(name)))+(options.status||'')],
  ['calculo','Configuração de cálculo',companyInputs(record,companyFields.filter(([name])=>financial.has(name)))+calculationFields(record)],
  ['adicionais','Informações adicionais',companyInputs(record,companyFields.filter(([name])=>additional.has(name)))+(options.notes||'')]
 ];
 return `<section class="creditor-workspace">
  <nav class="collection-navigation creditor-tabs" aria-label="Seções do credor">${panels.map(([id,label],index)=>`<button type="button" data-creditor-tab="${id}" aria-pressed="${index===0}">${label}</button>`).join('')}</nav>
  ${panels.map(([id,label,fields],index)=>`<section class="creditor-form-panel" data-creditor-panel="${id}" aria-label="${label}" ${index?'hidden':''}>${fields}</section>`).join('')}
 </section>`;
}
export function bindCreditorForm(dialog){
 const tabs=[...dialog.querySelectorAll('[data-creditor-tab]')];
 const panels=[...dialog.querySelectorAll('[data-creditor-panel]')];
 const show=id=>{
  for(const tab of tabs)tab.setAttribute('aria-pressed',String(tab.dataset.creditorTab===id));
  for(const panel of panels)panel.hidden=panel.dataset.creditorPanel!==id;
 };
 for(const tab of tabs)tab.onclick=()=>show(tab.dataset.creditorTab);
 let invalidFieldSeen=false;
 dialog.querySelector('form').addEventListener('invalid',event=>{
  if(invalidFieldSeen)return;
  invalidFieldSeen=true;
  queueMicrotask(()=>{invalidFieldSeen=false;});
  const panel=event.target.closest('[data-creditor-panel]');
  if(panel?.hidden)show(panel.dataset.creditorPanel);
 },true);
 return show;
}
export function fillCompany(form,record,onlyEmpty=true){for(const [key,value] of Object.entries(record||{})){const el=form.elements.namedItem(key);if(el&&typeof value!=='object'&&(!onlyEmpty||!el.value||el.value==='0'||el.value==='none'))el.value=value??'';}}
export function companyAutocomplete(dialog,lookup,notify){const field=dialog.querySelector('[name=document]');if(!field)return;let seq=0;field.addEventListener('blur',async()=>{const n=++seq,document=field.value;if(document.replace(/\D/g,'').length<5)return;try{const result=await lookup(document);if(n!==seq||!dialog.open||field.value!==document)return;if(result.record&&Object.keys(result.record).length){fillCompany(dialog.querySelector('form'),result.record,true);notify(result.existing?'Dados do cadastro existente sugeridos. Confira antes de salvar.':'Dados do prospecto preenchidos. Confira antes de salvar.');}}catch(error){notify(error.message);}});}
let draft=null;
export function setCompanyDraft(record){draft=record;}
export function consumeCompanyDraft(){const result=draft;draft=null;return result;}

export function validateCreditorCharges(values){if(values.fee_schedule_mode!=='age')return;for(const key of ['fee_age_rate_1','fee_age_rate_2','fee_age_rate_3','fee_age_rate_4'])if(String(values[key]??'').trim()===''||!Number.isFinite(Number(values[key]))||Number(values[key])<0||Number(values[key])>100)throw Error('Informe de 0 a 100% nas quatro faixas de honorários.');const over=String(values.fee_age_rate_over??'').trim();if(over!==''&&(!Number.isFinite(Number(over))||Number(over)<0||Number(over)>100))throw Error('Percentual acima de 730 dias inválido.');}
