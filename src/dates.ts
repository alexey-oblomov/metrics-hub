/** Дата в виде YYYY-MM-DD по UTC. */
export function dateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date.getTime());
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

/** Массив дат включительно, от старой к новой. */
export function dateRange(days: number, end = new Date()): string[] {
  const count = Math.max(0, Math.floor(days));
  const endDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  return Array.from({ length: count }, (_, index) =>
    dateKey(addDays(endDay, index - count + 1)),
  );
}
