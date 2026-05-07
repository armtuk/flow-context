import { Injectable } from "@nestjs/common";
import { AquariusLogging } from "../../../AquariusLogging";
import { TelemetryService } from "../../telemetry/Telemetry.service";
import {
  roleAssignmentValidator,
  roleValidator,
  User,
  userValidator
} from "../../../user/model/User";
import { RequestContext } from "../../common/RequestContext";
import { JwtPayload } from "jsonwebtoken";

@Injectable()
export class OAuthUserService extends AquariusLogging {
  className = "OAuthUserService";

  constructor(telemetryService: TelemetryService) {
    super(telemetryService);
  }

  jwtTokenToUser = (context: RequestContext) => (jwtPayload: JwtPayload): Promise<User> => {
    return new Promise((resolve, reject) => {
      try {
        const payload = jwtPayload

        return userValidator.parse({
          id: payload.sub,
          email: payload.email,
          firstName: payload.given_name,
          lastName: payload.family_name,
          roleAssignments: (payload.scopes as string).split(" ").map(x => roleAssignmentValidator.parse({
            role: roleValidator.parse({
              roleId: x,
              roleName: x,
              roleDomain: "oauth",
              createdTimestamp: new Date(payload.iss || "0"),
              updatedTimestamp: new Date()
            })
          }))
        })
      } catch (error) {
        this.error(context)("Failed to decode JWT", error);
        reject(new Error("Invalid JWT token"));
      }
    });
  }
}