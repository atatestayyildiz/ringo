/** Listede bir öğeyi `from` konumundan `to` konumuna taşır; sınır dışı ya da aynı konumsa aynı diziyi verir. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}
