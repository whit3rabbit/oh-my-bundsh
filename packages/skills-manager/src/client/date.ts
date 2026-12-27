/** The day of an ISO timestamp where the user is. Its first ten characters are the day in UTC, which is another one in the evening or the morning. */
export function localDay(iso: string): string {
  const date = new Date(iso)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(part => String(part).padStart(2, '0')).join('-')
}
