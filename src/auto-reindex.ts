export function createDebouncer<T>(
  delayMs: number,
  fn: (arg: T) => void,
): (arg: T) => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (arg: T) => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(arg);
    }, delayMs);
  };
}
