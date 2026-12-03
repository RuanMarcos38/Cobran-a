import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()); });
  page.on('pageerror', error => (errors.push(error.message), console.error(error.message)));
  await page.addInitScript(() => sessionStorage.setItem('cobranca_session', JSON.stringify({ access_token: 'fixture', expires_at: Date.now() / 1000 + 3600, user: { email: 'qa@example.invalid' } })));
  const profile = { role: 'admin', name: 'Operador', tenant_name: 'R&R' };
  const creditor = { id: 'creditor', name: 'Credor de teste' };
  const debtor = { id: 'debtor', creditor_id: creditor.id, name: 'Devedor de teste' };
  const base = { creditor_id: creditor.id, debtor_id: debtor.id, current_amount: 100 };
  const open = { ...base, id: 'open', external_ref: 'QA-01', app_status: 'Novo' };
  const formalized = { ...base, id: 'formalized', external_ref: 'QA-02', app_status: 'Acordo formalizado' };
  const second = { ...formalized, id: 'formalized-2', external_ref: 'QA-03' };
  const payments = [];
  const creditorsSaved = [];
  await page.route('**/config', route => route.fulfill({ json: { url: 'http://127.0.0.1:8765', key: 'fixture' } }));
  await page.route('**/rest/v1/rpc/**', route => {
    if (route.request().url().endsWith('/cobranca_agreement_statement')) return route.fulfill({ json: {
      components_missing: true, quote: {}, status: 'active',
      detail: { creditor, debtor }, simulation: { reference: 'AC-QA', total: 100, schedule: [] },
    } });
    if (route.request().url().endsWith('/cobranca_debtor_context')) return route.fulfill({ json: {
      selection_count: 1, debtor_count: 1, debtor: { ...debtor, document: '000.000.000-00', phone: '47900000000' },
    } });
    const { action, payload } = route.request().postDataJSON();
    if (action === 'processes' && payload?.filters?.status === 'Acordo formalizado') return route.fulfill({ json: { rows: [formalized, second], count: 2 } });
    if (action === 'payment') payments.push(payload);
    if (action === 'save') creditorsSaved.push(payload);
    const fixtures = {
      profile, lookups: { debtors: [debtor], creditors: [creditor] },
      processes: { rows: [open, formalized], count: 2 },
      list: { rows: [], count: 0, total: null },
      detail: { process: formalized, agreements: [{ id: 'agreement', total_amount: 100, installments: 1, status: 'active' }], installments: [], documents: [], history: [] },
      debtor_contact_events: { debtor_contacts: { rows: [], attempts: 0, effective: 0 } },
    };
    return route.fulfill({ json: fixtures[action] ?? {} });
  });
  for (const width of [1366, 390]) {
    await page.setViewportSize({ width, height: 820 });
    await page.goto('http://127.0.0.1:8765/?viewport=' + width + '#/Processo/Cobran%C3%A7a');
    await page.getByRole('heading', { name: 'Devedores', exact: true }).waitFor().catch(async error => {
      console.error((await page.locator('body').innerText()).slice(0, 1500));
      throw error;
    });
    const modules = page.getByRole('navigation', { name: 'Módulos', exact: true });
    if (width > 768) {
      const dashboard = await modules.getByRole('button', { name: 'Painéis e relatórios' }).boundingBox();
      const collection = await modules.getByRole('button', { name: 'Cobranças', exact: true }).boundingBox();
      assert.equal(dashboard.y, collection.y);
      assert.ok(dashboard.x < collection.x);
      await page.getByRole('button', { name: 'Recolher faixa de módulos' }).click();
      await modules.waitFor({ state: 'hidden' });
      await page.getByRole('button', { name: 'Abrir faixa de módulos' }).click();
      await modules.waitFor();
      const shortcut=modules.getByRole('link', { name: 'Acordos gerados', exact: true });
      assert.equal(await shortcut.evaluate(link=>getComputedStyle(link).color), 'rgb(25, 58, 82)');
      const selected=modules.getByRole('link', { name: 'Cobranças e acordos', exact: true });
      const shortcutBox=await shortcut.boundingBox(), selectedBox=await selected.boundingBox();
      assert.equal(shortcutBox.y, selectedBox.y);
      const mainIcon=selected.locator('svg.ribbon-symbol');
      const secondaryIcon=shortcut.locator('svg.ribbon-symbol');
      assert.equal(Math.round((await mainIcon.boundingBox()).width),32);
      assert.equal(Math.round((await secondaryIcon.boundingBox()).width),19);
      assert.notEqual(await mainIcon.locator('path').getAttribute('d'),await secondaryIcon.locator('path').getAttribute('d'));
      assert.ok(shortcutBox.x>selectedBox.x);
      await page.getByRole('button', {name:'Usar tema escuro'}).click();
      assert.equal(await shortcut.evaluate(link=>getComputedStyle(link).color), 'rgb(220, 234, 243)');
      await page.getByRole('button', {name:'Usar tema claro'}).click();
    } else {
      await page.getByRole('button', { name: 'Abrir menu lateral' }).click();
      await modules.waitFor();
      await page.getByRole('button', { name: 'Fechar navegação' }).filter({ visible: true }).first().click();
      await modules.waitFor({ state: 'hidden' });
    }
    await page.getByRole('button', { name: 'Acordos gerados', exact: true }).click();
    await page.getByRole('heading', { name: 'Títulos vinculados a acordos' }).waitFor();
    const group = page.locator('.collection-agreement-panel');
    assert.equal(await group.count(), 1);
    await group.locator('summary').click();
    const title = page.getByRole('row').filter({ hasText: 'QA-02' });
    await title.getByRole('button', { name: 'Ver acordo', exact: true }).click();
    const payment = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Demonstrativo do acordo gravado' }) });
    await payment.getByText('Dar baixa no pagamento · QA-02', { exact: true }).click();
    assert.equal(await payment.getByText('Parcelas contratadas (0)', { exact: true }).isVisible(), true);
    const previousPayments = payments.length;
    await payment.getByLabel('Valor recebido').fill('10.50');
    await payment.getByLabel('Referência única da transação').fill('QA-' + width);
    await payment.getByRole('textbox', { name: 'Data do recebimento', exact: true }).fill('01/12/2026');
    await payment.getByLabel('Descrição / comprovação').fill('Comprovante simulado');
    await payment.getByRole('button', { name: 'Registrar pagamento', exact: true }).click();
    await payment.waitFor({ state: 'hidden' });
    assert.equal(payments.length, previousPayments + 1);
    assert.equal(payments.at(-1).id, 'formalized');
    assert.equal(Number(payments.at(-1).amount), 10.5);
    assert.equal(payments.at(-1).paid_date, '2026-12-01');
    await page.locator('.collection-agreement-panel:not([open]) summary').click();
    await title.getByRole('button', { name: 'Ver acordo', exact: true }).click();
    await page.getByRole('heading', { name: 'Demonstrativo do acordo gravado' }).waitFor();
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await page.goto('http://127.0.0.1:8765/?title=' + width + '#/Processo/Cobran%C3%A7a');
    const search = page.getByRole('searchbox', { name: 'Buscar devedor ou credor' });
    await page.getByRole('searchbox', { name: 'Pesquisa global', exact: true }).fill('inexistente');
    await page.getByRole('button', {name:'Pesquisar',exact:true}).click();
    await page.getByText('Nenhum devedor encontrado.').waitFor();
    assert.equal(await search.inputValue(),'inexistente');
    await search.fill('inexistente');
    await page.getByText('Nenhum devedor encontrado.').waitFor();
    await search.fill('Credor de teste');
    await page.getByRole('button', { name: 'Devedor de teste' }).click();
    await page.getByRole('toolbar', { name: 'Ações da cobrança' }).getByRole('button', { name: 'Imprimir', exact: true }).waitFor();
    await page.keyboard.press('F6');
    await page.getByRole('heading', { name: 'Cadastro do devedor' }).waitFor();
    await page.getByText('000.000.000-00', { exact: true }).waitFor();
    await page.keyboard.press('F8');
    await page.getByText('Nenhum contato registrado.').waitFor();
    await page.getByRole('button', { name: 'Abrir carteira do credor' }).click();
    const wallet = page.getByRole('combobox', { name: 'Carteira do credor' });
    await page.getByRole('button', { name: 'Consultar processos desta carteira' }).waitFor();
    assert.equal(await wallet.inputValue(), creditor.id);
    await page.getByRole('row').filter({ hasText: 'QA-02' }).getByRole('button', { name: 'Devedor de teste' }).click();
    await page.getByRole('heading', { name: 'Devedor de teste', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Selecionar para negociar' }).click();
    await page.getByText('1 título(s) selecionado(s)', { exact: true }).waitFor();
    assert.equal(await page.getByRole('checkbox', { name: 'Selecionar QA-02' }).isChecked(), false);
    await page.getByRole('button', { name: 'Ver acordo', exact: true }).click();
    await page.getByRole('button', { name: 'Demonstrativo do acordo agreement' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Acordos', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('heading', { name: 'Acordos e parcelas · QA-02' }).waitFor();
    await page.keyboard.press('F9');
    await page.getByText('Nenhum documento anexado.').waitFor();
    await page.getByRole('button', { name: 'Acordos', exact: true }).click();
    await page.screenshot({ path: 'layout-' + width + '.png' });
    await page.goto('http://127.0.0.1:8765/?creditor=' + width + '#/Cadastro/Credores%20%2F%20Clientes');
    await page.getByRole('button', { name: 'Incluir', exact: true }).click();
    const editor=page.getByRole('dialog');
    await editor.getByLabel('Nome / Razão social').fill('Credor novo');
    await editor.getByLabel('CPF/CNPJ').fill('12345678000195');
    await editor.getByRole('button', { name: 'Configuração de cálculo' }).click();
    await editor.getByLabel('Juros por período do contrato (%)').fill('1.25');
    await editor.getByRole('button', { name: 'Informações adicionais' }).click();
    await editor.getByLabel('Observações').fill('Nota de teste');
    await editor.getByRole('button', { name: 'Salvar', exact: true }).click();
    await editor.waitFor({ state: 'hidden' });
    assert.equal(creditorsSaved.at(-1).entity, 'creditors');
    assert.equal(creditorsSaved.at(-1).name, 'Credor novo');
    assert.equal(creditorsSaved.at(-1).default_interest, '1.25');
    assert.equal(creditorsSaved.at(-1).notes, 'Nota de teste');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
