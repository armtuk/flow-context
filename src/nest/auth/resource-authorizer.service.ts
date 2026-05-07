import { Request } from "express"

import { UserOps } from "../../user/model/User";
import { FlowLogging } from "../../flow-logging";
import { TelemetryService } from "../../telemetry/telemetry.service";
import { RequestContext } from "../../web/request-context";

export const resourceAction = {
  read: "read",
  update: "update",
  delete: "delete",
  create: "create"
} as const

export type ResourceActionType = "create" | "update" | "delete" | "read" | string

export abstract class ResourceAuthorizerService<T> extends FlowLogging {
  // Yes this is bad, we can poke anything we want in here very easily - it's a holding value until refactoring.
  public adminRoles: string[] = []

  constructor(telemetryService: TelemetryService) {
    super(telemetryService)
  }

  isAdmin = (context: RequestContext) => {
    const person = context.user()
    if (person) {
      return UserOps.hasOneOfRoles(person, this.adminRoles)
    }
    else return false
  }

  abstract authResource: (action: ResourceActionType) => (context: RequestContext, request: Request) => (t: T) => Promise<boolean>
  abstract authListResource: (action: ResourceActionType) => (context: RequestContext, request: Request) => (t: Array<T>) => Promise<boolean>
}
