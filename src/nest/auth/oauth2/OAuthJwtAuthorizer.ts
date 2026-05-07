import {Authorizer} from "../Authorizer"
import {
  AuthAttempted,
  AuthContext,
  AuthScopes, JWTAuthenticated,
  JWTAuthSuccessful
} from "../Authentication.service"
import {JwtPayload} from "jsonwebtoken"
import {conf} from "../../../conf/application.conf"
import {
  Injectable,
} from "@nestjs/common"
import {TelemetryService} from "../../telemetry/Telemetry.service"
import {UserRoleAuthorizerService} from "./UserRoleAuthorizer.service"
import {Request} from "express"
import {ContextResult, Result} from "../../common/Result"
import {RequestContext} from "../../common/RequestContext"
import { jwtDecode } from "jwt-decode"
//import {AzureAuthorizer} from "../azure/AzureAuthorizer"
import {OAuthAuthorizer} from "./OAuthAuthorizer"
import {
  concatMap,
  defaultIfEmpty,
  filter, from, map,
  Observable,
  take
} from "rxjs"
import {tokenVerifier} from "../auth0/auth0"
import {FlowContext} from "../../common/observable/Flow"
import {emptyTypeCallStack} from "../../common/TypeCallStack"
import {Flow} from "../../common/observable/Flow"
import {AquariusOperatorFunction} from "../../common/observable/AquariusOperatorFunction"
import { OAuthUserService } from "./OAuthUser.service";

export const decode = (jwt: string): JwtPayload => {
  if (conf.auth.ignoreExpired) {
    // In test mode Decode but don't verify
    //return decodeLISAAuth0JWT(jwt)
    return jwtDecode(jwt)
  }
  else {
    //return userTokenValidator.parse(this.tokenVerifier(jwt))
    return tokenVerifier(jwt)
  }
}


@Injectable()
export class OAuthJwtAuthorizer extends Authorizer {
  id = "auth0SSO"
  className = "OAuthJwtAuthorizer"

  authorizerChain: OAuthAuthorizer[]

  constructor(telemetryService: TelemetryService,
              private userRoleAuthorizer: UserRoleAuthorizerService,
              //private azureAuthorizer: AzureAuthorizer,
              private oauthUserService: OAuthUserService
  ) {
    super(telemetryService)
    this.authorizerChain = [this.userRoleAuthorizer]
  }


  withAuthorizerChain = <E extends JWTAuthenticated>(scopes: AuthScopes) => <T>(f: (context: AuthContext<E>) => Observable<FlowContext<Result<T>>>): AquariusOperatorFunction<RequestContext, Result<T>> =>
    (op$: Observable<FlowContext<RequestContext>>) => op$.pipe(
      concatMap(inner =>
        inner.from(this.authorizerChain).pipe(
          Flow.concatMap(x => x.data.authorize(inner.data as AuthContext<E>, scopes)),
          filter(x => x.data.authAttempted.isSuccess),
          // Only take the first successful authorizer
          take(1),
          defaultIfEmpty(ContextResult.Unauthorized(inner.context)<T>("Unauthorized - no authorizer found"))
        )
      ),
      concatMap(x =>
        from(f(x.data as AuthContext<E>)).pipe(
          defaultIfEmpty(ContextResult.InternalServerError(x.context)<T>("Controller body returned no result"))
        )
      )
    )

  withAuthorization = <T>( scopes: AuthScopes,
    callback: (context: AuthContext<AuthAttempted>) => Observable<FlowContext<Result<T>>>
  ): AquariusOperatorFunction<Request, Result<T>> => this.withContextOperatorTelemetry("lisaJWTAuthorizer:withAuthorization", () => "Attempting to authorize with Lisa JWT", { scopes })(
    op$ => op$.pipe(
      concatMap((fc: FlowContext<Request>) => {
        const request = fc.data
        const context = fc.context
        const header = request.header(conf.auth.headerName)
        if (!header || !header.startsWith("Bearer")) {
          return fc.of(Result.Unauthorized(context)<T>("No bearer token found"))
        }
        const jwt = decode(header.slice(7))

        return fc.from(this.oauthUserService.jwtTokenToUser(context)(jwt)).pipe(
          map(userFC => {
            const authContext = AuthContext.fromRequestContext(userFC.context, new JWTAuthSuccessful(jwt, "auth0SSO", []), userFC.data)
            return new FlowContext(authContext, authContext, fc.typeCallStack, fc.flowStack) // TODO this looks stupid... what gives here - are we really in a FlowContext context?
          }),
          this.withAuthorizerChain(scopes)(callback),
          defaultIfEmpty(new FlowContext(fc.context, Result.Unauthorized(context)<T>("No valid authorizer found"), emptyTypeCallStack, fc.flowStack))
        )
      }),
    )
  )
}