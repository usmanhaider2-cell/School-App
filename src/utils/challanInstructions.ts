import type { SchoolSettings } from '../types/erp.ts';

type Bank = Pick<SchoolSettings, 'bankName' | 'bankAccountNo' | 'bankAccountTitle'>;

export function challanInstructions(settings: Bank, challanNo: string, stored = ''): string {
  const bank = settings.bankName?.trim();
  const account = settings.bankAccountNo?.trim();
  const title = settings.bankAccountTitle?.trim();
  const note = stored?.trim();
  const fallback = 'Please contact the school office for payment instructions.';

  // Respect custom instructions. Older generated notes could contain blank bank fields.
  if (note && !/^Payable at\s.*\(Acct:/is.test(note)) return note;
  if (!bank || !account) return fallback;

  const destination = `Payable at ${bank} (Acct: ${account}) quoting Challan No. ${challanNo}.`;
  const complete = title ? `${destination} Account title: ${title}.` : destination;
  // Do not silently redirect an issued challan to a different account.
  if (note && note !== destination && note !== complete) return fallback;
  return complete;
}
