import { expect, it } from 'vitest'
import { searchNames } from './foodSearch.ts'

const names = ['Peppers, banana, raw', 'Banana, raw', 'Bread, banana', 'Chicken breast, baked, skin not eaten', 'Lunchmeat, chicken breast, sliced', 'Soup, chicken noodle', 'Tortilla chips, nacho cheese flavor (Doritos)', 'Potato chips', 'Eggs, whole', 'Eggplant, raw', "Candies, M&M's Peanut", 'Crème fraîche', 'Soft drink, cola']
const find = (q: string) => searchNames(names, q).map((i) => names[i])

it('puts foods that start with the words first, plain ones before detailed ones', () => {
  expect(find('banana')).toEqual(['Banana, raw', 'Bread, banana', 'Peppers, banana, raw'])
  expect(find('chicken breast')).toEqual(['Chicken breast, baked, skin not eaten', 'Lunchmeat, chicken breast, sliced'])
})
it('needs every word, in any order, and accepts a word still being typed', () => {
  expect(find('breast chick')).toHaveLength(2)
  expect(find('banana chicken')).toEqual([])
  expect(find('dorit')).toEqual(['Tortilla chips, nacho cheese flavor (Doritos)'])
})
it('treats one and many alike, and a whole word before a longer one', () => {
  expect(find('potato chip')).toEqual(['Potato chips'])
  expect(find('bananas')[0]).toBe('Banana, raw')
  expect(find('egg')).toEqual(['Eggs, whole', 'Eggplant, raw'])
})
it('knows that a coke is a cola', () => { expect(find('coke')).toEqual(['Soft drink, cola']) })
it('ignores accents, symbols and empty searches', () => {
  expect(find('creme')).toEqual(['Crème fraîche'])
  expect(find('m&ms peanut')).toEqual(["Candies, M&M's Peanut"])
  expect(find('  ')).toEqual([])
})
