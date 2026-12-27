import test from 'node:test';
import assert from 'node:assert/strict';
import { assess } from '../rules.js';
import { parseStatement, mask } from '../statement.js';
import { SAMPLE } from '../sample.js';
import { tools, newCase, total, runAgent, CHECK_TOOLS } from '../agent.js';

const today = '2026-12-27';
const rows = parseStatement(SAMPLE);
const row = (re) => rows.find((r) => re.test(r.text)).row;

test('a reversal on the last allowed day is on time', () => {
  assert.equal(assess({ type: 'upi_merchant', paidOn: '2026-11-05', reversedOn: '2026-11-10', today }).amountDue, 0);
  assert.equal(assess({ type: 'upi_merchant', paidOn: '2026-11-05', reversedOn: '2026-11-11', today }).amountDue, 100);
});
test('17 days late is 1,700 rupees', () => {
  assert.equal(assess({ type: 'upi_merchant', paidOn: '2026-11-05', reversedOn: '2026-11-27', today }).amountDue, 1700);
});
test('money not yet returned keeps counting', () => {
  const r = assess({ type: 'card_shop', paidOn: '2026-12-01', today });
  assert.equal(r.amountDue, 2100); assert.equal(r.running, true);
});
test('bad input is refused', () => {
  assert.throws(() => assess({ type: 'cheque', paidOn: today, today }));
  assert.throws(() => assess({ type: 'atm', paidOn: today, reversedOn: '2026-01-01', today }));
  assert.throws(() => parseStatement('hello'));
});
test('long numbers are masked before leaving the browser', () => assert.equal(mask('UPI/630900445566/x'), 'UPI/••5566/x'));
test('a separate compensation credit is found, so it is not claimed again', () => {
  const c = newCase(rows, today);
  const r = tools.check_payment(c, { debit_row: row(/P2A\/630600112233/), reversal_row: row(/REV\/630600112233/), type: 'upi_person', why: 't' });
  assert.equal(r.amountDue, 400); assert.equal(r.alreadyPaid, true); assert.equal(total(c), 0);
});
test('one reversal cannot settle two debits, and amounts must match', () => {
  const c = newCase(rows, today);
  assert.ok(tools.check_payment(c, { debit_row: row(/HOSTEL/), reversal_row: row(/REV\/630600112233/), type: 'upi_merchant', why: 't' }).error);
});
test('a follow-up with an amount nobody calculated is rejected', () => {
  const c = newCase(rows, today);
  tools.check_payment(c, { debit_row: row(/SKYLINE/), reversal_row: row(/REV\/630900445566/), type: 'upi_merchant', why: 't' });
  assert.ok(tools.save_follow_up(c, { to: 'bank', message: 'Pay Rs. 9,999' }).error);
  assert.ok(tools.save_follow_up(c, { to: 'bank', message: 'Pay 900 rupees' }).error);
  assert.ok(tools.save_follow_up(c, { to: 'bank', message: 'Please look again.' }).error);
  assert.ok(tools.save_follow_up(c, { to: 'bank', message: 'Pay ₹1,700 within 7 days' }).error);
  assert.ok(tools.save_follow_up(c, { to: 'bank', message: 'Pay ₹1,700' }).saved);
});
test('the loop runs tools, asks the user, and stops on words', async () => {
  const c = newCase(rows, today), seen = [];
  const script = [
    { functionCall: { name: 'ask_user', args: { question: 'Person or shop?', options: ['Person', 'Shop'] } } },
    { functionCall: { name: 'check_payment', args: { debit_row: row(/RAMESH/), reversal_row: row(/REV 632400271828/), type: 'upi_person', why: 'x' } } },
    { functionCall: { name: 'draft_complaint', args: {} } },
    { text: 'Done.' },
  ];
  const out = await runAgent({ state: c, system: 's', declarations: CHECK_TOOLS, userText: 'go',
    callModel: async () => ({ candidates: [{ content: { role: 'model', parts: [script.shift()] } }] }),
    ask: async () => 'Person', onEvent: (e) => seen.push(e.kind) });
  assert.equal(out, 'Done.'); assert.equal(total(c), 500); assert.match(c.complaint, /₹500/);
  assert.equal(seen.filter((k) => k === 'call').length, 3);
});
test('a shop return is not claimed, and an unreversed debit needs the statement to say it failed', () => {
  const c = newCase(rows, today);
  const d = row(/P2M\/631300778899/);
  assert.ok(tools.check_payment(c, { debit_row: d, reversal_row: row(/RETURNED/), type: 'upi_merchant', why: 't' }).error);
  assert.ok(tools.check_payment(c, { debit_row: d, reversal_row: 0, type: 'upi_merchant', why: 't' }).error);
  assert.equal(total(c), 0);
});
