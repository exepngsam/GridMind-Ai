export function formatKw(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)} kW`;
}

export function formatKwh(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)} kWh`;
}

export function formatPct(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}

export function formatCurrency(value: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency} ${Math.round(value).toLocaleString()}`;
  }
}

export function formatIntervalTime(intervalIdx: number): string {
  const normalized = ((intervalIdx % 96) + 96) % 96;
  const totalMin = normalized * 15;
  const hh = Math.floor(totalMin / 60);
  const mm = totalMin % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatCarbonKg(kg: number): string {
  return `${kg.toFixed(1)} kg CO2e (est.)`;
}
