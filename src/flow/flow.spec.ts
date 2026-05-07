import { RequestContext } from "../web/request-context.ts"
import { asFlowObservable, Flow, FlowContext, fromContext } from "./flow.ts"
import { from, filter, map, of, toArray, concatMap, lastValueFrom } from "rxjs"
import { emptyTypeCallStack } from "../type-call-stack.ts"
import { describe, expect, it } from "vitest"
import { testSubscriber, done } from "../test/test-subscriber-vitest.ts"

describe("Flow Functions", () => {
  it("should flow a context to an inner map", async () => {
    const context = new RequestContext(`Test-${Date.now()}`);
    const data = { key: "value" };
    const flowContext = new FlowContext(context, data, [], []);

    testSubscriber(done)(
      of(flowContext).pipe(
        map(x => {
          const updatedContext = x.context.derived()
          updatedContext.setKey("testKey", "testValue")
          return new FlowContext(updatedContext, x.data, x.typeCallStack, [])
        }),
        filter(x => x.context.getKey("testKey") === "testValue"),
        Flow.toArray(flowContext)
      ), {
      next: (result) => {
        expect(result.data.length).toBe(1)
        expect(result.context.getKey("testKey")).toBe("testValue");
      }
    }
    )
  })

  it("should apply toArray and collect correctly", async () => {
    const context = new RequestContext(`Test-${Date.now()}`);

    testSubscriber(done)(
      asFlowObservable(context)([1, 2, 3]).pipe(
        concatMap(x => from(x.data).pipe(
          map(x => new FlowContext(context, x, [], [])),
          Flow.toArray(x)
        ))
      ), {
      next: (result) => {
        expect(result.data.length).toBe(3)
        expect(result.data).toStrictEqual([1, 2, 3])
      }
    }
    )
  })

  it("should correct pass through index", async () => {
    const context = new RequestContext(`Test-${Date.now()}`);

    lastValueFrom(fromContext(context)([1, 2, 3]).pipe(
      Flow.concatMap((x, index) =>
        of({ value: x.data, index: index })
      )
    )).then(result => {
      expect(result.data.index).toBe(2)
      expect(result.data.value).toBe(3)
    }).then(() => done())

  })

  it("should correctly flow context through enhanceOp", async () => {
    const context = new RequestContext(`Test-${Date.now()}`);
    const flowContext = new FlowContext(context, "old", emptyTypeCallStack, []);

    testSubscriber(done)(
      of(flowContext).pipe(
        Flow.enhanceOp(op$ => op$.pipe(
          map(x => {
            const enhancedContext = x.context.derived()
            enhancedContext.setKey("enhancedKey", "enhancedValue")
            return new FlowContext(enhancedContext, "new", x.typeCallStack, [])
          })
        ), (x) => ({ newData: x }), x => x),
        Flow.toArray(flowContext)
      ), {
      next: (result) => {
        expect(result.data.length).toBe(1)
        expect(result.context.getKey("enhancedKey")).toBe("enhancedValue");
      }
    }
    )
  })

  it("should correctly collect in toArray", async () => {
    const context = new RequestContext(`Test-${Date.now()}`);
    const flowContext = new FlowContext(context, "old", emptyTypeCallStack, []);

    testSubscriber(done)(
      from([1, 2, 3]).pipe(
        map(x => new FlowContext(context, x, emptyTypeCallStack, [])),
        Flow.toArray(flowContext)
      ), {
      next: (result) => {
        expect(result.data.length).toBe(3)
        expect(result.data).toStrictEqual([1, 2, 3])
      }
    }
    )
  })

  it("should predicate fork correctly on true", async () => {
    const context = new RequestContext(`Test-${Date.now()}`);
    const flowContext = new FlowContext(context, "old", emptyTypeCallStack, []);

    testSubscriber(done)(
      of(flowContext).pipe(
        Flow.predicate(
          x => x === "old",
          Flow.inner.map(() => "failed"),
          Flow.inner.map(() => "correct"),
        ),
      ), {
      next: (result) => {
        expect(result.data).toBe("correct")
      }
    }
    )
  })

  it("should predicate fork correctly on false", async () => {
    const context = new RequestContext(`Test-${Date.now()}`);
    const flowContext = new FlowContext(context, "new", emptyTypeCallStack, []);

    testSubscriber(done)(
      of(flowContext).pipe(
        Flow.predicate(
          x => x === "old",
          Flow.inner.map(() => "correct"),
          Flow.inner.map(() => "failed"),
        ),
      ), {
      next: (result) => {
        expect(result.data).toBe("correct")
      }
    }
    )
  })

  describe("Test assumptions for toArray()", () => {
    it("should return empty with no elements when no elements are emitted rather than an empty array", async () => {
      let emitted = false
      testSubscriber(done)(
        of(1).pipe(
          filter(x => x === 0),
          toArray()
        ), {
        next: (v) => {
          expect(v).toStrictEqual([])
          emitted = true
        },
        complete: () => {
          expect(emitted).toBe(true)
        }
      }
      )
    })
  })

  describe("Call Stack", () => {
    it("should apply call stack tracking corretcly", async () => {
      done()
    })
  })
})
