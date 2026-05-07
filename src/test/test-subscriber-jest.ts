
import { Observable } from 'rxjs';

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
export const testSubscriber = (done: (err?: any) => void) => <T>(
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
  observable.subscribe({
    next: (value) => {
      try {
        console.log("Next in test subscriber", value)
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
      done(localError)
    },
    complete: () => {
      try {
        complete?.();
        done(localError);
      } catch (err) {
        done(ensureError(err));
      }
    }
  });
}
