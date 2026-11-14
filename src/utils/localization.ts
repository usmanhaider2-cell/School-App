export function formatPKR(amount: number): string {
  return `Rs. ${new Intl.NumberFormat('en-PK', {
    maximumFractionDigits: 2,
  }).format(amount)}`;
}

export function formatPakistanDate(value: string | Date): string {
  const date =
    value instanceof Date
      ? value
      : new Date(`${value.slice(0, 10)}T12:00:00+05:00`);
  return new Intl.DateTimeFormat('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Karachi',
  }).format(date);
}

export function getPakistanDate(offsetDays = 0): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value || 0);
  const date = new Date(Date.UTC(part('year'), part('month') - 1, part('day') + offsetDays));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate()
  ).padStart(2, '0')}`;
}
