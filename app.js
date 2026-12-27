import { SAMPLE } from './sample.js';
import { parseStatement, mask } from './statement.js';
import { runAgent, newCase, CHECK_TOOLS, REPLY_TOOLS, CHECK_PROMPT, REPLY_PROMPT } from './agent.js';
import { addDays, SOURCE } from './rules.js';
import { makeCaller, direct } from './gemini.js';

const $ = (id) => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const rupees = (n) => '₹' + n.toLocaleString('en-IN');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
const DEMO_REPLY = 'Dear customer, the amount was reversed to your account and the ticket is closed. No further compensation is applicable.';

let proxy = false, saved = null, state = null, results = new Map(), busy = false, replaying = false;

const isSample = () => $('csv').value.trim() === SAMPLE.trim();
const liveReady = () => proxy || $('key').value.trim();
function mode() {
  const live = liveReady();
  $('sampleTag').hidden = !isSample();
  $('go').textContent = live ? 'Check this statement' : saved && isSample() ? 'Watch a saved run' : 'Check this statement';
  $('go').disabled = busy || (!live && !(saved && isSample()));
  $('mode').textContent = live ? 'Live: a Gemini model will work through the statement.'
    : isSample() ? (saved ? `No key needed: this replays a real run of the agent on the sample, recorded ${saved.recordedOn}.` : 'Add a key below to run the agent.')
    : 'Your own statement needs a live run. Add a key below.';
}

function caller() {
  const send = proxy
    ? (model, body) => fetch(`api/model/${model}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    : direct($('key').value.trim());
  return makeCaller(send, () => log('The model is busy. Waiting, then trying again.'));
}

const log = (line) => { $('log').hidden = false; $('trace').append(el('li', line)); };

function showRows(rows) {
  const body = $('rows').querySelector('tbody'); body.replaceChildren();
  for (const r of rows) {
    const tr = el('tr'); tr.id = 'row' + r.row;
    const d = new Date(r.date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    tr.append(el('td', d), el('td', r.text), el('td', r.debit ? '−' + rupees(r.debit) : '+' + rupees(r.credit)));
    body.append(tr);
  }
  $('csv').hidden = true; $('rows').hidden = false; $('edit').hidden = false;
}

function mark(rowNo, cls) { if (rowNo) $('row' + rowNo)?.classList.add(cls); }

function showCase(r) {
  results.set(r.debitRow, r);
  const late = r.amountStillDue > 0;
  const card = el('div', null, late ? 'case late' : 'case'); card.id = 'case' + r.debitRow;
  const headline = late ? `${r.reversedOn ? `Reversed ${r.daysLate} day${r.daysLate > 1 ? 's' : ''} late` : `Not reversed, ${r.daysLate} days late`}. ${rupees(r.amountStillDue)} may be due.`
    : r.alreadyPaid ? `Late, but ${rupees(r.alreadyReceived)} compensation already arrived.` : 'Reversed in time. Nothing due.';
  card.append(el('b', headline), el('p', `${rupees(r.amount)} · ${r.description}`),
    el('p', `${r.label}: limit ${r.limit}, due back by ${r.deadline}${r.reversedOn ? `, came back ${r.reversedOn}` : ''}.`));
  if (r.why) card.append(el('p', 'Agent: ' + r.why, 'note'));
  if (late && r.caveat) card.append(el('p', r.caveat, 'note'));
  $('case' + r.debitRow) ? $('case' + r.debitRow).replaceWith(card) : $('cases').append(card);
  for (const n of [r.debitRow, r.reversalRow, ...r.compensationRows]) mark(n, late ? 'late' : 'fine');
  $('totalBox').hidden = false;
  $('total').textContent = rupees([...results.values()].reduce((s, x) => s + x.amountStillDue, 0));
}

const SAY = {
  list_transactions: () => 'Reading the statement',
  find_same_amount_credits: () => 'Looking for money that came back',
  ask_user: () => 'Asking you a question',
  check_payment: (a) => `Checking the payment on line ${a.debit_row} against the RBI time limit`,
  draft_complaint: () => 'Writing the complaint',
  next_step: (a) => `Reading the reply: ${String(a.reply_kind).replaceAll('_', ' ')}`,
  save_follow_up: () => 'Writing your follow-up',
};

function onEvent(e) {
  if (e.kind === 'call') {
    $('empty').textContent = (SAY[e.name]?.(e.args) || e.name) + '…';
    log(`${e.name}(${e.name === 'save_follow_up' ? '…' : Object.entries(e.args).filter(([k]) => k !== 'why').map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ')})`);
  }
  if (e.kind === 'result') {
    const r = e.result;
    if (r.error) return log('→ refused by the code: ' + r.error);
    if (e.name === 'check_payment') showCase(r);
    if (e.name === 'draft_complaint' && r.drafted) { $('letter').textContent = r.complaint; $('letterBox').hidden = false; }
    if (e.name === 'next_step') { $('next').replaceChildren(el('h3', 'Next step'), el('p', r.step)); $('next').hidden = false; }
    if (e.name === 'save_follow_up') $('next').append(el('p', 'To: ' + e.args.to, 'note'), el('pre', e.args.message));
  }
  if (e.kind === 'answer') {
    $('empty').textContent = 'Done.';
    if (state.phase === 'reply') { if (e.text) $('next').append(el('p', e.text, 'say')); }
    else { $('answer').textContent = e.text; $('answer').hidden = !e.text; }
  }
}

function ask(question, options, preset) {
  const box = $('ask');
  box.replaceChildren(el('p', question));
  const row = el('div', null, 'actions'); box.append(row); box.hidden = false;
  box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return new Promise((done) => {
    for (const o of options.length ? options : ['Yes', 'No']) {
      const b = el('button', o);
      if (preset != null) { b.disabled = true; if (o === preset) b.className = 'primary'; }
      else b.onclick = () => { box.hidden = true; done(o); };
      row.append(b);
    }
    if (preset != null) { box.append(el('p', `Saved run: the answer given was "${preset}".`, 'note')); sleep(3200).then(() => { box.hidden = true; done(preset); }); }
  });
}

async function replay(events) {
  for (const e of events) {
    onEvent(e);
    if (e.kind === 'call' && e.name === 'ask_user') await ask(e.args.question, e.args.options || [], events.find((x) => x.kind === 'result' && x.name === 'ask_user').result.answer);
    await sleep(e.kind === 'call' ? 700 : 450);
  }
}

async function guard(work) {
  busy = true; mode(); $('replyGo').disabled = true; $('error').hidden = true;
  try { await work(); }
  catch (err) { $('error').textContent = err.message; $('error').hidden = false; $('empty').textContent = 'Stopped.'; }
  busy = false; mode(); $('replyGo').disabled = false;
}

$('go').onclick = () => guard(async () => {
  const rows = parseStatement($('csv').value);
  results = new Map(); state = newCase(rows, today); replaying = !liveReady();
  for (const id of ['cases', 'trace']) $(id).replaceChildren();
  for (const id of ['totalBox', 'ask', 'answer', 'letterBox', 'next', 'log']) $(id).hidden = true;
  showRows(rows);
  $('empty').textContent = 'Starting…';
  $('runTag').hidden = false;
  $('runTag').textContent = replaying ? `Saved run · ${saved.model}` : 'Live';
  $('reply').value = isSample() ? DEMO_REPLY : '';
  $('reply').readOnly = replaying;
  if (replaying) { state.today = saved.today; return replay(saved.check); }
  const call = caller();
  await runAgent({ state, system: CHECK_PROMPT, declarations: CHECK_TOOLS, userText: `Today is ${today}. Check my statement.`, callModel: call, ask, onEvent });
  $('runTag').textContent = 'Live · ' + call.model;
});

$('replyGo').onclick = () => guard(async () => {
  const text = $('reply').value.trim();
  if (!text) throw new Error("Paste the bank's reply first.");
  state.phase = 'reply'; $('next').replaceChildren(); $('empty').textContent = 'Reading the reply…';
  if (replaying) return replay(saved.reply);
  await runAgent({ state, system: REPLY_PROMPT, declarations: REPLY_TOOLS, callModel: caller(), ask, onEvent,
    userText: `Today is ${today}. Checked facts: ${JSON.stringify([...results.values()].map(({ description, amount, amountStillDue, paidOn, deadline, reversedOn, daysLate, caveat }) => ({ description, amount, amountStillDue, paidOn, deadline, reversedOn, daysLate, caveat })))}. Rule: ${SOURCE.name}.\nBank's reply:\n"""${mask(text)}"""` });
});

$('edit').onclick = () => { $('csv').hidden = false; $('rows').hidden = true; $('edit').hidden = true; };
$('csv').oninput = mode;
$('key').oninput = mode;
$('file').onchange = async (e) => { const f = e.target.files[0]; if (f) { $('csv').value = await f.text(); $('edit').onclick(); mode(); } };
$('copy').onclick = async () => { await navigator.clipboard.writeText($('letter').textContent); $('copy').textContent = 'Copied'; };
$('cal').onclick = () => {
  const d = addDays(state.today, 30).replaceAll('-', '');
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Owed//EN', 'BEGIN:VEVENT', `UID:owed-${d}@owed`, `DTSTAMP:${state.today.replaceAll('-', '')}T000000Z`,
    `DTSTART;VALUE=DATE:${d}`, 'SUMMARY:Owed: no reply from the bank? File with the RBI Ombudsman', 'DESCRIPTION:30 days since your complaint. https://cms.rbi.org.in', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const a = el('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'owed-follow-up.ics'; a.click();
};

$('csv').value = SAMPLE;
proxy = await fetch('api/status').then((r) => r.ok ? r.json() : {}).then((j) => Boolean(j.proxy)).catch(() => false);
saved = await fetch('recorded-run.json').then((r) => r.ok ? r.json() : null).catch(() => null);
$('keyBox').hidden = proxy;
mode();
