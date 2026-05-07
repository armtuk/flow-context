import {Injectable} from "@nestjs/common"
import {TelemetryService, topLevelCopy} from "../../telemetry/Telemetry.service"
import {RequestContext} from "../../common/RequestContext"
import {
  AuthContext,
  AuthenticationFailed,
  AuthScopes, JWTAuthSuccessful
} from "../Authentication.service"
import {conf} from "../../../conf/application.conf"
/*
import {getMicrosoftLoginToken} from "landmark-core-api/azure/MicrosoftGraphAuth"
import {MicrosoftGraphApiDefinitions as APIs} from "landmark-core-api/azure/MicrosoftLoginApiDefinitions"
import {memberOfValidator, MicrosoftUser, MicrosoftUserMemberOf, userValidator} from "./model/MicrosoftUsersGraph"
import {OAuthAuthorizer} from "../oauth2/OAuthAuthorizer"
import {AquariusLogging} from "../../../AquariusLogging"
import {JwtPayload} from "jsonwebtoken"
import {withRetry} from "../../util/promiseUtil"
import {AquariusOperatorFunction} from "../../common/observable/AquariusOperatorFunction"
import {mergeMap, of} from "rxjs"
import {FlowContext} from "../../common/observable/Flow"
import { roleDomains, User, UserOps } from "../../../user/model/User";

export class AzureAuthSuccessful extends JWTAuthSuccessful {
  constructor(public payload: string | JwtPayload, public roleMatched: string) {
    super(payload, "auth0SSO", [])
  }

  static fromAuthContext = (auth: AuthContext<JWTAuthSuccessful>, roleMatched: string) => {
    return new AuthContext(auth.requestId, new AzureAuthSuccessful(auth.authAttempted.payload, roleMatched), auth.user(), auth.asyncExecutionStack, auth.asyncPathExecutionRecord, auth.asyncCardinalityExecutionRecord)
  }
}


@Injectable()
export class AzureAuthorizer extends AquariusLogging implements OAuthAuthorizer {
  className = "AzureAuthorizer"
  token: string
  tokenLastFetchDate: Date
  initPromise: Promise<void>

  roleTypeName = "azureEntra"

  constructor(telemetryService: TelemetryService) {
    super(telemetryService)

    if (conf.auth.entra?.tenantId !== undefined) {
      this.initPromise = getMicrosoftLoginToken(
        conf.auth.entra.clientId,
        conf.auth.entra.clientSecret,
        conf.auth.entra.tenantId!
      ).then((token) => {
        this.token = token;
        this.tokenLastFetchDate = new Date();
      });
    }
    else {
      this.initPromise = Promise.resolve()
    }
  }

  withAwaitedInit = (context: RequestContext) => <T>(f: () => Promise<T>): Promise<T> => this.initPromise.then(() => f())

  // WARNING - this method uses fall-through failure to prevent writing out a PILE of else statements - maybe a bad idea
  authorize = (authContext: AuthContext<JWTAuthSuccessful>, scopes: AuthScopes) => this.withAwaitedInit(authContext)(() =>
    this.withAsyncTelemetry(authContext)("authorize", "AzureAuthorizer: Attempting to authorize", {scopes, body: [topLevelCopy(authContext.user)]})((context) => {
      const user = authContext.user()
      if (user) {
        const domainRoles = UserOps.rolesForDomain(user, roleDomains.azureEntra)
          // No scopes means that as long as we have authentication we're good
          if (scopes.length === 0) {
            return Promise.resolve(authContext)
          }
          else {
            const match = domainRoles.find(x => scopes.includes(x.role.roleName))
            if (match) {
              return Promise.resolve(AzureAuthSuccessful.fromAuthContext(authContext, match.role.roleName))
            }
          }
      }

      return Promise.resolve(new AuthContext(authContext.requestId, new AuthenticationFailed(), user, context.asyncExecutionStack, context.asyncPathExecutionRecord, context.asyncCardinalityExecutionRecord))
    })
  )

  exception404ToNull = (context: RequestContext) => (err: any) => {
    if (err.httpStatus === 404) return null
    else {
      this.error(context)(`exception404ToNull - Unexpected error ${err.message}`, {error: err})
      if (this.tokenLastFetchDate.getTime() < (Date.now() - 1000 * 60 * 60)) {
        this.info(context)("Exception for fetching Azure data, maybe the token expired, trying to fetch new token.")
        getMicrosoftLoginToken(conf.auth.entra!.clientId, conf.auth.entra!.clientSecret, conf.auth.entra!.tenantId).then(token => {
          this.token = token
          this.tokenLastFetchDate = new Date()
        })
      }
      throw err
    }
  }

  userDetailsByEmail = (context: RequestContext) => (email: string) => this.withAwaitedInit(context)(() => {
    return withRetry("azureUserLookup")(3, 2000)<MicrosoftUser | null>((t: MicrosoftUser) => {
      return t === null || t?.id !== undefined
    }, () => {
      return api<MicrosoftUser>({
        ...APIs.user.get({jwtToken: this.token})(email),
        validator: userValidator
      }).then(res => res.data)
        .catch(this.exception404ToNull(context))
    })
  })

  userPermissionsById = (context: RequestContext) => (id: string): Promise<MicrosoftUserMemberOf | null> => this.withAwaitedInit(context)(() => {
    return api<MicrosoftUserMemberOf>({
      ...APIs.user.memberOf({jwtToken: this.token})(id),
      validator: memberOfValidator
    }).then<MicrosoftUserMemberOf>((res: APISuccessResponse<MicrosoftUserMemberOf>) => {
      if (res) {
        return res.data
      } else {
        throw new Error("Empty result")
      }
    })
      .catch(this.exception404ToNull(context))
  })

  enhanceUser = (): AquariusOperatorFunction<User, User> =>
    this.withContextOperatorTelemetry("enhanceUser", (fc: FlowContext<User>) => `AzureAuthorizer enhancing user ${fc.data.id} with roles`, (fc: FlowContext<User>) => ({body: [topLevelCopy(fc.data)]}))(
      p$ => p$.pipe(
        mergeMap(inner => {
          if (inner.data.email) {
            return this.userDetailsByEmail(inner.context)(inner.data.email).then(azureUser =>
              azureUser ? this.userPermissionsById(inner.context)(azureUser.id).then(roles => {
                if (roles) {
                  inner.data.roleAssignments = roles.value.filter(x => x.displayName.toLowerCase().startsWith("it") || x.displayName.toLowerCase().startsWith("lisa"))
                }
                else {
                  this.error(inner.context)(`No roles object present for ${inner.data.email} - this should be impossible`, {user: inner.data})
                }
                return inner
              }) : inner
            )
          }
          else {
            return of(inner)
          }
        })
      )
  )

}

 */