import {RequestContext} from "../../common/RequestContext"
import {conf} from "../../../conf/application.conf"
import {sanitizePayload} from "../Telemetry"
import {AquariusLogger} from "../../../AquariusLogging"
import { Optional } from "../../lib/Optional";

export type LogLevel = "info" | "warn" | "debug" | "error"

export abstract class TelemetryEvent {
  abstract requestContext: RequestContext
  abstract namespace: string
  abstract dimensions: Dimension[]
  abstract status: string
  abstract executionTimestamp: Date
  abstract message?: string
  abstract payload?: any
  contextTimeOffset: number | undefined
  contextStarted: Date | undefined

  constructor() {
  }

  className() {
    return Optional.apply(this.dimensions.find(d => d.name === "className")?.value).getOrElse("")
  }

  methodName() {
    return Optional.apply(this.dimensions.find(d => d.name === "methodName")?.value).getOrElse("")
  }

}

export class SuccessTelemetryEvent extends TelemetryEvent {
  status = "success"
  truncated: boolean = false

  constructor(public requestContext: RequestContext, public level: LogLevel = "info", public namespace: string, public dimensions: Dimension[], public executionTimestamp: Date, public executionTimeMillis: number,
              public message?: string, public payload?: any, public result?: any) {
    super()

    if (conf.telemetry.logPayloads && payload) {
      const p = sanitizePayload(payload)
      const r = sanitizePayload(result)

      this.result = r && {...r[0], "resultTruncated": r[1]}
      this.payload = p && {...p[0], "payloadTruncated": p[1]}
    }
    else {
      this.result = {payloadLoggingDisabled: true}
      this.payload = {payloadLoggingDisabled: true}
    }


    this.contextStarted = this.requestContext.startTime
    this.contextTimeOffset = this.executionTimestamp.getTime() - this.contextStarted.getTime()
  }
}

export class MessageTelemetryEvent extends TelemetryEvent {
  status = "info"
  executionTimestamp: Date

  constructor(public requestContext: RequestContext, public namespace: string, public dimensions: Dimension[], public message?: string, public payload?: any) {
    super()
    this.executionTimestamp = new Date()
  }
}

export class WarnTelemetryEvent extends TelemetryEvent {
  status = "warn"
  executionTimestamp: Date

  constructor(public requestContext: RequestContext, public namespace: string, public dimensions: Dimension[], public message?: string, public payload?: any) {
    super()
    this.executionTimestamp = new Date()
  }
}

export class FailureTelemetryEvent extends TelemetryEvent {
  status = "error"
  truncated: boolean = false

  constructor(public requestContext: RequestContext, public namespace: string, public dimensions: Dimension[], public executionTimestamp: Date, public executionTimeMillis: number, public error: Error,
              public message?: string, public payload?: any) {
    super()

    if (conf.telemetry.logPayloads) {
      const p = sanitizePayload(payload)

      this.payload = p && {...p[0], "payloadTruncated": p[1]}
      this.truncated = (p && p[1]) || false
    }
    else {
      this.payload = {payloadLoggingDisabled: true}
    }
  }
}

export class Dimension {
  constructor(public name: string, public value: string) {
  }

  static fromMetricClass(instance: AquariusLogger, method: string): Dimension[] {
    return [
      new Dimension("className", instance.className),
      new Dimension("methodName", method)
    ]
  }
}

export const dimensions = {
  observable: new Dimension("telemetryType", "observable"),
  promise: new Dimension("telemetryType", "promise"),
  subscribe: new Dimension("observableLifecycle", "subscribe"),
  firstEvent: new Dimension("observableLifecycle", "started"),
  complete: new Dimension("observableLifecycle", "complete"),
} as const