import {AquariusLogging} from "../../AquariusLogging"
import {TelemetryService} from "../telemetry/Telemetry.service"
import {Injectable} from "@nestjs/common"
import {RequestContext} from "./RequestContext"


import {RequestProgressEvent} from "./RequestProgressEvent"

@Injectable()
export class RequestProgressService extends AquariusLogging {

  className = "telemetry:RequestProgressService"

  static defaultRequestProgressTimeout = 1000 * 60 * 20 // 20 minutes

  constructor(public telemetryService: TelemetryService) {
    super(telemetryService)
  }

  progress = (context: RequestContext) => (event: RequestProgressEvent) => {
    this.info(context)(`RequestProgressService : Request progress event - ${event.label}${event.progressGauge === event.progressTarget ? ' Complete' : (event.progressGauge+"/"+event.progressTarget)}`, {requestId: context.requestId, label: event.label, progressGauge: event.progressGauge, progressTarget: event.progressTarget})
    context.requestProgress.progress(event)
  }

  advanceProgress = (context: RequestContext) => (label: string, quantity: number = 1) => {
    if (!context.requestProgress) {
      throw new Error("RequestProgressService : advanceProgress called without requestProgress in context. This should not happen.")
    }
    const event = context.requestProgress.advanceProgress(context)(label, quantity)
    this.info(context)(`RequestProgressService : Request progress event - ${event.label} ${event.progressGauge === event.progressTarget ? ' Complete' : (event.progressGauge+"/"+event.progressTarget)}}`, {requestId: context.requestId, label: event.label, progressGauge: event.progressGauge, progressTarget: event.progressTarget})
  }

  transition = (context: RequestContext) => (completedLabel: string, beginningLabel: string) => {
    this.progress(context)(context.progressComplete(completedLabel))
    this.progress(context)(context.progressBegin(beginningLabel))
  }

  complete = (context: RequestContext) => () => {
    this.info(context)("RequestProgressService : Completing request progress for request", {requestId: context.requestId})
    context.complete()
  }
}