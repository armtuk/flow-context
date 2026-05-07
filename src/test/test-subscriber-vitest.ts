
import { Observable } from 'rxjs';

export const done = () => Promise.resolve()

function ensureError(e: any): Error {
  if (e instanceof Error) return e;
  return new Error(typeof e === 'string' ? e : JSON.stringify(e));
}

/**
 * Generic test subscriber for RxJS observables in Jest/Jasmine tests.
 * Ensures errors in next/error/complete are properly reported to the test runner.
 *
 * @param observable The observable to subscribe to
 * @param handlers Handlers for next, error, and complete
 * @param done The Jest/Jasmine done callback
 */
export const testSubscriber = (dne: (err?: any) => void) => <T>(
  observable: Observable<T>,
  {
    next,
    error,
    complete
  }: {
    next?: (value: T) => void,
    error?: (err: any) => void,
    complete?: () => void
  }
) => {
  let localError: any | null = null
  return new Promise<T>((resolve, reject) => {
    let lastValue: T
    observable.subscribe({
      next: (value) => {
        try {
          console.log("Next in test subscriber", value)
          lastValue = value
          next?.(value);
        } catch (err) {
          localError = ensureError(err)
        }
      },
      error: (err) => {
        if (error) {
          try {
            error(err);
          } catch (e) {
            localError = ensureError(err)
          }
        } else {
          localError = ensureError(err)
        }
        reject(localError)
      },
      complete: () => {
        try {
          complete?.();
          if (localError) {
            reject(localError)
          }
          else {
            resolve(lastValue)
          }
        } catch (err) {
          reject(ensureError(localError))
        }
      }
    });
  })
}
