// The dates and money come from this file, never from the model.
export const SOURCE = {
  name: 'RBI circular DPSS.CO.PD No.629/02.01.014/2019-20, 20 September 2019',
  url: 'https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=11693&Mode=0',
};
export const PER_DAY = 100;
export const TYPES = {
  upi_person:   { label: 'UPI to a person, not credited',            days: 1, push: true },
  upi_merchant: { label: 'UPI to a shop or app, no confirmation',    days: 5 },
  imps:         { label: 'IMPS transfer, not credited',              days: 1, push: true },
  atm:          { label: 'ATM, cash not given',                      days: 5 },
  card_to_card: { label: 'Card to card transfer, not credited',      days: 1, push: true },
  card_shop:    { label: 'Card at a shop or online, no confirmation', days: 5 },
};
const DAY = 86400000;
export const toDate = (iso) => {
  const d = new Date(iso + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso) throw new Error('Not a date: ' + iso);
  return d;
};
export const addDays = (iso, n) => new Date(toDate(iso).getTime() + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / DAY);

/** T is the transaction date. A reversal on T+n is still on time. */
export function assess({ type, paidOn, reversedOn, today }) {
  const rule = TYPES[type];
  if (!rule) throw new Error('Unknown payment type: ' + type);
  if (reversedOn && daysBetween(paidOn, reversedOn) < 0) throw new Error('Reversal is before the payment');
  const deadline = addDays(paidOn, rule.days);
  const until = reversedOn || today;
  const daysLate = Math.max(0, daysBetween(deadline, until));
  return {
    type, label: rule.label, limit: `T+${rule.days}`, paidOn, reversedOn: reversedOn || null,
    deadline, daysLate, amountDue: daysLate * PER_DAY, running: !reversedOn && daysLate > 0,
    caveat: rule.push
      ? 'For transfers, the circular gives the late-credit penalty to the receiving side unless the delay began at your bank. Treat this amount as one to ask about, not one that is certain.'
      : null,
  };
}
