// Runs the agent for real on the sample and saves every step, so visitors without a key can watch it.
import { writeFileSync } from 'node:fs';
import { runAgent, newCase, total, CHECK_TOOLS, REPLY_TOOLS, CHECK_PROMPT, REPLY_PROMPT } from './agent.js';
import { parseStatement, mask } from './statement.js';
import { SAMPLE } from './sample.js';
import { SOURCE } from './rules.js';
import { makeCaller, direct } from './gemini.js';
import { key } from './dev.mjs';

if (!key()) { console.error('No GEMINI_API_KEY in .env'); process.exit(1); }
const now = new Date(Date.now() + 5.5 * 3600e3), today = now.toISOString().slice(0, 10);
const call = makeCaller(direct(key()), () => console.log('busy, waiting'));
const state = newCase(parseStatement(SAMPLE), today);
const check = [], reply = [];
const keep = (list) => (e) => { list.push(e); console.log(e.kind, e.name || '', e.kind === 'answer' ? e.text : JSON.stringify(e.args || {}).slice(0, 160), e.result?.error ? 'ERROR ' + e.result.error : ''); };
const ask = async (q, options) => { console.log('ASK:', q, options); return options.find((o) => /person|individual|friend/i.test(o)) || options[0]; };
await runAgent({ state, system: CHECK_PROMPT, declarations: CHECK_TOOLS, userText: `Today is ${today}. Check my statement.`, callModel: call, ask, onEvent: keep(check) });
console.log('TOTAL', total(state), state.results.map((r) => `${r.debitRow}:${r.type}:${r.amountStillDue}`).join(' '));
const bank = 'Dear customer, the amount was reversed to your account and the ticket is closed. No further compensation is applicable.';
await runAgent({ state, system: REPLY_PROMPT, declarations: REPLY_TOOLS, callModel: call, ask, onEvent: keep(reply),
  userText: `Today is ${today}. Checked facts: ${JSON.stringify(state.results.map(({ description, amount, amountStillDue, paidOn, deadline, reversedOn, daysLate, caveat }) => ({ description, amount, amountStillDue, paidOn, deadline, reversedOn, daysLate, caveat })))}. Rule: ${SOURCE.name}.\nBank's reply:\n"""${mask(bank)}"""` });
writeFileSync('recorded-run.json', JSON.stringify({ model: call.model, recordedOn: today, today, check, reply }, null, 1));
console.log('saved recorded-run.json with', call.model);
