export function buildCalendarWeeks(year: number, month: number) {
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstDay = new Date(year, month, 1).getDay()
  const days: Array<number | null> = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)]
  const weeks: Array<Array<number | null>> = []
  for (let index = 0; index < days.length; index += 7) {
    const week = days.slice(index, index + 7)
    weeks.push([...week, ...Array(Math.max(0, 7 - week.length)).fill(null)])
  }
  return weeks
}
