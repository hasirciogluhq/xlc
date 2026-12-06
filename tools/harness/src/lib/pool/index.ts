// Parallel work, through p-map.
import pMap from "p-map";

export { Locks } from "./lock";

/**
 * Maps the items through `task`, `jobs` at a time, and hands each result to `onResult` in item
 * order, as soon as every result before it is in.
 */
export async function orderedMap<T, R>(
  items: readonly T[],
  jobs: number,
  task: (item: T, index: number) => Promise<R>,
  onResult: (result: R, index: number) => void | Promise<void> = () => {},
): Promise<R[]> {
  const done = new Map<number, R>();
  let next = 0;
  let chain = Promise.resolve();
  const results = await pMap(
    items,
    async (item, i) => {
      const r = await task(item, i);
      done.set(i, r);
      chain = chain.then(async () => {
        while (done.has(next)) {
          const n = next++;
          await onResult(done.get(n)!, n);
          done.delete(n);
        }
      });
      await chain;
      return r;
    },
    { concurrency: Math.max(1, jobs) },
  );
  await chain;
  return results;
}
