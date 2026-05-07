import { TelemetryService } from "../telemetry/telemetry.service"
import { S2SBearerAuthorizer } from "./auth/auth0/S2SBearerAuthorizer"
import { AuthenticationService } from "./auth/authentication.service"
import { GraphResponseDecoder } from "./auth/azure/DecodeGraphResponse"
import { NoneAuthorizer } from "./auth/none.authorizer"
import { OAuthJwtAuthorizer } from "./auth/oauth2/OAuthJwtAuthorizer"
import { OAuthUserService } from "./auth/oauth2/OAuthUser.service"
import { UserRoleAuthorizerService } from "./auth/oauth2/UserRoleAuthorizer.service"
import { StandardAuthenticationService } from "./auth/standard-authentication.service"
import { LoggingInterceptor } from "./logging.interceptor"
import { RequestProgressService } from "./request-progress.service"

import { APP_INTERCEPTOR } from "@nestjs/core"

export const interceptors = [
  {
    provide: APP_INTERCEPTOR,
    useClass: LoggingInterceptor,
  }
]


export const AuthProviders = [UserRoleAuthorizerService,
  S2SBearerAuthorizer, NoneAuthorizer, GraphResponseDecoder, OAuthJwtAuthorizer, OAuthUserService,
  {
    provide: AuthenticationService,
    useClass: StandardAuthenticationService
  }, TelemetryService]


export const CommonProviders = [FlowValidatorPipe, SlowTracer, HeartbeatService, SynchronizationService, TelemetryService, CacheHelperService, { provide: RateLimitService, useClass: RxRateLimitService }, RequestProgressService]

export const FlowSystemProviders = [...AuthProviders, ...CommonProviders]

export const TestFixtureProviders = []

export default FlowSystemProviders
