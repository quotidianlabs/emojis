import Store from './store'

const DEFAULTS = [
  '+1',
  'grinning',
  'kissing_heart',
  'heart_eyes',
  'laughing',
  'stuck_out_tongue_winking_eye',
  'sweat_smile',
  'joy',
  'scream',
  'disappointed',
  'unamused',
  'weary',
  'sob',
  'sunglasses',
  'heart',
]

interface History {
  counts: Record<string, number>
  last?: string
}

interface ScopeOptions {
  frequentScope?: string
  perLine?: number
}

function initialHistory(frequentScope?: string): History | undefined {
  if (frequentScope != null) return
  const counts = Store.get('frequently')
  if (counts) return { counts, last: Store.get('last') }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('emoji-mart.frequently', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('history')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      request.onsuccess = () => request.result.close()
      reject(new Error('Frequently Used storage blocked'))
    }
  })
}

async function accessHistory(
  frequentScope?: string,
  increment?: (history: History | undefined) => History,
): Promise<History | undefined> {
  const database = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(
        'history',
        increment ? 'readwrite' : 'readonly',
      )
      const store = transaction.objectStore('history')
      const key = frequentScope == null ? 'default' : `scope:${frequentScope}`
      const request = store.get(key)
      let history: History | undefined
      request.onsuccess = () => {
        history = request.result || initialHistory(frequentScope)
        if (increment) {
          history = increment(history)
          store.put(history, key)
        }
      }
      transaction.oncomplete = () => resolve(history)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

async function add(
  emoji: { id: string } | string,
  { frequentScope, perLine }: ScopeOptions = {},
): Promise<void> {
  const emojiId = typeof emoji === 'string' ? emoji : emoji?.id
  if (!emojiId) return

  try {
    await accessHistory(frequentScope, (history) => {
      const counts =
        history?.counts ||
        Object.fromEntries(
          DEFAULTS.slice(0, perLine || 0).map((id, i) => [id, perLine - i]),
        )
      return {
        counts: {
          ...counts,
          [emojiId]:
            (Object.prototype.hasOwnProperty.call(counts, emojiId)
              ? counts[emojiId]
              : 0) + 1,
        },
        last: emojiId,
      }
    })
  } catch (error) {}
}

async function get({
  frequentScope,
  maxFrequentRows,
  perLine,
}: ScopeOptions & { maxFrequentRows: number; perLine: number }): Promise<
  string[]
> {
  if (!maxFrequentRows) return []

  let history: History | undefined
  try {
    history = await accessHistory(frequentScope)
  } catch (error) {
    history = initialHistory(frequentScope)
  }

  if (!history) return DEFAULTS.slice(0, perLine)

  const { counts, last } = history
  const max = maxFrequentRows * perLine
  const ranked = Object.keys(counts).sort(
    (a, b) => counts[b] - counts[a] || a.localeCompare(b),
  )
  const emojiIds = ranked.slice(0, max)

  if (last && ranked.length > max && !emojiIds.includes(last)) {
    emojiIds.splice(-1, 1, last)
  }

  return emojiIds
}

export default { add, get, DEFAULTS }
