import { Injectable } from "@nestjs/common";
import { AquariusLogging } from "../../../AquariusLogging";
import {TelemetryService, topLevelCopy} from "../../telemetry/Telemetry.service"
import {
  AuthAttempted,
  AuthContext,
  AuthorizationFailed,
  AuthScopes,
  filterToSimpleStringScopes,
  JWTAuthSuccessful
} from "../Authentication.service"

import {OAuthAuthorizer} from "./OAuthAuthorizer"
import {JwtPayload} from "jsonwebtoken"
import { User } from "../../../user/model/User";

export class CenterRoleAuthSuccessful extends JWTAuthSuccessful {
  constructor(public payload: string | JwtPayload, public roleMatched: string) {
    super(payload, "auth0SSO", [])
  }

  static fromAuthContext = (auth: AuthContext<JWTAuthSuccessful>, roleMatched: string) => {
    return new AuthContext(auth.requestId, new CenterRoleAuthSuccessful(auth.authAttempted.payload, roleMatched), auth.user(), auth.asyncExecutionStack, auth.asyncPathExecutionRecord, auth.asyncCardinalityExecutionRecord)
  }
}

@Injectable()
export class UserRoleAuthorizerService extends AquariusLogging implements OAuthAuthorizer {
  className = "LisaCenterRoleAuthorizer"
  constructor(telemetryService: TelemetryService) {
    super(telemetryService)
  }

  authorize = (authContext: AuthContext<JWTAuthSuccessful>, scopes: AuthScopes): Promise<AuthContext<AuthAttempted>> => this.withAsyncTelemetry(authContext)("authorize", "Attempting to authorize user", {scopes: scopes, body: [topLevelCopy(authContext)]})((context) => {
      const u = authContext.user()
      if (!u) {
        return Promise.resolve(new AuthContext(authContext.requestId, new AuthorizationFailed(), undefined, authContext.asyncExecutionStack, authContext.asyncPathExecutionRecord, authContext.asyncCardinalityExecutionRecord))
      }
      else {
        // If there are no scopes set, then simply being authenticated is sufficient
        if (scopes.length === 0) {
          return Promise.resolve(authContext)
        }
        else {
          const matched = filterToSimpleStringScopes(scopes).find(x => this.hasRole(u, x))
          if (matched) {
            return Promise.resolve(CenterRoleAuthSuccessful.fromAuthContext(authContext, matched))
          }
          else {
            return Promise.resolve(new AuthContext(authContext.requestId, new AuthorizationFailed(), u, authContext.asyncExecutionStack, authContext.asyncPathExecutionRecord, authContext.asyncCardinalityExecutionRecord))
          }
        }
      }
  })

  hasRole = (person: User, roleName: string) => person.roleAssignments.map(x => x.role.roleName).includes(roleName)
}