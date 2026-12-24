import { jest } from '@jest/globals'
import { IDBFactory } from 'fake-indexeddb'
import { serialize, deserialize } from 'node:v8'

describe('FrequentlyUsed', () => {
  let FrequentlyUsed
  let Store
  const options = { maxFrequentRows: 4, perLine: 9 }

  beforeEach(() => {
    jest.resetModules()
    window.localStorage.clear()
    window.indexedDB = new IDBFactory()
    global.structuredClone = (value) => deserialize(serialize(value))
    FrequentlyUsed = require('../frequently-used').default
    Store = require('../store').default
  })

  function independentModule() {
    let other
    jest.isolateModules(() => {
      other = require('../frequently-used').default
    })
    return other
  }

  test('preserves selections from independently initialized modules', async () => {
    const other = independentModule()
    await FrequentlyUsed.get(options)
    await other.get(options)

    await FrequentlyUsed.add({ id: 'rocket' }, options)
    await other.add({ id: 'tada' }, options)

    expect(await independentModule().get(options)).toEqual(
      expect.arrayContaining(['rocket', 'tada']),
    )
  })

  test('preserves overlapping increments for the same and different Emoji', async () => {
    const other = independentModule()
    await Promise.all([FrequentlyUsed.get(options), other.get(options)])
    await Promise.all([
      FrequentlyUsed.add('rocket'),
      other.add('rocket'),
      FrequentlyUsed.add('cat'),
    ])
    expect(await independentModule().get(options)).toEqual(['rocket', 'cat'])
    await other.add('cat')
    expect(await independentModule().get(options)).toEqual(['cat', 'rocket'])
  })

  test('keeps histories separate and does not import unscoped history', async () => {
    Store.set('frequently', { zap: 10 })
    const alice = { ...options, frequentScope: 'alice' }
    const bob = { ...options, frequentScope: 'bob' }
    expect(await FrequentlyUsed.get(alice)).toEqual(
      FrequentlyUsed.DEFAULTS.slice(0, 9),
    )
    await FrequentlyUsed.add('rocket', alice)
    await FrequentlyUsed.add('cat', bob)
    expect(await independentModule().get(alice)).toContain('rocket')
    expect(await independentModule().get(alice)).not.toContain('cat')
    expect(await independentModule().get(bob)).toContain('cat')
    expect(await independentModule().get(bob)).not.toContain('rocket')
    expect(await FrequentlyUsed.get(options)).toEqual(['zap'])
  })

  test('increments the count and orders by count descending', async () => {
    await FrequentlyUsed.add('zap')
    await FrequentlyUsed.add('heart')
    await FrequentlyUsed.add('zap')
    expect(await FrequentlyUsed.get(options)).toEqual(['zap', 'heart'])
  })

  test('builds on counts stored by a previous session', async () => {
    Store.set('frequently', { heart: 4, zap: 5 })
    await FrequentlyUsed.add('heart')
    expect(await FrequentlyUsed.get(options)).toEqual(['heart', 'zap'])
    Store.set('frequently', { cat: 10 })
    expect(await independentModule().get(options)).toEqual(['heart', 'zap'])
  })

  test('returns nothing when no rows are requested', async () => {
    await FrequentlyUsed.add('heart')
    expect(
      await FrequentlyUsed.get({ ...options, maxFrequentRows: 0 }),
    ).toEqual([])
  })

  test('shows defaults bounded by the line length when nothing is stored', async () => {
    expect(await FrequentlyUsed.get({ ...options, perLine: 4 })).toEqual([
      '+1',
      'grinning',
      'kissing_heart',
      'heart_eyes',
    ])
  })

  test('orders by use count descending, breaking ties by identifier', async () => {
    Store.set('frequently', { zap: 1, heart: 3, cat: 1, joy: 2 })
    expect(await FrequentlyUsed.get(options)).toEqual([
      'heart',
      'joy',
      'cat',
      'zap',
    ])
  })

  test('limits displayed history without deleting counts and retains the most recent Emoji', async () => {
    Store.set('frequently', { heart: 4, joy: 3, cat: 2 })
    await FrequentlyUsed.add('zap')
    expect(
      await FrequentlyUsed.get({ maxFrequentRows: 1, perLine: 3 }),
    ).toEqual(['heart', 'joy', 'zap'])
    expect(await independentModule().get(options)).toEqual([
      'heart',
      'joy',
      'cat',
      'zap',
    ])
    await FrequentlyUsed.add('cat')
    expect(await FrequentlyUsed.get(options)).toEqual([
      'heart',
      'cat',
      'joy',
      'zap',
    ])
  })

  test('returns defaults and allows selection when storage is unavailable', async () => {
    window.indexedDB = undefined
    await expect(FrequentlyUsed.add('rocket', options)).resolves.toBeUndefined()
    expect(await FrequentlyUsed.get(options)).toEqual(
      FrequentlyUsed.DEFAULTS.slice(0, 9),
    )
  })
})
