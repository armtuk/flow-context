import {conf} from "../../conf/application.conf"

import {RequestContext} from "../common/RequestContext"
import {FailureTelemetryEvent} from "./model/TelemetryEvent"
import {TestTelemetryService} from "./TestTelemetry.service"
import {TelemetryNestedError} from "./model/TelemetryNestedError"
import {defer, from, map, mergeMap, Observable, throwError} from "rxjs"
import {testSubscriber} from "../../test/testSubscriber"
import {fromPromise} from "rxjs/internal/observable/innerFrom"
import {Flow, FlowContext, fromContext} from "../common/observable/Flow"

describe("TelemetryService should", () => {
  const telemetryService: TestTelemetryService = new TestTelemetryService()
  /*
  let app: TestingModule
  let eventService: EventService

   */

  const context = new RequestContext(`test ${new Date().getTime()}`)
  const testDimensions = [{
    name: "className",
    value: "TestClass"
  }, {
    name: "methodName",
    value: "testMethod"
  }]

  /*
  beforeAll(async () => {

    app = await Test.createTestingModule({
      imports: [...Imports],
      controllers: [SavedSearchController],
      providers: [...Providers, PersonSerializerService, PersonService, TaskFixtureProvider, OrderFixtureProvider, PersonFixtureProvider, EventFixtureProvider, SavedSearchFixtureProvider]
    }).compile();

    eventService = app.get<EventService>(EventService)
  })

   */

  afterAll(() => {
    setTimeout(() => {
      telemetryService.onApplicationShutdown()
    }, 1000)
  })

  it("should log a successful function execution", () => {
    const r = telemetryService.withTelemetry(context)(conf.telemetry.namespace+"/test", [{
      name: "className",
      value: "testClass"
    }, {
      name: "methodName",
      value: "testMethod"
    }], "test")(() => {
      return 1
    })

    expect(r).toBe(1)

    expect(telemetryService.internalRecord[0].status).toBe("success")
    expect(telemetryService.internalRecord[0].className()).toBe("testClass")
    expect(telemetryService.internalRecord[0].methodName()).toBe("testMethod")
    expect(telemetryService.internalRecord[0].message).toBe("test")
    expect(telemetryService.internalRecord[0].namespace).toBe(conf.telemetry.namespace+"/test")
  })

  it("should log a function execution which throws", () => {
    try {
      telemetryService.withTelemetry(context)(conf.telemetry.namespace+"/test", [{
        name: "className",
        value: "TestClass"
      }, {
        name: "methodName",
        value: "testMethod"
      }], "test")( () => {
        throw new Error("test error")
      })
    }
    catch (e) {
      expect(telemetryService.internalRecord[0].status).toBe("error")
      expect(telemetryService.internalRecord[0].className()).toBe("TestClass")
      expect(telemetryService.internalRecord[0].methodName()).toBe("testMethod")
      expect((telemetryService.internalRecord[0] as FailureTelemetryEvent).error).toBeDefined()
      expect((telemetryService.internalRecord[0] as FailureTelemetryEvent).error.stack).toBeDefined()
      expect(telemetryService.internalRecord[0].message).toBe("Error: test")
      expect(telemetryService.internalRecord[0].namespace).toBe(conf.telemetry.namespace+"/test")
    }
  })

  it("should log a function execution with a message", () => {
    const r = telemetryService.withTelemetry(context)(conf.telemetry.namespace+"/test", testDimensions, "test",  "A Message")(() => {
      return 1
    })

    expect(r).toBe(1)

    expect(telemetryService.internalRecord[0].status).toBe("success")
    expect(telemetryService.internalRecord[0].className()).toBe("TestClass")
    expect(telemetryService.internalRecord[0].methodName()).toBe("testMethod")
    expect(telemetryService.internalRecord[0].message).toBe("test - A Message")
    expect(telemetryService.internalRecord[0].namespace).toBe(conf.telemetry.namespace+"/test")
  })


  /*
  it("should make a top level copy of an entity", async () => {
    const event = await eventService.findById(context)(Events.aLandmarkForumOnline)
    expect(event?.product?.name).toBe("FORO")

    const r = topLevelCopy(event)
    expect(r["id"]).toBe(Events.aLandmarkForumOnline)
    expect(r["createdTimestamp"]).toBe("2022-05-20 17:34:28.773")
    expect(r["modifiedTimestamp"]).toBe("2022-11-30 07:14:23.027")
    expect(r["eventDate"]).toBe("2022-11-18 00:00:00.000")
    expect(r["deletedTimestamp"]).toBeNull()
  })

   */

  it("should timeout an incomplete promise and throw an exception", async () => {
    const start = Date.now()
    const r = await telemetryService.withAsyncTelemetry(context, 2000)(conf.telemetry.namespace+"/test", testDimensions, "test",  "A Message")((context) => {
      return new Promise(resolve => setTimeout(resolve, 30000)).then(() => 0)
    }).catch(err => {
      expect(err).toBeDefined
      return 1
    })

    expect(Date.now() - start).toBeLessThan(5000)
    expect(r).toBe(1)

    expect(telemetryService.deadPromises.length).toBe(1)

  })

  it("should succeed an complete promise in time", async () => {
    const start = Date.now()
    const r = await telemetryService.withAsyncTelemetry(context, 5000)(conf.telemetry.namespace+"/test", testDimensions, "test",  "A Message")((context) => {
      return new Promise(resolve => setTimeout(resolve, 2000)).then(() => 0)
    }).catch(err => {
      expect(err).toBeUndefined()
      return 1
    })

    expect(Date.now() - start).toBeLessThan(4000)
    expect(r).toBe(0)

  })

  describe("Stack processing on promises", () => {
    it("should returned nested stack info", () => {
      const nestedDimensions = [{
          name: "className",
          value: "NestedTestClass"
        }, {
          name: "methodName",
          value: "nestedTestMethod"
        }]

      const context = new RequestContext(`test ${new Date().getTime()}`)

      telemetryService.withTelemetry(context)(conf.telemetry.namespace+"/test", testDimensions, "test", "message 1", {body: [1]})((context) => {
        return telemetryService.withTelemetry(context)(conf.telemetry.namespace+"/test", nestedDimensions,"nestedTest", "message 2", {body: [1, 2, 3]})((context) => {
          return "foo"
        })
      })

      expect(context.asyncPathExecutionRecord["TestClass/testMethod"].cardinality).toBe(1)
      expect(context.asyncPathExecutionRecord["TestClass/testMethod -> NestedTestClass/nestedTestMethod"].cardinality).toBe(3)

      expect(context.asyncCardinalityExecutionRecord["TestClass/testMethod"].cardinality).toBe(1)
      expect(context.asyncCardinalityExecutionRecord["NestedTestClass/nestedTestMethod"].cardinality).toBe(3)
    })

    it("should returned nested async stack info", async () => {
      const nestedDimensions = [{
        name: "className",
        value: "NestedTestClass"
      }, {
        name: "methodName",
        value: "nestedTestMethod"
      }]

      const context = new RequestContext(`test ${new Date().getTime()}`)

      await telemetryService.withAsyncTelemetry(context)(conf.telemetry.namespace+"/test", testDimensions, "test", "message 1", {body: [1]})(async (context) => {
        await new Promise(resolve => setTimeout(resolve, 1000))
        return await telemetryService.withAsyncTelemetry(context)(conf.telemetry.namespace+"/test", nestedDimensions,"nestedTest", "message 2", {body: [1, 2, 3]})(async (context) => {
          await new Promise(resolve => setTimeout(resolve, 1000))
          return "foo"
        })
      })

      expect(context.asyncPathExecutionRecord["TestClass/testMethod"].cardinality).toBe(1)
      expect(context.asyncPathExecutionRecord["TestClass/testMethod -> NestedTestClass/nestedTestMethod"].cardinality).toBe(3)

      expect(context.asyncCardinalityExecutionRecord["TestClass/testMethod"].cardinality).toBe(1)
      expect(context.asyncCardinalityExecutionRecord["NestedTestClass/nestedTestMethod"].cardinality).toBe(3)

      expect(context.asyncCardinalityExecutionRecord["TestClass/testMethod"].totalDurationMillis).toBeGreaterThanOrEqual(2000)

      expect(context.asyncCardinalityExecutionRecord["NestedTestClass/nestedTestMethod"].totalDurationMillis).toBeGreaterThanOrEqual(1000)
    })
  })

  describe("Stack processing on observables", () => {

    it("should returned nested stack info", (done) => {
      const nestedDimensions = [{
        name: "className",
        value: "NestedTestClass"
      }, {
        name: "methodName",
        value: "nestedTestMethod"
      }]

      const context = new RequestContext(`test ${new Date().getTime()}`)

      testSubscriber(done)(
      telemetryService.withObservableTelemetry(context)(conf.telemetry.namespace+"/test", testDimensions, "test", "message 1", {body: [1]})((context) =>
        fromPromise(new Promise(resolve => setTimeout(resolve, 1000)))
          .pipe(
            mergeMap(() =>
              telemetryService.withObservableTelemetry(context)(conf.telemetry.namespace+"/test", nestedDimensions,"nestedTest", "message 2", {body: [1, 2, 3]})((context) =>
                fromPromise(new Promise(resolve => setTimeout(() => resolve("foo"), 1000)))
              )
            )
          )
      ), {
        complete: () => {
          expect(context.asyncPathExecutionRecord["TestClass/testMethod"].cardinality).toBe(1)
          expect(context.asyncPathExecutionRecord["TestClass/testMethod -> NestedTestClass/nestedTestMethod"].cardinality).toBe(3)

          expect(context.asyncCardinalityExecutionRecord["TestClass/testMethod"].cardinality).toBe(1)
          expect(context.asyncCardinalityExecutionRecord["NestedTestClass/nestedTestMethod"].cardinality).toBe(3)

          expect(context.asyncCardinalityExecutionRecord["TestClass/testMethod"].totalDurationMillis).toBeGreaterThanOrEqual(2000)

          expect(context.asyncCardinalityExecutionRecord["NestedTestClass/nestedTestMethod"].totalDurationMillis).toBeGreaterThanOrEqual(1000)
        }
      })
    })
  })

  describe("Stack processing on Operator Functions", () => {

    it("should returned nested stack info", (done) => {
      const nestedDimensions = [{
        name: "className",
        value: "NestedTestClass"
      }, {
        name: "methodName",
        value: "nestedTestMethod"
      }]

      const context = new RequestContext(`test ${new Date().getTime()}`)

      const f2 =
        telemetryService.withOperatorFunctionTelemetry(context)(conf.telemetry.namespace+"/test", nestedDimensions, "test", (v: string) => `f1 : ${v}`)((context) =>
          obs$ => obs$.pipe(
            mergeMap(x => new Promise(resolve => setTimeout(() => resolve(x + "2"), 1000)))
          )
        )

      const f1 =
        telemetryService.withOperatorFunctionTelemetry(context)(conf.telemetry.namespace+"/test", testDimensions, "test", (v: string) => `f1 : ${v}`)((context) =>
          obs$ => obs$.pipe(
            mergeMap(x => new Promise(resolve => setTimeout(() => resolve(x + "1"), 1000))),
            f2
          )
        )


      testSubscriber(done)(
        from(["alpha", "beta"]).pipe(
          f1,
        ), {
          complete: () => {
            expect(context.asyncPathExecutionRecord["TestClass/testMethod"].cardinality).toBe(1)
            expect(context.asyncPathExecutionRecord["TestClass/testMethod -> NestedTestClass/nestedTestMethod"].cardinality).toBe(3)

            expect(context.asyncCardinalityExecutionRecord["TestClass/testMethod"].cardinality).toBe(1)
            expect(context.asyncCardinalityExecutionRecord["NestedTestClass/nestedTestMethod"].cardinality).toBe(3)

            expect(context.asyncCardinalityExecutionRecord["TestClass/testMethod"].totalDurationMillis).toBeGreaterThanOrEqual(2000)

            expect(context.asyncCardinalityExecutionRecord["NestedTestClass/nestedTestMethod"].totalDurationMillis).toBeGreaterThanOrEqual(1000)
          }
        })
    })
  })
  describe("Stack processing on Context Operator Functions", () => {

    it("should returned nested stack info", (done) => {
      const nestedDimensions = [{
        name: "className",
        value: "NestedTestClass"
      }, {
        name: "methodName",
        value: "nestedTestMethod"
      }]

      const context = new RequestContext(`test ${new Date().getTime()}`)

      let internalCount = 0

      const f2 =
        telemetryService.withContextOperatorTelemetry(conf.telemetry.namespace + "/test", nestedDimensions, "test", "info", (fc: FlowContext<string>) => `f1 : ${fc.data}`, (fc: FlowContext<string>) => ({fc: fc}))(
          (obs$: Observable<FlowContext<string>>) => obs$.pipe(
            Flow.mergeMap((x, index) => new Promise<string>(resolve => setTimeout(() => resolve(x.data + "2"), 1000))),
            map(x => {
              internalCount += 1
              return x
            })
          )
        )

      const f1 =
        telemetryService.withContextOperatorTelemetry(conf.telemetry.namespace + "/test", testDimensions, "test", "info", (fc: FlowContext<string>) => `f1 : ${fc.data}`, (fc: FlowContext<string>) => ({fc: fc}))(
        (obs$: Observable<FlowContext<string>>) => obs$.pipe(
          map((x, index) => {
            console.log(index)
            return x
          }),
            Flow.mergeMap(x => new Promise<string>(resolve => setTimeout(() => resolve(x.data + "1"), 1000))),
            f2
          )
        )


      testSubscriber(done)(
        defer(() => fromContext(context)(["alpha", "beta"])).pipe(
          f1,
        ), {
          complete: () => {
            expect(internalCount).toBe(2)

            expect(context.asyncPathExecutionRecord["TestClass/testMethod"].cardinality).toBe(2)
            expect(context.asyncPathExecutionRecord["TestClass/testMethod -> NestedTestClass/nestedTestMethod"].cardinality).toBe(2)


            expect(context.asyncCardinalityExecutionRecord["TestClass/testMethod"].cardinality).toBe(2)
            expect(context.asyncCardinalityExecutionRecord["NestedTestClass/nestedTestMethod"].cardinality).toBe(2)

            expect(context.asyncCardinalityExecutionRecord["TestClass/testMethod"].totalDurationMillis).toBeGreaterThanOrEqual(2000)

            expect(context.asyncCardinalityExecutionRecord["NestedTestClass/nestedTestMethod"].totalDurationMillis).toBeGreaterThanOrEqual(1000)

            expect(context.asyncExecutionStack.length).toBe(0)
          }
        })
    })
  })

  describe("Handling observable stack traces", () => {
    it("should produce a full tracke", (done) => {

      const f2 = (context:RequestContext) => telemetryService.withObservableTelemetry(context)(conf.telemetry.namespace+"/test", [{
        name: "className",
        value: "TestClass"
      }, {
        name: "methodName",
        value: "f2"
      }], "f2", "message 2", {body: [1]})((context) =>
        throwError(() => new Error("F2"))
      )
      const f1 = (context:RequestContext) => telemetryService.withObservableTelemetry(context)(conf.telemetry.namespace+"/test",
        [{
          name: "className",
          value: "TestClass"
        }, {
          name: "methodName",
          value: "f1"
        }], "r1", "message 1", {body: [1]})((context) => {
        return from(f2(context))
      })

      testSubscriber(done)(f1(context), {
        complete: () => {
          throw new Error("Should not complete")
        },
        error: (err) => {
          expect(err instanceof TelemetryNestedError).toBe(true)
          const stack = err.context.buildFullStackTrace()
          expect(stack).toContain("f1")
          expect(stack).toContain("f2")
        }
      })
    })
  })
})