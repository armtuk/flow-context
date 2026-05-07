import { TelemetryService } from "./telemetry/telemetry.service.ts";
import { conf } from "./conf/application.conf";

import {RequestContext} from "./web/request-context.ts"
import {Dimension, LogLevel} from "./telemetry/model/telemetry-event.ts"
import {Observable, OperatorFunction} from "rxjs"
import {FlowContext} from "./flow/flow.ts";
import {FlowOperatorFunction} from "./flow/flow-operator-function.ts";

export interface FlowLogger {
  className: string
  namespace: string

  telemetry: (context: RequestContext, level: LogLevel) => <Z extends {body: Array<any>}>(namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: Z) => <T>(fn: () => T) => T
  asyncTelemetry: (context: RequestContext, timeout: number, level: LogLevel) => <Z extends {body: Array<any>}>(namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: Z) => <T>(fn: () => Promise<T>) => Promise<T>
  observableTelemetry: (context: RequestContext, timeout: number, level: LogLevel) => <Z extends {body: Array<any>}>(namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: Z) => <T>(fn: () => Observable<T>) => Observable<T>
  operatorFunctionTelemetry: (context: RequestContext, level: LogLevel) => <T>(namespace: string, dimensions: Dimension[], metricName: string, message?: (e: T) => string, payload?: any | ((t: T) => any)) => <U>(fn: (context: RequestContext) => OperatorFunction<T, U>) => OperatorFunction<T, U>
  info: (context: RequestContext) => <T>(message: string, payload?: T) => void
  error: (context: RequestContext) => <T>(message: string, payload?: T) => void
  warn: (context: RequestContext) => <T>(message: string, payload?: T) => void
  exception: (context: RequestContext) => <T>(message: string, payload?: T) => void
  dataError: (context: RequestContext) => <T>(message: string, payload?: T) => void
}

export abstract class FlowLogging implements FlowLogger {
  public abstract className: string
  public namespace = conf.telemetry.namespace

  telemetry: (context: RequestContext, level: LogLevel) => <Z extends {body: Array<any>}>(namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: Z) => <T>(fn: (context: RequestContext) => T) => T
  asyncTelemetry: (context: RequestContext, timeout: number, level: LogLevel) => <Z extends {body: Array<any>}>(namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: Z) => <T>(fn: (context: RequestContext) => Promise<T>) => Promise<T>
  observableTelemetry: (context: RequestContext, timeout: number, level: LogLevel) => (namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: any) => <T>(fn: (context: RequestContext) => Observable<T>) => Observable<T>
  operatorFunctionTelemetry: (context: RequestContext, level: LogLevel) => <T>(namespace: string, dimensions: Dimension[], metricName: string, message?: (e: T) => string, payload?: any | ((t: T) => any)) => <U>(fn: (context: RequestContext) => OperatorFunction<T, U>) => OperatorFunction<T, U>
  contextOperatorTelemetry: <T, U>(namespace: string, dimensions: Dimension[], metricName: string, message?: (e: FlowContext<T>) => string, payload?: any | ((t: FlowContext<T>) => any)) => (op: FlowOperatorFunction<T, U>) => FlowOperatorFunction<T, U>
  info: (context: RequestContext) => <T>(message: string, payload?: T) => void
  error: (context: RequestContext) => <T>(message: string, payload?: T) => void
  warn: (context: RequestContext) => <T>(message: string, payload?: T) => void
  exception: (context: RequestContext) => <T>(message: string, payload?: T) => void
  dataError: (context: RequestContext) => <T>(message: string, payload?: T) => void

  dimensions = (method: string) => {
    /* This happens kind of a lot with static init
    if (!this.className) {
      console.warn("MetricTracker className is not set. Please set the className property in the subclass.")
    }
     */
    return [
      new Dimension("className", this.className),
      new Dimension("methodName", method)
    ]
  }

  constructor(public telemetryService: TelemetryService) {
    this.telemetry = (context: RequestContext, level: LogLevel = "info") => <Z extends {body: Array<any>}>(namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: Z) => <T>(callback: (context: RequestContext) => T): T =>
      telemetryService.withTelemetry(context, level)(namespace, dimensions, metricName, message, payload)(callback)
    this.asyncTelemetry = (context: RequestContext, timeout = conf.telemetry.defaultTimeoutMillis, level: LogLevel = "info") => <Z extends {body: Array<any>}>(namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: Z) => <T>(callback: (context: RequestContext) => Promise<T>): Promise<T> =>
      telemetryService.withAsyncTelemetry(context, timeout, level)(namespace, dimensions, metricName, message, payload)(callback)
    this.observableTelemetry = (context: RequestContext, timeout = conf.telemetry.defaultTimeoutMillis, level: LogLevel = "info") => (namespace: string, dimensions: Dimension[], metricName: string, message?: string, payload?: any) => <T>(callback: (context: RequestContext) => Observable<T>): Observable<T> =>
      telemetryService.withObservableTelemetry(context, timeout, level)(namespace, dimensions, metricName, message, payload)(callback)
    this.operatorFunctionTelemetry = (context: RequestContext, level: LogLevel = "info") => <T>(namespace: string, dimensions: Dimension[], metricName: string, message?: (e: T) => string, payload?: any | ((t: T) => any)) => <U>(callback: (context: RequestContext) => OperatorFunction<T, U>): OperatorFunction<T, U> =>
      telemetryService.withOperatorFunctionTelemetry(context, level)<T, U>(namespace, dimensions, metricName, message, payload)(callback)
    this.contextOperatorTelemetry = <T, U>(namespace: string, dimensions: Dimension[], metricName: string, message?: (e: FlowContext<T>) => string, payload?: any | ((t: FlowContext<T>) => any)) => (op: FlowOperatorFunction<T, U>): FlowOperatorFunction<T, U> =>
      telemetryService.withContextOperatorTelemetry<T, U>(namespace, dimensions, metricName, "info", message, payload)(op)
    this.info = (context: RequestContext) => <T>(message: string, payload?: T) => telemetryService.info(context)(this.namespace, message, payload)
    this.error = (context: RequestContext) => <T>(message: string, payload?: T) => telemetryService.error(context)(this.namespace, message, {errorType: "error", payload: payload})
    this.warn = (context: RequestContext) => <T>(message: string, payload?: T) => telemetryService.warn(context)(this.namespace, message, {errorType: "error", payload: payload})
    this.exception = (context: RequestContext) => <T>(message: string, payload?: T) => telemetryService.error(context)(this.namespace, message, {errorType: "exception", payload: payload})
    this.dataError = (context: RequestContext) => <T>(message: string, payload?: T) => telemetryService.error(context)(this.namespace, message, {errorType: "dataError", payload: payload})
  }


  withTelemetry = (context: RequestContext, level: LogLevel = "info") => (method: string, message?: string, payload?: any) => <T>(fn: (context: RequestContext) => T): T =>
    this.telemetry(context, level)(this.namespace, this.dimensions(method), "invocations", message, payload)<T>(fn)

  withAsyncTelemetry = (context: RequestContext, timeout: number = conf.telemetry.defaultTimeoutMillis, level: LogLevel = "info") => <Z extends {body: Array<any>}>(method: string, message?: string, payload?: Z) => <T>(fn: (context: RequestContext) => Promise<T>): Promise<T> =>
    this.asyncTelemetry(context, timeout, level)(this.namespace, this.dimensions(method), "invocations", message, payload)<T>(fn)

  withObservableTelemetry = (context: RequestContext, timeout: number = conf.telemetry.defaultTimeoutMillis, level: LogLevel = "info") => (method: string, message?: string, payload?: any) => <T>(fn: (context: RequestContext) => Observable<T>): Observable<T> =>
    this.observableTelemetry(context, timeout, level)(this.namespace, this.dimensions(method), "invocations", message, payload)<T>(fn)

  withOperatorTelemetry = (context: RequestContext, level: LogLevel = "info") => <T>(method: string, messageFmt?: (e: T) => string, payload?: any | ((t: T) => any)) => <U>(fn: (context: RequestContext) => OperatorFunction<T, U>): OperatorFunction<T, U> =>
    this.operatorFunctionTelemetry(context, level)<T>(this.namespace, this.dimensions(method), "invocations", messageFmt, payload)<U>((context) => fn(context))

  withContextOperatorTelemetry = <T>(method: string, messageFmt?: (e: FlowContext<T>) => string, payload?: any | ((t: FlowContext<T>) => any)) => <U>(op: FlowOperatorFunction<T, U>): FlowOperatorFunction<T, U> => {
    return this.contextOperatorTelemetry<T, U>(this.namespace, this.dimensions(method), "invocations", messageFmt && ((x) => messageFmt(x)), payload)(op)
  }
}