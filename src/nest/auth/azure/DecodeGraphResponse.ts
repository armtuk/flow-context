import {Injectable} from "@nestjs/common"
import {AquariusLogging} from "../../../AquariusLogging"
import {TelemetryService} from "../../telemetry/Telemetry.service"
import {ZodTypeAny} from "zod"
import {userValidator} from "./model/MicrosoftUsersGraph"

@Injectable()
export class GraphResponseDecoder extends AquariusLogging {
  className = "GraphResponseDecoder"

  validatorMap: Record<string, ZodTypeAny> = {
    "https://graph.microsoft.com/v1.0/$metadata#users/$entity": userValidator
  }

  constructor(telemetryService: TelemetryService) {
    super(telemetryService)
  }

  decode = (body: any) => {
    const validator = this.validatorMap[body["@odata.context"]]
    if (validator) {
      validator.parse(body)
    }
    else {
      throw new Error("No validator found for " + body["@odata.context"])
    }
  }
}