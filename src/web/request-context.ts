import { Request } from "express"
import { urlFromRequest } from "../util/urlUtil.ts"
import { CallExecutionRecord } from "../telemetry/model/external/execution-path.ts"

import { User } from "../user/model/User.ts";
import { RequestProgress } from "./request-progress.ts";
import { RequestProgressEvent } from "./request-progress-event.ts";

export const rumSessionIdHeaderKey = "x-rum-session-id"
export const requestIdHeaderKey = "x-request-id"

export interface AsyncCallStack {
  stackFrameName: string
  callExecutionRecord: CallExecutionRecord
  syncStack: string[]
}

export abstract class RequestContextBase<TSelf extends RequestContextBase<TSelf>> {
  public abstract startTime: Date

  public asyncExecutionStack: AsyncCallStack[] = []
  public asyncPathExecutionRecord: Record<string, CallExecutionRecord> = {}
  public asyncCardinalityExecutionRecord: Record<string, CallExecutionRecord> = {}
  public abstract requestProgress: RequestProgress

  derived = (): TSelf => {
    const newContext = Object.assign(Object.create(this), this)
    newContext.asyncExecutionStack = []
    newContext.asyncPathExecutionRecord = {}
    newContext.asyncCardinalityExecutionRecord = {}
    // TODO I think we just want to shuffle it along...
    newContext.requestProgress = this.requestProgress // new RequestProgress(this.requestProgress.requestId, this.requestProgress.timeout)

    return newContext
  }
}

export class RequestContext extends RequestContextBase<RequestContext> {
  className = "telemetry:RequestContext"

  headersAllowList = [
    "content-type", "accept", "accept-encoding", "accept-language", "cache-control", "connection", "host", "origin", "referer", "user-agent", "x-requested-with",
    "x-forwarded-for",
    rumSessionIdHeaderKey, requestIdHeaderKey
  ]

  public startTime: Date
  public requestProgress: RequestProgress

  public keyStore: Record<string, any> = {}

  public syncSerials: number[] = []

  constructor(public requestId: string, public rumSessionId: string | undefined = undefined, public request: Request | undefined = undefined, public requestOperationName: string | undefined = undefined) {
    super()
    this.startTime = new Date()
    this.requestProgress = new RequestProgress(requestId)
  }

  offsetMillis(date: Date) {
    return date.getTime() - this.startTime.getTime()
  }

  user = (): User | undefined => { return undefined }

  setKey(key: string, value: any) {
    this.keyStore[key] = value
  }

  getKey<T>(key: string): T {
    return this.keyStore[key] as T
  }

  registerSyncSerial(serial: number) {
    this.syncSerials.push(serial)
  }

  deregisterSyncSerial(serial: number) {
    this.syncSerials = this.syncSerials.filter(x => x !== serial)
  }

  asLoggingPayload() {
    const headerEntries = this.request?.headers ? Object.entries(this.request.headers) as [string, string | string[] | undefined][] : []

    const url: URL | undefined = urlFromRequest(this.request!)

    return {
      requestId: this.requestId,
      requestOperationName: this.requestOperationName,
      asyncStack: this.asyncExecutionStack,
      rumId: headerEntries.find(x => x[0].toLowerCase() === rumSessionIdHeaderKey)?.[1] || "",
      startTime: this.startTime,
      offsetMillis: this.offsetMillis(new Date()),
      rumSessionId: this.rumSessionId,
      user: undefined,
      keyStoreProperties: Object.keys(this.keyStore),
      request: {
        url: this.request?.url,
        path: url?.pathname,
        hostname: url?.hostname,
        params: this.request?.params,
        headers: headerEntries.filter(x => this.headersAllowList.includes(x[0].toLowerCase()))
      },
      stackTrace: this.buildFullStackTrace()
    }
  }

  buildFullStackTrace(): string[] {
    return this.asyncExecutionStack.toReversed().flatMap(x => [...x.syncStack, `Async: ${x.stackFrameName}`])
  }

  mergeTo<A extends RequestContext>(outerContext: A): RequestContext {
    // TODO really gotta figure this all out somehow - logging context can be called in a 1 to n cardinality, so this gets called for every element. But the complete() function on subscription doesn't have the last value.
    //TelemetryService.mergeStack(outerContext, this)

    Object.keys(this.keyStore).forEach(k => {
      // TODO more efficient to make this a diff?
      outerContext.setKey(k, this.getKey(k))
    })

    return outerContext
  }

  progressEvent = (label: string, progressGauge: number = 0, progressTarget: number = 1): RequestProgressEvent => {
    return new RequestProgressEvent(this.requestId, label, progressGauge, progressTarget)
  }

  progressBegin = (label: string, progressTarget: number = 1): RequestProgressEvent => {
    return new RequestProgressEvent(this.requestId, label, 0, progressTarget)
  }

  progressComplete = (label: string): RequestProgressEvent => {
    return new RequestProgressEvent(this.requestId, label, 1, 1)
  }

  complete = () => {
    this.requestProgress.complete()
  }
}
