/** Runs at most `size` jobs at once; the rest wait their turn, those with a higher `rank` first. */
export function createQueue(size: number) {
  let running = 0;
  const waiting: { rank: number; go: () => void }[] = [];
  return async function run<T>(job: () => Promise<T>, rank = 0): Promise<T> {
    if (running >= size) {
      await new Promise<void>((go) => {
        const at = waiting.findIndex((w) => w.rank < rank);
        waiting.splice(at < 0 ? waiting.length : at, 0, { rank, go });
      });
    } else running++;
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next.go();
      else running--;
    }
  };
}
