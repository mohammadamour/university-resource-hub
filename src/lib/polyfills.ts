/**
 * Runtime polyfills for older mobile browsers (notably iOS 16 Safari / WebKit < 17.4
 * and older Android Chrome < 119 / HuaweiBrowser).
 *
 * WHY: `pdfjs-dist` v6 (including the legacy build) calls `Promise.withResolvers()`
 * unconditionally on both the main thread and inside its WebWorker, which throws
 * `TypeError: undefined is not a function` / `Promise.withResolvers is not a function`.
 */
export function ensurePromiseWithResolvers(): void {
  if (typeof Promise.withResolvers === "function") return;

  Promise.withResolvers = function withResolvers<T>() {
    let resolve!: (value: T | PromiseLike<T>) => void;
    let reject!: (reason?: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}
