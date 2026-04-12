// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Push-based → pull-based async iterable bridge
//
// Converts callback-style event emission into AsyncIterable<T>
// that can be consumed with `for await...of`.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

type Waiter<T> = {
  resolve: (value: IteratorResult<T>) => void
  reject: (error: Error) => void
}

export type EventChannel<T> = {
  /** Push a value into the channel */
  push: (value: T) => void
  /** Signal that no more values will be pushed */
  end: () => void
  /** Signal an error */
  error: (err: Error) => void
  /** The async iterable to consume */
  iterable: AsyncIterable<T>
}

export function createEventChannel<T>(): EventChannel<T> {
  const buffer: T[] = []
  const waiters: Waiter<T>[] = []
  let done = false
  let error: Error | null = null

  function push(value: T) {
    if (done) return
    const waiter = waiters.shift()
    if (waiter) {
      waiter.resolve({ value, done: false })
    } else {
      buffer.push(value)
    }
  }

  function end() {
    if (done) return
    done = true
    // Resolve all pending waiters with done
    for (const waiter of waiters) {
      waiter.resolve({ value: undefined as T, done: true })
    }
    waiters.length = 0
  }

  function setError(err: Error) {
    if (done) return
    done = true
    error = err
    // Reject all pending waiters
    for (const waiter of waiters) {
      waiter.reject(err)
    }
    waiters.length = 0
  }

  const iterable: AsyncIterable<T> = {
    [Symbol.asyncIterator]() {
      return {
        next(): Promise<IteratorResult<T>> {
          // If there's a buffered value, return it immediately
          if (buffer.length > 0) {
            return Promise.resolve({ value: buffer.shift()!, done: false })
          }
          // If we're done, return done
          if (done && !error) {
            return Promise.resolve({ value: undefined as T, done: true })
          }
          // If there's an error, reject
          if (error) {
            return Promise.reject(error)
          }
          // Otherwise wait for the next push
          return new Promise<IteratorResult<T>>((resolve, reject) => {
            waiters.push({ resolve, reject })
          })
        },
      }
    },
  }

  return { push, end, error: setError, iterable }
}
