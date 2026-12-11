export function parseQuantity(val: string | undefined): { value: number; unit?: string } | null {
  if (!val?.trim()) return null;
  const match = val.trim().match(/^([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?)(?:\s+(.+))?$/i);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? { value, unit: match[2]?.trim() } : null;
}
