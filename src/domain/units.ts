import type { LengthUnit, WeightUnit } from './types.ts'

const KG_PER_LB = 0.45359237
const CM_PER_IN = 2.54
const ML_PER_FLOZ = 29.5735295625

export const round = (n: number, places: number) => { const f = 10 ** places; return Math.round((n + Number.EPSILON * n) * f) / f }

export const kgToLb = (kg: number) => kg / KG_PER_LB
/** Six decimals, which is what the database stores, so the stored value rounds the same way as the exact one in both units. */
export const lbToKg = (lb: number) => round(lb * KG_PER_LB, 6)
export const cmToIn = (cm: number) => cm / CM_PER_IN
export const inToCm = (inches: number) => inches * CM_PER_IN
export const mlToFlOz = (ml: number) => ml / ML_PER_FLOZ
export const flOzToMl = (oz: number) => oz * ML_PER_FLOZ

export const displayWeight = (kg: number, unit: WeightUnit) => round(unit === 'lb' ? kgToLb(kg) : kg, 2)
export const formatNumber = (n: number, places = 1) => round(n, places).toLocaleString('en-US', { maximumFractionDigits: places })
export const formatWeight = (kg: number, unit: WeightUnit) => `${formatNumber(displayWeight(kg, unit), 2)} ${unit}`
export const displayLength = (cm: number, unit: LengthUnit) => round(unit === 'in' ? cmToIn(cm) : cm, 1)

export function formatHeight(cm: number, unit: LengthUnit) {
  if (unit === 'cm') return `${Math.round(cm)} cm`
  const total = Math.round(cmToIn(cm))
  return `${Math.floor(total / 12)}'${total % 12}"`
}

/** Reads a typed number, accepting a decimal comma. Null when it is not a plain non-negative number. */
export function parseNumber(text: string, max = 100000): number | null {
  const t = text.trim().replace(',', '.')
  if (!/^\d*\.?\d+$|^\d+\.$/.test(t)) return null
  const n = Number(t)
  return n <= max ? n : null
}

/** Reads a typed weight into kilograms. */
export function parseWeight(text: string, unit: WeightUnit): number | null {
  const n = parseNumber(text, unit === 'lb' ? 3300 : 1500)
  return n === null ? null : unit === 'lb' ? lbToKg(n) : round(n, 6)
}
