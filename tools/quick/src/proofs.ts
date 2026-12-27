// The output of `xlc --verify` (docs/verification.md).

export interface Proofs {
  total: number;
  proved: number;
  /** The lines of those not proved. */
  open: string[];
  /** The lines of those whose assumptions leave no input: they hold and say nothing. */
  vacuous: string[];
}

export function readProofs(stdout: string): Proofs {
  const count = /^(\d+) of (\d+) proved$/m.exec(stdout);
  const lines = stdout.split("\n").filter((l) => /^(?:proof|fn) \S+: /.test(l));
  return {
    proved: Number(count?.[1] ?? 0),
    total: Number(count?.[2] ?? 0),
    open: lines.filter((l) => !/: ok \(/.test(l)),
    vacuous: lines.filter((l) => l.includes("no input gets to its end")),
  };
}
