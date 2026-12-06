/** Runs tasks one at a time per key: a task waits for the one before it of the same key. */
export class Locks {
  readonly #tails = new Map<string, Promise<unknown>>();

  async with<T>(key: string, task: () => Promise<T>): Promise<T> {
    const before = this.#tails.get(key) ?? Promise.resolve();
    const mine = before.then(task, task);
    this.#tails.set(key, mine.catch(() => {}));
    return mine;
  }
}
