export class RequestProgressEvent {
  constructor(public requestId: string, public label: string, public progressGauge: number = 0, public progressTarget: number = 1) {
  }
}