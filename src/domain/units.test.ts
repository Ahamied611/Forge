import { describe, expect, it } from 'vitest'
import { cmToIn, displayWeight, formatHeight, formatWeight, inToCm, kgToLb, lbToKg, mlToFlOz, flOzToMl, parseWeight } from './units.ts'

describe('unit conversion', () => {
  it('uses the exact international pound and inch', () => {
    expect(kgToLb(100)).toBeCloseTo(220.46226, 4)
    expect(inToCm(1)).toBe(2.54)
    expect(cmToIn(2.54)).toBe(1)
    expect(mlToFlOz(flOzToMl(8))).toBeCloseTo(8, 10)
  })
  it('gives back exactly the pounds that were typed, for every plate loading up to 1000 lb', () => {
    for (let lb = 0; lb <= 1000; lb += 0.25) expect(displayWeight(lbToKg(lb), 'lb')).toBe(lb)
  })
  it('gives back exactly the kilograms that were typed', () => {
    for (let kg = 0; kg <= 500; kg += 0.25) expect(displayWeight(parseWeight(String(kg), 'kg')!, 'kg')).toBe(kg)
  })
  it('stores what the database can hold: six decimals', () => {
    const kg = lbToKg(137.5)
    expect(kg).toBe(Math.round(kg * 1e6) / 1e6)
  })
  it('shows pounds in kilograms as the exact conversion rounds, not as a rounded copy rounds again', () => {
    expect(formatWeight(lbToKg(135), 'kg')).toBe('61.23 kg') // 61.23497; four stored decimals made it 61.24
    for (let lb = 0; lb <= 1000; lb += 0.25) expect(displayWeight(lbToKg(lb), 'kg')).toBeCloseTo(Math.round(lb * 45.359237) / 100, 8)
  })
  it('formats without trailing zeros', () => {
    expect(formatWeight(lbToKg(135), 'lb')).toBe('135 lb')
    expect(formatWeight(lbToKg(137.5), 'lb')).toBe('137.5 lb')
    expect(formatWeight(100, 'kg')).toBe('100 kg')
    expect(formatHeight(180.34, 'in')).toBe(`5'11"`)
    expect(formatHeight(182.7, 'in')).toBe(`6'0"`) // 71.9 in rounds up a foot, not to 5'12"
    expect(formatHeight(180.4, 'cm')).toBe('180 cm')
  })
  it('refuses input that is not a usable weight', () => {
    for (const bad of ['', 'abc', '-5', 'Infinity', 'NaN', '1e9', '1.2.3']) expect(parseWeight(bad, 'lb')).toBeNull()
    expect(parseWeight('0', 'lb')).toBe(0)
    expect(parseWeight('62,5', 'kg')).toBe(62.5) // iPhone decimal comma
  })
})
