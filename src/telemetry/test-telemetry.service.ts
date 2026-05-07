import {Injectable} from "@nestjs/common"
import {TelemetryService} from "./Telemetry.service"
import {TelemetryEvent} from "./model/TelemetryEvent"

@Injectable()
export class TestTelemetryService extends TelemetryService {
  internalRecord: TelemetryEvent[] = []
  namespace = "NestJS/API/Service/test"
  logEvent = (event: TelemetryEvent): Promise<void> => new Promise((resolve) => {
    //console.debug(event)
    this.internalRecord.unshift(event)
    super.logEvent(event)
    resolve()
  })
}