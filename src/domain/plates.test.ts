import { expect, it } from 'vitest'
import { platesPerSide } from './plates.ts'
import { lbToKg } from './units.ts'

it('works out the plates on each side of a standard bar', () => {
  expect(platesPerSide(lbToKg(135), 'lb')).toEqual({ plates: [45], exact: true })
  expect(platesPerSide(lbToKg(187.5), 'lb')).toEqual({ plates: [45, 25], exact: false })
  expect(platesPerSide(lbToKg(190), 'lb')).toEqual({ plates: [45, 25, 2.5], exact: true })
  expect(platesPerSide(102.5, 'kg')).toEqual({ plates: [25, 15, 1.25], exact: true })
  expect(platesPerSide(lbToKg(45), 'lb')).toEqual({ plates: [], exact: true })
})
it('shows nothing below the weight of the bar', () => {
  expect(platesPerSide(lbToKg(30), 'lb')).toBeNull()
})
