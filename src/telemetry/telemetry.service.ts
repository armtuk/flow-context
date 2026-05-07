import {HttpException, Injectable, Module, OnApplicationShutdown} from "@nestjs/common"

import logger from "../../logger"
import tracer from "dd-trace"
import {conf} from "../../conf/application.conf"
import * as console from "node:console"
import {AsyncCallStack, RequestContext} from "../common/RequestContext"
import {InternalCoreModule} from "@nestjs/core/injector/internal-core-module"
import {ModuleRef, ModulesContainer, NestApplicationContext, NestContainer} from "@nestjs/core"
import {RetryError, withRetry as withPromiseRetry} from "../util/promiseUtil"
import {
  Dimension,
  FailureTelemetryEvent, LogLevel,
  MessageTelemetryEvent,
  SuccessTelemetryEvent, TelemetryEvent,
  WarnTelemetryEvent,
  dimensions as D
} from "./model/TelemetryEvent"
import dayjs from "dayjs"
import {CallExecutionRecord, ExecutionPathSet} from "./model/external/ExecutionPath"
import * as v8 from "node:v8"
import {TelemetryNestedError} from "./model/TelemetryNestedError"
import {catchError, map, Observable, OperatorFunction, Subscription, tap} from "rxjs"
import {AquariusOperatorFunction} from "src/aquarius/common/observable/AquariusOperatorFunction"
import {attachCreationStack, FlowContext} from "../common/observable/Flow"
import { Optional } from "../lib/Optional";

interface PromiseTracker {
  className: string
  methodName: string
  startTime: number
  promise: Promise<any>
  // TODO want to have a ref to the reject() callback handler ideally so we can control the promise.
}

interface ObservableTracker {
  className: string
  methodName: string
  startTime: Date
  subscription: Subscription
}

export const logDateFormat = "YYYY-MM-DD HH:mm:ss.SSS"

@Injectable()
export class TelemetryService implements OnApplicationShutdown {
  static internalContext = new RequestContext("internal")
  static internalEventTimer = 1000

  contextTTLMillis = 3600 * 1000

  promiseIntervalHandler: any
  observableIntervalHandler: any

  promises: PromiseTracker[] = []
  deadPromises: PromiseTracker[] = []
  subscriptions: ObservableTracker[] = []

  stackHistories: Record<string, ExecutionPathSet> = {}
  requests: Record<string, RequestContext> = {}

  //client = new CloudWatchClient({region: conf.aws.region});
  constructor() {
    this.startPromiseTracker()
    this.startObservableTracker()
  }


  startPromiseTracker = () => {
    if (conf.telemetry.debugPromises) {
      this.promiseIntervalHandler = setInterval(() => this.promiseTracker(), 5000)
    }
  }

  startObservableTracker = () => {
    if (conf.telemetry.debugPromises) {
      this.observableIntervalHandler = setInterval(() => {
        this.subscriptions = this.subscriptions.filter(x => !x.subscription.closed)
        if (this.subscriptions.length > 0) {
          this.info(TelemetryService.internalContext)("Telemetry Service/Pending Observables", `Pending observables ${this.subscriptions.length}`, {
            activeSubscriptions: this.subscriptions.length,
            subscriptions: this.subscriptions,
            body: []
          })
        }
      }, 5000)
    }
  }

  promiseTracker = () => {
    // This uses the singelton pattern INCORRECTLY - each server instance of NodeJS will have its own stateful tracker
    // This will almost certainly lead to confusing logging, but, this is better than nothing at all, and the additional
    // complexity of tracking this state across a cluster of instance seriously isn't worth the effort.
    Promise.all(
      // TODO might be worth adding some concept of hostname to this value set so we can disambiguate between instances
      this.promises.map(x => {
        if (this.deadPromises.includes(x)) return [] as PromiseTracker[]
        return Promise.race([x.promise, Promise.resolve("race-pending")]).then((r: any) => {
          if (r === "race-pending") {
            //console.log("Pending", {className: x.className, methodName: x.methodName})
            return [x]
          }
          else return [] as PromiseTracker[]
        }).catch(err => {
          this.error(TelemetryService.internalContext)("Telemetry Service/Pending Promises", `promise rejected ${x.className} ${x.methodName}`, {error: err})
          return [] as PromiseTracker[]
        })
      })).then((r) => {
      this.promises = r.flat()
      // Only log when the set of promises is above 0
      if (this.promises.length > 0) {
        this.info(TelemetryService.internalContext)("Telemetry Service/Pending Promises", `Pending promises ${this.promises.length}, Dead Promises ${this.deadPromises.length}`, {
          promises: this.promises,
          promiseCount: this.promises.length,
          deadPromiseCount: this.deadPromises.length,
          body: []
        })
      }
    })
  }

  logEvent(event: TelemetryEvent): Promise<void> {
    if (conf.env === "local") {
      //console.log(event.message, event.payload)
    }
    const context = event.className() ? " class: " + event.className() + " method: " + event.methodName() : ""
    const body = {
      ...event,
      ...(v8 ? {memory: v8.getHeapStatistics()} : {}),
      className: event.className(),
      dimensions: Object.fromEntries(event.dimensions.map(x => [x.name, x.value])),
      methodName: event.methodName(),
      classMethodName: event.className() + "." + event.methodName(),
      requestContext: event.requestContext.asLoggingPayload(), message: event.message + context
    }

    const level = () => {
      if (event.status === "success" && event instanceof SuccessTelemetryEvent) {
        return event.level
      }
      else {
        return event.status
      }
    }

    switch (level()) {
      /* Debug level appears not to be present in Datadog Winston
      logger.debug(body)
      return Promise.resolve()
       */
      case "error":
        logger.error(body)
        return Promise.resolve()
      case "warn":
        logger.warn(body)
        return Promise.resolve()
      case "debug":
      default:
        try {
          logger.info(body)
        }
        catch (err) {
          if (err instanceof RangeError) {
            console.log("Error logging event")
            throw err
          }
        }
        return Promise.resolve()
    }

    return Promise.reject("Failed")
  }

  info = (context: RequestContext) => (namespace: string, message?: string, payload?: any) => {
    if (conf.telemetry.levels.info) {
      this.logEvent(new MessageTelemetryEvent(context, namespace, [], message, payload))
    }
  }

  error = (context: RequestContext) => (namespace: string, message?: string, payload?: any) => {
    if (conf.telemetry.levels.error) {
      this.logEvent(new FailureTelemetryEvent(context, namespace, [], new Date(), 0, new Error(message), message, payload))
    }
  }

  warn = (context: RequestContext) => (namespace: string, message?: string, payload?: any) => {
    if (conf.telemetry.levels.warn) {
      this.logEvent(new WarnTelemetryEvent(context, namespace, [], message, payload))
    }
  }

  className = (dimensions: Dimension[]) => Optional.apply(dimensions.find(d => d.name === "className")?.value).getOrElse("")

  methodName = (dimensions: Dimension[]) => Optional.apply(dimensions.find(d => d.name === "methodName")?.value).getOrElse("")

  stackLines = (e: Error): string[] => {
    if (e.stack) {
      return e.stack.split("\n").slice(3).map(x => x.trim())
    }
    else {
      return []
    }
  }

  static emptyCallExecutionRecord = {
    invocations: 0,
    totalDurationMillis: 0,
    cardinality: 0
  }

  prepareStackContext = <K extends RequestContext>(inContext: K) => (dimensions: Dimension[], payload?: any) => {
    if (!inContext) {
      this.error(TelemetryService.internalContext)("TelemetryService.prepareStackContext", "prepareStackContext called with empty context", {})
    }
    const context: K = inContext.derived() as K

    if (this.className(dimensions) === "") {
      console.warn("Warning - not classname in stack context for ", dimensions)
    }

    const frameName = this.className(dimensions) + "/" + this.methodName(dimensions)

    const frame: AsyncCallStack = {
      stackFrameName: frameName,
      callExecutionRecord: {
        invocations: 1,
        totalDurationMillis: 0,
        cardinality: Math.max((payload?.body || []).length || 0, 0)
      },
      syncStack: this.stackLines(new Error("Stack trace"))
    }
    context.asyncExecutionStack = [...inContext.asyncExecutionStack, frame]

    const stackPath = context.asyncExecutionStack.map(x => x.stackFrameName).join(" -> ")

    context.asyncPathExecutionRecord = {
      [stackPath]: frame.callExecutionRecord
    }
    context.asyncCardinalityExecutionRecord = {
      [frameName]: frame.callExecutionRecord
    }

    return {context, frame}
  }

  static mergeCallExecRecords = (left: CallExecutionRecord, right: CallExecutionRecord) => (
    {
      invocations: left.invocations + right.invocations,
      cardinality: left.cardinality + right.cardinality,
      totalDurationMillis: left.totalDurationMillis + right.totalDurationMillis
    }
  )

  /*
    Rolls up the execution information for all sub-branches so we can report total sub-path execution times
   */
  static mergeStack = (parentContext: RequestContext, childContext: RequestContext) => {
    // TODO need to do something about internalContext so the stack traces don't just pile up infinitely
    if (parentContext.requestId === TelemetryService.internalContext.requestId) {
      return parentContext
    }


    Object.entries(childContext.asyncPathExecutionRecord).forEach(e => {
      const pathCardinality = TelemetryService.mergeCallExecRecords((parentContext.asyncPathExecutionRecord[e[0]] || TelemetryService.emptyCallExecutionRecord), e[1])
      parentContext.asyncPathExecutionRecord[e[0]] = pathCardinality
    })

    Object.entries(childContext.asyncCardinalityExecutionRecord).forEach(e => {
      const c = TelemetryService.mergeCallExecRecords((parentContext.asyncCardinalityExecutionRecord[e[0]] || TelemetryService.emptyCallExecutionRecord), e[1])
      parentContext.asyncCardinalityExecutionRecord[e[0]] = c
    })
  }

  // TODO this should probably be decoupled into a promise handling service, and a logging service. But that would leave the async logging service above both of them, which might be a bit much.
  withAsyncTelemetry = (inContext: RequestContext, timeout: number = conf.telemetry.defaultTimeoutMillis, level: LogLevel = "info") => (namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: any) => <T>(callback: (context: RequestContext) => Promise<T>): Promise<T> => {
    const startTime: number = Date.now()
    const messageBody = metricName + (message ? " - " + message : "")

    const {context, frame} = this.prepareStackContext(inContext)(dimensions, payload)

    let internalPromise: Promise<T> | undefined = undefined

    return this.logEvent(new SuccessTelemetryEvent(context, level, namespace, [...dimensions, D.promise], new Date(), 0, "Starting: " + messageBody, payload, {}))
      .then(() => {
        return Date.now()
      })
      .then(async (startTime: number) => {
        internalPromise = callback(context)
        const promiseTracker = {
          promise: internalPromise,
          className: this.className(dimensions),
          methodName: this.methodName(dimensions),
          startTime: Date.now()
        }
        this.promises.push(promiseTracker)

        const internalRace = async (p: Promise<T>): Promise<T> => {
          let r: T | string = "promise-awaiting"

          while (Date.now() < (startTime + timeout) && r === "promise-awaiting") {
            r = await Promise.race([new Promise<string>(resolve => setTimeout(() => resolve("promise-awaiting"), TelemetryService.internalEventTimer)), p])

            if (r === "promise-awaiting") {
              conf.testMode && console.log("Awaiting", {
                metricName,
                className: this.className(dimensions),
                methodName: this.methodName(dimensions)
              })
            }
          }

          if (r === "promise-awaiting") {
            this.deadPromises.push(promiseTracker)
            this.error(context)(namespace, `Promise timed out after ${timeout}ms for ${message}`, {
              timeout,
              message,
              dimensions,
              namespace,
              payload
            })
            throw new Error(`Promise timed out after ${timeout}ms for ${message}`)
          }

          frame.callExecutionRecord.totalDurationMillis = Date.now() - startTime
          TelemetryService.mergeStack(inContext, context)

          return r as T
        }

        return await internalRace(internalPromise!).then(() => internalPromise!.then((result) => ({result, startTime})))
      })
      .then(r => {
        this.logEvent(new SuccessTelemetryEvent(context, level, namespace, dimensions, new Date(startTime), Date.now() - r.startTime, "Completed: " + messageBody, payload, r.result))
        tracer.dogstatsd.increment(namespace + this.className(dimensions) + this.methodName(dimensions))
        this.unregisterPromise(context)(internalPromise)
        return r.result
      }).catch(e => {
        this.unregisterPromise(context)(internalPromise)
        return this.catchHandler(context)(namespace, dimensions, startTime, messageBody, payload, e)
      })
  }

  unregisterPromise = (context: RequestContext) => (promise: Promise<any> | undefined) => {
    if (promise) {
      const entry = this.promises.find(x => x.promise === promise)
      if (!entry) {
        this.error(context)("TelemetryService.unregisterPromise", "Failed to unregister promise - not found in tracker", {body: [1]})
      }
      else {
        this.promises = this.promises.filter(x => x.promise !== promise)
      }
    }
    else {
      this.error(context)("TelemetryService.unregisterPromise", "Asked to unregister undefined promise", {body: [1]})
    }
  }

  withObservableTelemetry = (inContext: RequestContext, timeout: number = conf.telemetry.defaultTimeoutMillis, level: LogLevel = "info") => (namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: any) => <T>(callback: (context: RequestContext) => Observable<T>): Observable<T> => {
    const creationStack = new Error('withContextOperatorTelemetry operator created here').stack

    const startTime = new Date
    const messageBody = metricName + (message ? " - " + message : "")
    const {context, frame} = this.prepareStackContext(inContext)(dimensions, payload)
    let innerStartTimeMillis = Date.now()

    let count = 0

    const obs = callback(context).pipe(
      tap({
          complete: () => {
            frame.callExecutionRecord.cardinality = count
            frame.callExecutionRecord.totalDurationMillis = Date.now() - startTime.getTime()
            TelemetryService.mergeStack(inContext, context)
            // Note that we never log the accumulated result of an Observable as that would kinda defeat the purpose
            this.logEvent(new SuccessTelemetryEvent(context, level, namespace, [...dimensions, D.observable, D.complete], new Date(), Date.now() - startTime.getTime(), messageBody, payload))
          },
          next: t => {
            if (count === 0) {
              innerStartTimeMillis = Date.now()
              this.logEvent(new SuccessTelemetryEvent(context, level, namespace, [...dimensions, D.observable, D.firstEvent], new Date(), Date.now() - startTime.getTime(), messageBody, {
                ...payload,
                firstObservableElement: t
              }))
            }
            count += 1

            if (frame) {
              frame.callExecutionRecord.cardinality += 1
              frame.callExecutionRecord.totalDurationMillis = Date.now() - innerStartTimeMillis
            }
          },
          error: err => {
            /*
            err = attachCreationStack(err, creationStack)
            this.catchHandler(context)( namespace, dimensions, context.startTime.getTime(), metricName + " " + message, payload, err)

             */
            console.error("Error: ", err)
          }
        }
      ),
      map(x => {
        if (x instanceof FlowContext) {
          return new FlowContext(x.context.mergeTo(inContext!), x.data, x.typeCallStack, x.flowStack) as T
        }
        else {
          return x
        }
      }),
      catchError(err => {
        err = attachCreationStack(err, creationStack)
        //return throwError(() => err)
        return this.catchHandler(inContext)(namespace, dimensions, inContext.startTime.getTime(), metricName + (message ? " - " + message : ""), payload, err)
      })
    )
    //this.logEvent(new SuccessTelemetryEvent(context, level, namespace, [...dimensions, D.observable, D.subscribe], new Date(), Date.now() - startTime.getTime(), messageBody, payload))

    return obs
  }

  withOperatorFunctionTelemetry = <K extends RequestContext>(inContext: K, level: LogLevel = "info") => <T, U>(namespace: string, dimensions: Dimension[], metricName: string, messageFmt?: (e: T) => string, payloadI?: any | ((t: T) => any)) => (callback: (context: K) => OperatorFunction<T, U>): OperatorFunction<T, U> => {
    if (inContext === null) {
      throw new Error("TelemetryService.withOperatorFunctionTelemetry called with null context - this is a bug in the code, please report it")
    }
    return obs$ => {
      // Pretty sure context is fucked - we may have to introduce a wrapper here for all payloads to all logged observables :/
      let context: K | null = inContext // Set it so we have something here, but it should be override below, and in reality, this should NEVER be used - use FlowContext instead
      let frame: AsyncCallStack | null = null
      const innerStartTimeMillis = Date.now()

      const makePayload = (t: T) => {
        if (payloadI) {
          if (typeof payloadI === "function") {
            return payloadI(t)
          }
          else return payloadI
        }
        else return {}
      }

      return obs$.pipe(
        map((t, i) => {
          if (i === 0) {
            const st = this.prepareStackContext(inContext)(dimensions, {})
            context = st.context
            frame = st.frame
            const messageBody = metricName + (messageFmt ? " - " + messageFmt(t) : "")
            this.logEvent(new SuccessTelemetryEvent(inContext, level, namespace, [...dimensions, D.observable, D.firstEvent], new Date(), Date.now() - inContext.startTime.getTime(), "Starting flow for " + messageBody, {
              ...makePayload(t),
              index: i
            }))
          }

          return t
        }),
        callback(context!),
        map((r, i) => {
          frame!.callExecutionRecord.cardinality = i
          frame!.callExecutionRecord.totalDurationMillis = Date.now() - innerStartTimeMillis

          return r
        }),
        tap({
          complete: () => {
            TelemetryService.mergeStack(inContext, context!)
            // Note that we never log the accumulated result of an Observable as that would kinda defeat the purpose
            this.logEvent(new SuccessTelemetryEvent(inContext, level, namespace, [...dimensions, D.observable, D.complete], new Date(), Date.now() - inContext.startTime.getTime(), `Observable Complete for ${metricName}`, {}))
          },
          error: err => {
            this.catchHandler(inContext)(namespace, dimensions, inContext.startTime.getTime(), metricName + (messageFmt ? " - " + messageFmt(err) : ""), payloadI, err)
          }
        })
      )

    }
  }

  withContextOperatorTelemetry = <T, U>( namespace: string, dimensions: Dimension[], metricName: string, level: LogLevel = "info", messageFmt?: (e: FlowContext<T>) => string, payloadI?: any | ((t: FlowContext<T>) => any)) => (op: AquariusOperatorFunction<T, U>): AquariusOperatorFunction<T, U> => source$ => {
    const creationStack = new Error('withContextOperatorTelemetry operator created here').stack

    this.info(TelemetryService.internalContext)( "TelemetryService.withContextOperatorTelemetry", `build withContextOperatorTelemetry observable for ${namespace} ${metricName}`, { dimensions, namespace, metricName })

    if (dimensions.find(d => d.name === "className") === undefined || dimensions.find(d => d.name === "className")?.value === undefined) {
      console.warn("No class name in dimensions for telemetry operator", { namespace, metricName, dimensions })
    }

    let frame: AsyncCallStack | null = null
    let topLevelContext: RequestContext | null = null
    let innerContext: RequestContext | null = null
    let innerStartTimeMillis = Date.now()

    return source$.pipe(
      map((input, index) => {
        // Only on the first element, set up the stack context
        if (index === 0) {
          topLevelContext = input.context
          const st = this.prepareStackContext(input.context)(dimensions, {})
          innerContext = st.context
          innerContext.setKey("creationStack", creationStack)
          frame = st.frame
          innerStartTimeMillis = Date.now()
          const messageBody = metricName + (messageFmt ? " - " + messageFmt(input) : "")
          const makePayload = (t: FlowContext<T>) => {
            if (payloadI) {
              if (typeof payloadI === "function") {
                return payloadI(t)
              } else return payloadI
            } else return {}
          }
          this.logEvent(new SuccessTelemetryEvent( input.context, level, namespace, [...dimensions, D.observable, D.firstEvent], new Date(), Date.now() - input.context.startTime.getTime(), "Starting flow for " + messageBody, { ...makePayload(input), index }))
        }
        // Always wrap with the new context for downstream
        return new FlowContext(innerContext ?? input.context, input.data, input.typeCallStack, input.flowStack)
      }),
      op,
      tap({
        next: () => {
          if (frame) {
            frame.callExecutionRecord.cardinality += 1
            frame.callExecutionRecord.totalDurationMillis = Date.now() - innerStartTimeMillis
          }
        },
        complete: () => {
          if (topLevelContext && innerContext) {
            TelemetryService.mergeStack(topLevelContext, innerContext)
            this.logEvent(new SuccessTelemetryEvent( topLevelContext, level, namespace, [...dimensions, D.observable, D.complete], new Date(), Date.now() - topLevelContext.startTime.getTime(), `Observable Complete for ${metricName}`, {}))
          } else {
            this.warn(TelemetryService.internalContext)( namespace, `WARNING - Observable Complete for ${metricName} with no context available - maybe an EMPTY observable`, {})
          }
        },
        /*
        error: err => {
          err = attachCreationStack(err, creationStack)
          if (topLevelContext) {
            this.catchHandler(topLevelContext)( namespace, dimensions, topLevelContext.startTime.getTime(), metricName + (messageFmt ? " - " + messageFmt(err) : ""), payloadI, err)
          } else {
            this.catchHandler(TelemetryService.internalContext)(namespace, dimensions, 0, metricName + (messageFmt ? " - " + messageFmt(err) : ""), payloadI, err)
          }
        }

         */
      }),
      map(x => {
        if (topLevelContext) {
          return new FlowContext(x.context.mergeTo(topLevelContext!), x.data, x.typeCallStack, x.flowStack)
        }
        else {
          return x
        }
      })
    )
  }

  withTelemetry = (inContext: RequestContext, level: LogLevel = "info") => <Z extends { body: Array<any> }>(namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: Z) => <T>(callback: (context: RequestContext) => T): T => {
    const startTime = Date.now()
    const messageBody = metricName + (message ? " - " + message : "")

    const {context, frame} = this.prepareStackContext(inContext)(dimensions, payload)

    try {
      const r = callback(context)
      if (r instanceof Promise) {
        throw new Error("Sync telemetry requested on Async callback")
      }
      this.logEvent(new SuccessTelemetryEvent(context, level, namespace, dimensions, new Date(), Date.now() - startTime, messageBody, payload, r))
      tracer.dogstatsd.increment(namespace + this.className(dimensions) + this.methodName(dimensions))

      frame.callExecutionRecord.totalDurationMillis = Date.now() - startTime
      TelemetryService.mergeStack(inContext, context)

      return r
    }
    catch (e) {
      return this.catchHandler(context)(namespace, dimensions, startTime, messageBody, payload, e)
    }
  }

  catchHandler = (context: RequestContext) => <T>(namespace: string, dimensions: Dimension[], startTime: number, messageBody: string, payload: T, e: any) => {
    if (e instanceof TelemetryNestedError) throw e

    if (e instanceof HttpException) {
      // TODO ideally all these should be expressed as Result<T> error types
      // pass it through if it's a properly formed HTTP Exception from the stack
      throw e
    }

    if (e instanceof Error) {
      //console.log(`${namespace} ${metricName} call unexpectedly failed`, e)
      this.logEvent(new FailureTelemetryEvent(context, namespace, dimensions, new Date(), Date.now() - startTime, e, "Error: " + messageBody, {
        ...payload
      }))
      tracer.dogstatsd.increment(namespace + this.className(dimensions) + this.methodName(dimensions) + "-error")
      // Maybe we should recast this and not re-log at each level up the hierarchy...
      throw new TelemetryNestedError(e.message, {cause: e}, context)
    }
    else {
      this.logEvent(new FailureTelemetryEvent(context, namespace, dimensions, new Date(), Date.now() - startTime, new Error(JSON.stringify(e)), "Exception thrown: " + messageBody, {...payload}))
      throw new TelemetryNestedError(JSON.stringify(e), {cause: e}, context)
    }}

  onApplicationShutdown(signal?: string): any {
    if (this.promiseIntervalHandler) {
      this.info(TelemetryService.internalContext)("Telemetry Service", "Clearing interval handler for pending promises")
      clearInterval(this.promiseIntervalHandler)
    }
    if (this.observableIntervalHandler) {
      this.info(TelemetryService.internalContext)("Telemetry Service", "Clearing interval handler for subscribed observables")
      clearInterval(this.observableIntervalHandler)
      this.subscriptions.forEach(x => {
        x.subscription.unsubscribe()
      })
    }
  }

  withRetry = (context: RequestContext, label: string) => (retryCount: number, retryWait: number) => <T>(predicate: (t: T) => boolean, fn: (context: RequestContext) => Promise<T>): Promise<T> => {
    return withPromiseRetry(label)(retryCount, retryWait)<T>(predicate, () => fn(context))
      .catch(err => {
        if (err instanceof RetryError) {
          this.error(context)("Telemetry Service/Retry", "Failed to execute promise after retries", {
            retryCount,
            retryWait,
            label
          })
          throw err
        }
        else throw err
      })
  }

  registerRequest(requestContext: RequestContext) {
    this.requests[requestContext.requestId] = requestContext
  }

  completeRequest(requestContext: RequestContext) {
    this.requests[requestContext.requestId].complete()
  }

  purgeContexts() {
    this.requests = Object.fromEntries(
      Object.entries(this.requests).filter(x => {
        (Date.now() - x[1].startTime.getTime()) < this.contextTTLMillis
      })
    )
  }
}

const denyListKeys = ["moduleRef", "modules", "InternalCoreModule"]
const denyListTypes = [ModulesContainer, ModuleRef, InternalCoreModule, NestApplicationContext, NestContainer, Module]

const formatLogDateEntry = (d: Date) => dayjs(d).format(logDateFormat)

export const redactLoggingEntries = (entries: [k: string, v: any][], depth: number = 0, seen: Set<any> = new Set<any>()): [k: string, v: any][] => {
  const k: [k: string, v: any][] = entries.filter(x => !x[0].startsWith("_"))
    .filter(x => typeof x[1] !== "function")
    .map<[k: string, v: any]>(x => x[1] instanceof Date ? [x[0], formatLogDateEntry(x[1])] : x)
    .map<[k: string, v: any]>(x => {
      if (denyListKeys.includes(x[0]) || denyListTypes.find(e => x[1] instanceof e)) {
        return [x[0], "REDACTED"]
      }
      else if (x[1] !== null && typeof x[1] === "object" && !Array.isArray(x[1])) {
        if (depth > 100) {
          return [x[0], ">max-depth"]
        }
        else {
          if (!seen.has(x[1])) {
            seen.add(x[1])
            return [x[0], Object.fromEntries(redactLoggingEntries(Object.entries(x[1]).filter(e => x[1].hasOwnProperty(e[0])), depth + 1, seen))]
          }
          else {
            return [x[0], "{circular-ref}"]
          }
        }
      }
      else if (Array.isArray(x[1])) {
        const j = x[1].map(e => redactLoggingEntries([["", e]], depth + 1, seen).find(g => g[0] === "") || [])
          .map(g => g[1])
        return [x[0], j]
      }
      else {
        return x
      }
    })

  return k
}

export const topLevelCopyObject = (obj: any): Record<string, any> => {
  return Object.fromEntries(
    redactLoggingEntries(Object.entries(obj).filter(x => obj.hasOwnProperty(x[0])), 0, new Set([obj]))
      .map(x => x[1] === null ? [x[0], x[1]] : [x[0], (typeof x[1] === "object") ? "...Object" : x[1]])
  )
}

export const topLevelCopy = (obj: any): Record<string, any> => {
  if (Array.isArray(obj)) {
    if (obj.length > 128) {
      return obj.slice(0, 128).map(x => topLevelCopy(x))
    }
    else {
      return obj.map(x => topLevelCopyObject(x))
    }
  }
  else {
    return topLevelCopyObject(obj)
  }
}