// Registration and pause/logout writes share one order, including slow requests.
let tail: Promise<unknown> = Promise.resolve();
export function queueNativePushWrite<T>(action: () => Promise<T>): Promise<T> {
  const next = tail.then(action, action);
  tail = next.catch(() => {});
  return next;
}
