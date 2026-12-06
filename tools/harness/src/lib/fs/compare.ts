/** Whether two files hold the same bytes; false when one is missing. */
export async function sameBytes(a: string, b: string): Promise<boolean> {
  const fa = Bun.file(a);
  const fb = Bun.file(b);
  if (!(await fa.exists()) || !(await fb.exists()) || fa.size !== fb.size) return false;
  const [x, y] = await Promise.all([fa.bytes(), fb.bytes()]);
  return Buffer.compare(x, y) === 0;
}
