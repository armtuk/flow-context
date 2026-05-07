import {
  AuthAttempted,
  AuthContext, authProviders,
  AuthScopes,
  JWTAuthSuccessful
} from "../Authentication.service"
import {JwtPayload} from "jsonwebtoken"
import {conf} from "../../../conf/application.conf"
import {jwtDecode} from "jwt-decode"
import {Authorizer} from "../Authorizer"
import {TelemetryService} from "../../telemetry/Telemetry.service"
import {Injectable} from "@nestjs/common"
import {Request} from "express"
import {Result} from "../../common/Result"
import {Observable, of} from "rxjs"
import {FlowContext} from "../../common/observable/Flow"
import {emptyTypeCallStack} from "../../common/TypeCallStack"
import {AquariusOperatorFunction} from "../../common/observable/AquariusOperatorFunction"
import {mergeMap} from "rxjs/operators"

@Injectable()
export class S2SBearerAuthorizer extends Authorizer {
  id = "auth0S2SBearerToken"
  className = "S2SBearerAuthorizer"

  constructor(telemetryService: TelemetryService) {
    super(telemetryService)
  }

  withAuthorization = <T>(scopes: AuthScopes, f: (context: AuthContext<AuthAttempted>) => Observable<FlowContext<Result<T>>>): AquariusOperatorFunction<Request, Result<T>> =>
    this.withContextOperatorTelemetry("S2SBearerAuthorizer:withAurhtorization", () => "Attempting to authorize with S2S Bearer Token", {scopes})(
    op$ => op$.pipe(
      mergeMap((fc: FlowContext<Request>) => {
        const request = fc.data
        const context = fc.context
        const jwtHeader = request.header(conf.auth.headerName)
        if (!jwtHeader || !jwtHeader.startsWith("Bearer ")) {
          this.info(context)("No bearer token found")
          return of(fc.apply(Result.Unauthorized(context)<T>("No bearer token found")))
        }
        const decode = (jwt: string): JwtPayload => {
          if (conf.auth.ignoreExpired) {
            return jwtDecode(jwt)
          } else {
            return this.tokenVerifier(jwt)
          }
        }
        const jwt = decode(jwtHeader.slice(7))
        // Scope check
        if (jwt.aud !== conf.auth.s2saud) {
          return of(fc.apply(Result.Unauthorized(context)<T>("Invalid audience given for an s2s token: " + jwt.aud)))
        }
        if (scopes.length > 0) {
          const jwtScopes = jwt.scope.split(" ")
          if (scopes.find(x => !jwtScopes.includes(x))) {
            this.error(context)("Insufficient Scopes: " + scopes.join(" ") + " required")
            return of(fc.apply(Result.Unauthorized(context)<T>("Insufficient Scopes: " + scopes.join(" ") + " required")))
          }
        }

        return f(new AuthContext(context.requestId, new JWTAuthSuccessful(jwt, authProviders.auth0S2SBearerToken, jwt.scope.split(" ")), undefined, context.asyncExecutionStack, context.asyncPathExecutionRecord, context.asyncCardinalityExecutionRecord))
      })
    )
  )
}