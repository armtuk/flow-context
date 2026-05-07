import { Subject } from "rxjs"
import { RequestProgressEvent } from "./request-progress-event"
import { RequestContext } from "./request-context"


export class RequestProgress {
  className = "telemetry:RequestProgress"
  subject: Subject<RequestProgressEvent> = new Subject<RequestProgressEvent>()
  progressMap: Record<string, RequestProgressEvent> = {}
  events: RequestProgressEvent[] = []
  progressGauge: number = 0
  progressTarget: number = 100
  isComplete: boolean = false

  static defaultRequestProgressTimeout = 1000 * 60 * 20 // 20 minutes

  constructor(public requestId: string, public timeout: number = RequestProgress.defaultRequestProgressTimeout) {
  }

  progress(event: RequestProgressEvent) {
    this.progressMap[event.label] = event
    this.events.push(event)
    this.progressGauge += 1
    if (this.progressGauge > this.progressTarget) {
      this.progressTarget = this.progressGauge
    }
    this.subject.next(event)
    return event
  }

  advanceProgress(context: RequestContext) {
    return (label: string, quantity: number = 1) => {
      const event = this.progressMap[label] || new RequestProgressEvent(context.requestId, label, 0, quantity)
      event.progressGauge += quantity
      this.subject.next(event)
      return event
    }
  }

  complete() {
    this.isComplete = true
    this.subject.complete()
  }
}

export const progressEvent = (context: RequestContext) => (label: string, progressGauge: number = 0, progressTarget: number = 1) => {
  return context.progressEvent(label, progressGauge, progressTarget)
}
