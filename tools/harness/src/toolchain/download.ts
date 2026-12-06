// Downloads, through fetch and p-retry: a network error or a 5xx is tried again, a 404 is not.
import pRetry, { AbortError } from "p-retry";
import { HarnessError } from "../lib/errors";

export async function download(url: string): Promise<Uint8Array> {
  try {
    return await pRetry(
      async () => {
        const r = await fetch(url);
        if (r.status === 404) throw new AbortError(`HTTP 404`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.bytes();
      },
      { retries: 3, minTimeout: 1000 },
    );
  } catch (e) {
    throw new HarnessError(`cannot fetch ${url}: ${(e as Error).message}`);
  }
}

/** Retries a step that reports success, such as a clone. */
export function retry(step: () => Promise<boolean>, what: string): Promise<void> {
  return pRetry(
    async () => {
      if (!(await step())) throw new Error(what);
    },
    { retries: 3, minTimeout: 1000 },
  ).catch(() => {
    throw new HarnessError(what);
  });
}
