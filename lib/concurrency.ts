/**
 * Simple promise-based concurrency limiter (semaphore).
 */
export function createLimiter(maxConcurrent: number) {
  let active = 0;
  const queue: Array<() => void> = [];

  const next = () => {
    if (queue.length > 0 && active < maxConcurrent) {
      active++;
      const resolve = queue.shift()!;
      resolve();
    }
  };

  return async function limit<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= maxConcurrent) {
      await new Promise<void>((resolve) => queue.push(resolve));
    } else {
      active++;
    }

    try {
      return await fn();
    } finally {
      active--;
      next();
    }
  };
}

/**
 * Runs async tasks over an array using a concurrency limiter.
 */
export async function mapWithLimit<T, R>(
  items: T[],
  maxConcurrent: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const limit = createLimiter(maxConcurrent);
  return Promise.all(items.map((item, idx) => limit(() => fn(item, idx))));
}
