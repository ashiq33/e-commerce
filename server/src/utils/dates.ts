// Bangladesh is UTC+6 all year (no daylight saving).
const OFFSET_MS = 6 * 60 * 60 * 1000;

export function startOfDhakaDay(now = new Date()): Date {
  const local = new Date(now.getTime() + OFFSET_MS);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - OFFSET_MS);
}

export function startOfDhakaMonth(now = new Date()): Date {
  const local = new Date(now.getTime() + OFFSET_MS);
  local.setUTCDate(1);
  local.setUTCHours(0, 0, 0, 0);
  return new Date(local.getTime() - OFFSET_MS);
}

export function dhakaYmd(now = new Date()): string {
  return new Date(now.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}
