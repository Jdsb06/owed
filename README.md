# Owed

A failed UPI, IMPS, ATM or card payment usually comes back. When it comes back **late**, RBI's rules put a price on the delay: ₹100 a day. Owed is an AI agent that reads a bank statement, finds those late reversals, and prepares the complaint.

**Live:** https://jdsb06.github.io/owed/ (the sample replays a real agent run with no key; add your own Gemini key to run it on a statement)

**Demo video (1:42):** https://youtu.be/pozEHRX7gF8

Built for the AI Agent Hackathon 2026 (Cosmicraft Labs).

## The problem

The reversal looks like the end of the story, so there is little reason to check the dates. The compensation rule is in a circular from 2019 ([DPSS.CO.PD No.629/02.01.014/2019-20](https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=11693&Mode=0)). We searched and found guides to the rule, but no tool that reads a statement and applies it.

## What the agent does

It runs a tool-calling loop: the model picks a tool, code runs it, the model reads the result and picks again.

| Tool | What happens |
|---|---|
| `list_transactions` | Reads the statement |
| `find_same_amount_credits` | Finds credits that might be reversals |
| `ask_user` | Stops and asks when the statement cannot settle something, such as person or shop |
| `check_payment` | Code applies the time limit and counts the days |
| `draft_complaint` | Code builds the complaint from the recorded results |
| `next_step` | Picks the allowed step after the bank replies |
| `save_follow_up` | Saves the model's reply to the bank, if it passes the checks |

## How it is implemented

The model is trusted to **judge** (is this a failed payment? what kind?) and not to **calculate**.

- `rules.js`: the RBI time limits as code. Every date and rupee comes from here.
- `agent.js`: the loop, the tools and the guards.
- Guards, added where a wrong answer costs something:
  - a credit marked as a refund, return or cancellation is never treated as a reversal (in testing, the model did claim a returned shirt, which is why this exists);
  - a debit with no reversal is only claimed if the statement says it failed;
  - one reversal cannot settle two debits;
  - compensation already credited is subtracted;
  - a follow-up with an amount or a deadline that was never calculated is rejected and rewritten.
- No framework and no build step: plain JavaScript modules on the Gemini API (`gemini-3.5-flash-lite`).

## Run it

Needs Node 20 or newer. No packages to install.

```bash
echo "GEMINI_API_KEY=your-key" > .env
npm run dev      # http://localhost:4710
npm test
```

The local server adds the key to model calls, so it never reaches the page. `npm run record` makes the saved run used on the public page.

## Privacy

A live run sends the statement lines to Google's Gemini API. Numbers of eight or more digits are masked first; names and payment addresses are not. A free API key may let Google use what is sent. On the public page your own key stays in the tab and goes only to Google. There is no database and no analytics.

## Limits

- Not legal advice. "May be due" means exactly that: the bank can show the delay was not its fault.
- For person-to-person UPI, IMPS and card transfers, the circular gives the late-credit penalty to the receiving side unless the delay began at your bank. Owed says so on those cases.
- Domestic transactions only. Failures caused by the customer do not count.
- Reads CSV with date, description, debit and credit columns, not PDF statements.
- Tested on invented data, not on real bank statements.
- It never sends anything. You do.

## How this was made

The idea and the rules were researched before the event. All code was written during the development window on 27 December 2026, with AI coding help (Claude Code). The demo video's narration is an AI copy of the author's own voice; its music is Happy LoFi Day (CC0). The sample statement is invented.

MIT licence.
