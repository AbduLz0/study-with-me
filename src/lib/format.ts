export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function studyTime(seconds: number) {
  const m = Math.round(seconds / 60);
  if (m < 1) return "";
  return m < 60 ? `${m} min studied` : `${Math.floor(m / 60)} h ${m % 60} min studied`;
}
export function dayDistance(iso: string, now = new Date()) {
  const [y, m, d] = iso.split("-").map(Number);
  const days = Math.round((Date.UTC(y!, m! - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
  return days < 0 ? "" : days === 0 ? "Exam today" : days === 1 ? "Exam tomorrow" : `Exam in ${days} days`;
}
export const tidyPath = (p: string) => p.split(/[\\/]/).pop() ?? p;
