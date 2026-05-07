import {RequestContext} from "../web/request-context.ts"
import {
  concatMap,
  map,
  mergeMap,
  Observable,
  ObservableInput,
  of,
  OperatorFunction,
  from,
  toArray,
  ObservedValueOf, bufferCount, EMPTY, defer, filter
} from "rxjs"
import {emptyTypeCallStack, TypeCallStack, TypeCallStackEntry} from "../type-call-stack.ts"
import {FlowOperatorFunction} from "./flow-operator-function.ts"

/**
 * This is more or less a monad, and we might want to consider it this way so we can produce monoidal functions against it...
 * (a: FC<T> + b: FC<T>) => c: FC<T>
 */
export class FlowContext<A> {
  public errors: any[] = []
  public inError: boolean = false

  constructor(public context: RequestContext, public readonly data: A, public typeCallStack: TypeCallStack = [], public flowStack: FlowContext<any>[]) {
  }

  from = <O extends ObservableInput<any>>(input: O): Observable<FlowContext<ObservedValueOf<O>>> =>
    from(input).pipe(
      map(x => this.apply(x))
    )

  of = <O>(input: O): Observable<FlowContext<O>> =>
    of(input).pipe(
      map(x => this.apply(x))
    )

  // TODO do we need to accept a context argument here to merge up into for all the logging and reporting?
  static unwrap = <A>(): OperatorFunction<FlowContext<A> | A, A> => op$ => op$.pipe(
      map(result => {
        if (result instanceof FlowContext) {
          return result.data as A
        }
        else {
          return result as A
        }
      }),
  )

  apply = <B>(b: B) => new FlowContext<B>(this.context, b, this.typeCallStack, this.flowStack)

  /*
  setError(error: any | any[]) {
    if (Array.isArray(error)) {
     this.errors.push(...error)
    }
    else {
      this.errors.push(error)
    }
    this.inError = true
    return this
  }

   */

  stackPush = (typeCallStackEntry?: TypeCallStackEntry) => {
    return new FlowContext(this.context, this.data, typeCallStackEntry ? [...this.typeCallStack, typeCallStackEntry] : this.typeCallStack, [...this.flowStack, this])
  }

  stackPop = () => {
    if (this.flowStack.length === 0) {
      throw new Error("FlowContext stack is empty, cannot pop")
    }
    else {
      return this.flowStack.pop()!.apply(this.data)
    }
  }

  observable = (): Observable<FlowContext<A>> => {
    // Case A
    return of(this.data).pipe(
      map(x => this.apply(x)) // The only difference between this and of(this) is that this returns a new FlowContext object, but, that FlowContext points to much of the SAME set data for internals
    )

    // Case B - why not this?
    // return of(this)
  }
}

// Helper to attach creation stack to errors
export function attachCreationStack(err: any, creationStack: string | undefined) {
  if (err instanceof Error && creationStack) {
    err.stack += '\nCaused by operator creation at:\n' + creationStack
  }
  return err
}

export const Flow = {
  /**
   * Generally providers a set of functions where the input is FlowContext<A> and the output of the inner function is B, and we want the help to up convert to FlowContext<B>
   * @param f
   */
  map: <A, B>(f: ((a: FlowContext<A>, i: number) => B)): OperatorFunction<FlowContext<A>, FlowContext<B>> => {
    const creationStack = new Error('Flow.map operator created here').stack
    return (o$: Observable<FlowContext<A>>) => o$.pipe(
      map((x, i) => {
        try {
          return x.apply(f(x, i))
        } catch (err) {
          throw attachCreationStack(err, creationStack)
        }
      })
    )
  },

  toArray: <A>(outerContext: FlowContext<any>): OperatorFunction<FlowContext<A>, FlowContext<A[]>> => {
    const creationStack = new Error('Flow.map operator created here').stack
    return op$ => op$.pipe(
      toArray(),
      map(x => {
        if (x.length > 0) {
          const last = x[x.length -1]
          return new FlowContext(last.context, x.map(x => x.data), last.typeCallStack, last.flowStack)
        }
        else {
          return outerContext.apply<A[]>([])
        }
      })
    )
  },

  /**
   * Collects all FlowContext<A> into a single FlowContext<A[]>.
   * @param emptyOkay signals that an empty collect is fine, and not an error, if an empty collect occurs, it will return EMPTY which can be a problem if not handled properly.
   */
  collect: <A>(emptyOkay?: boolean): OperatorFunction<FlowContext<A>, FlowContext<A[]>> => {
    const creationStack = new Error('Flow.map operator created here').stack
    return op$ => op$.pipe(
      toArray(),
      mergeMap(x => {
        if (x.length > 0) {
          const last = x[x.length - 1]
          return of(last.apply(x.map(x => x.data)))
        }
        else {
          if (!emptyOkay) {
            console.warn("Empty collect from", creationStack)
          }
          return EMPTY
        }
      })
    )
  },

  // TODO really figure out if this isn't stupid - does bufferCount() really need to emit an empty array? - see bufferGroup below if you don't want empty array behaviour
  bufferCount: <A>(outerContext: FlowContext<any>, size: number): OperatorFunction<FlowContext<A>, FlowContext<A[]>> => {
    return op$ => op$.pipe(
      bufferCount(size),
      map(x => {
        if (x.length > 0) {
          const last = x[x.length - 1]
          return new FlowContext(last.context, x.map(x => x.data), last.typeCallStack, last.flowStack)
        }
        else {
          return outerContext.apply<A[]>([])
        }
      })
    )
  },

  bufferGroup: <A>(size: number): OperatorFunction<FlowContext<A>, FlowContext<A[]>> => {
    return op$ => op$.pipe(
      bufferCount(size),
      mergeMap(x => {
        if (x.length > 0) {
          const last = x[x.length -1]
          return last.of(x.map(x => x.data))
        }
        else {
          return EMPTY
        }
      })
    )
  },

  mergeMap: <A, O extends ObservableInput<any>>(project: ((a: FlowContext<A>, index: number) => O)): OperatorFunction<FlowContext<A>, FlowContext<ObservedValueOf<O>>> => {
    const creationStack = new Error('Flow.mergeMap operator created here').stack
    return (o$: Observable<FlowContext<A>>) => o$.pipe(
      concatMap((input, index) => of(input).pipe(
        mergeMap((x) => {
          try {
            return project(x, index)
          } catch (err) {
            throw attachCreationStack(err, creationStack)
          }
        }),
        map(output => {
            return input.apply(output)
        })
      ))
    )
  },

  concatMap: <A, U extends ObservableInput<any>>(f: ((a: FlowContext<A>, index: number) => U)): OperatorFunction<FlowContext<A>, FlowContext<ObservedValueOf<U>>> => {
    const creationStack = new Error('Flow.concatMap operator created here').stack
    return (o$: Observable<FlowContext<A>>) => o$.pipe(
      concatMap((x, index) => of(x).pipe(
        concatMap(value => {
          try {
            return f(value, index)
          } catch (err) {
            throw attachCreationStack(err, creationStack)
          }
        }),
        map(data => new FlowContext(x.context, data, x.typeCallStack, x.flowStack))
      ))
    )
  },

  enhanceMap: function f<OUTER, INNER, C extends ObservableInput<any>, OUTPUT>(
    f: (a: FlowContext<INNER>) => C,
    outputProject: (data: ObservedValueOf<C>, input: OUTER) => OUTPUT,
    innerProject: (data: OUTER) => INNER,
  ): OperatorFunction<FlowContext<OUTER>, FlowContext<OUTER & OUTPUT>> {
    const creationStack = new Error('Flow.enhanceMap operator created here').stack
    return (op$: Observable<FlowContext<OUTER>>): Observable<FlowContext<OUTER & OUTPUT>> => op$.pipe(
      concatMap(input => of(input.data).pipe(
        map(x => {
          try {
            return input.apply(innerProject(x))
          } catch (err) {
            throw attachCreationStack(err, creationStack)
          }
        }),
        concatMap(fc => {
          try {
            return f(fc)
          } catch (err) {
            throw attachCreationStack(err, creationStack)
          }
        }),
        map(x => {
          try {
            return outputProject(x, input.data)
          } catch (err) {
            throw attachCreationStack(err, creationStack)
          }
        }),
        map(r => input.apply({...input.data, ...r}))
      ))
    )
  },

  enhanceOp: function f<OUTER, INNER, INNER_OUTPUT, OUTPUT>(
    f: OperatorFunction<FlowContext<INNER>, FlowContext<INNER_OUTPUT>>,
    outputProject: (data: INNER_OUTPUT) => OUTPUT,
    innerProject: (data: OUTER) => INNER,
  ): OperatorFunction<FlowContext<OUTER>, FlowContext<OUTER & OUTPUT>> {
    return (op$: Observable<FlowContext<OUTER>>) => op$.pipe(
      concatMap(input => of(input.data).pipe(
        map(y => input.apply(innerProject(y))),
        f,
        map(x => {
          if (x instanceof FlowContext) {
            return x.apply({...input.data, ...outputProject(x.data)})
          }
          else {
            throw new Error("enhanceOp must return a FlowContext")
          }
        }),
      ))
    )
  },

  contextOp: <A, B>(f: ((context: RequestContext) => OperatorFunction<A, B>)): OperatorFunction<FlowContext<A>, FlowContext<B>> => {
    return op$ => op$.pipe(
      concatMap(x => of(x.data).pipe(
        f(x.context),
        map(data => x.apply(data))
      )),
    )
  },

  // This is slightly worse that fall-through, because it will always create a child-pipe, rather than ONLY on false side...
  predicate: <A, B, C = B>(predicate: ((a: A) => boolean), falseSide: OperatorFunction<FlowContext<A>, FlowContext<C>>, trueSide: OperatorFunction<FlowContext<A>, FlowContext<B>>) => {
    return (op$: Observable<FlowContext<A>>) => op$.pipe(
      concatMap(x => {
        if (predicate(x.data)) {
          return x.observable().pipe(trueSide)
        }
        else {
          return x.observable().pipe(falseSide)
        }
      })
    )
  },

  withStack: <A, B>(op: FlowOperatorFunction<A, B>, entry?: TypeCallStackEntry): FlowOperatorFunction<A, B> => (op$: Observable<FlowContext<A>>) => {
    let parentStack: FlowContext<A> | undefined = undefined
    return op$.pipe(
      map(x => {
        parentStack = x
        return x.stackPush(entry)
      }),
      op,
      map(x => {
        return parentStack!.apply(x.data)
      })
    ) as Observable<FlowContext<B>>
  },


  /**
   * Provides a set of operators that can be used to manipulate the inner data of a FlowContext.
   * When you want to do f(x: A) => B, and your input is FlowContext<A> and you want FlowContext<B> as the result, i.e. you have a FlowContext pipe, and your map is inner values both for input and output.
   */
  inner: {
    map: <A, B>(f: ((a: A, index: number) => B)): OperatorFunction<FlowContext<A>, FlowContext<B>> => {
      const creationStack = new Error('Flow.inner.map operator created here').stack
      return (o$: Observable<FlowContext<A>>) => o$.pipe(
        map((x, i) => {
          try {
            return x.apply(f(x.data, i))
          } catch (err) {
            throw attachCreationStack(err, creationStack)
          }
        })
      )
    },

    mergeMap: <A, O extends ObservableInput<any>>(project: ((a: A, index: number) => O)): OperatorFunction<FlowContext<A>, FlowContext<ObservedValueOf<O>>> => {
      const creationStack = new Error('Flow.inner.mergeMap operator created here').stack
      return (o$: Observable<FlowContext<A>>) => o$.pipe(
        concatMap((input, index) => of(input.data).pipe(
          mergeMap((x) => {
            try {
              return project(x, index)
            } catch (err) {
              throw attachCreationStack(err, creationStack)
            }
          }),
          map(output => new FlowContext(input.context, output, input.typeCallStack, input.flowStack))
        ))
      )
    },

    concatMap: <A, U extends ObservableInput<any>>(f: ((a: A, index: number) => U)): OperatorFunction<FlowContext<A>, FlowContext<ObservedValueOf<U>>> => {
      const creationStack = new Error('Flow.inner.concatMap operator created here').stack
      return (o$: Observable<FlowContext<A>>) => o$.pipe(
        concatMap((x, index) => of(x).pipe(
          map(x => x.data),
          concatMap(x => {
            try {
              return f(x, index)
            } catch (err) {
              throw attachCreationStack(err, creationStack)
            }
          }),
          map(data => new FlowContext(x.context, data, x.typeCallStack, x.flowStack))
        )))
    },

    enhance: <A, B, C extends ObservableInput<B>>(f: ((a: A, index: number) => C)): OperatorFunction<FlowContext<A>, FlowContext<B>> => op$ => {
      const creationStack = new Error('Flow.inner.enhance operator created here').stack
      return op$.pipe(
        concatMap((x, index) => of(x.data).pipe(
          concatMap(value => {
            try {
              return f(value, index)
            } catch (err) {
              throw attachCreationStack(err, creationStack)
            }
          }),
          map(data => new FlowContext(x.context, {...x.data, ...data}, x.typeCallStack, x.flowStack))
        ))
      )
    },

    enhanceOp: function <OUTER, INNER, INNER_OUTPUT, OUTPUT>(
      f: OperatorFunction<INNER, INNER_OUTPUT>,
      outputProject: (data: INNER_OUTPUT) => OUTPUT,
      innerProject: (data: OUTER) => INNER,
    ): OperatorFunction<FlowContext<OUTER>, FlowContext<OUTER & OUTPUT>> {
      return (op$: Observable<FlowContext<OUTER>>) => op$.pipe(
        concatMap(input => of(input.data).pipe(
          map(x => innerProject(x)),
          f,
          map(x => outputProject(x)),
          map(r => input.apply({...input.data, ...r}))
        ))
      )
    },

    filter: function <A, B extends A>(predicate: (a: A, index: number) => a is B): OperatorFunction<FlowContext<A>, FlowContext<B>> {
      return (op$: Observable<FlowContext<A>>) => op$.pipe(
        filter((x, i) => predicate(x.data, i))
      ) as Observable<FlowContext<B>>
    }
  },

}

export const flowContext = (context: RequestContext)=> <T>(data: T) =>
  new FlowContext(context, data, emptyTypeCallStack, [])

export const asFlowObservable = (context: RequestContext)=> <T>(data: T): Observable<FlowContext<T>> =>
  defer(() => of(new FlowContext(context, data, emptyTypeCallStack, [])))

export const fromContext = (context: RequestContext) => <T extends ObservableInput<any>>(data: T): Observable<FlowContext<ObservedValueOf<T>>> =>
  defer(() => from(data)).pipe(
    map(x => new FlowContext(context, x, emptyTypeCallStack, [])),
  )

export const asObservable = <A>(fc: FlowContext<A>) => fc.observable()
