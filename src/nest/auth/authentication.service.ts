import { Request } from "express"
import { JwtPayload } from "jsonwebtoken"
import { HttpStatus } from "@nestjs/common"
import { FlowLogging } from "../../flow-logging.ts"
import { TelemetryService, topLevelCopy } from "../../telemetry/telemetry.service.ts"
import { AsyncCallStack, RequestContext } from "../../web/request-context.ts"
import { CallExecutionRecord } from "../../telemetry/model/external/execution-path.ts"
import { ObservableInput } from "rxjs"
import { FlowContext } from "../../flow/flow.ts"
import { User } from "../../user/model/User";
import { FlowOperatorFunction } from "../../flow/flow-operator-function.ts"
import { Result } from "../../flow/web/result.ts"
import { RequestProgress } from "../../web/request-progress.ts"

export const authProviders = {
  none: "none",
  auth0SSO: "auth0SSO",
  auth0S2SBearerToken: "auth0S2SBearerToken"
} as const
export type ValidAuthProvider = keyof typeof authProviders

export type ScopeMatcher = (user: User) => (scopes: string[], params: any[]) => boolean

export type AuthScopes = (string | ScopeMatcher)[]

export type ResourceAuthChecker<T> = (context: RequestContext) => (t: T) => Promise<boolean>
export const noResourceAuthChecker: ResourceAuthChecker<any> = () => () => Promise.resolve(true)

export const noScopes = []

export const filterToSimpleStringScopes = (scopes: AuthScopes): string[] => scopes.filter(x => typeof x === "string") as string[]
export const filterToFunctionScopes = (scopes: AuthScopes): ScopeMatcher[] => scopes.filter(x => typeof x !== "string") as ScopeMatcher[]

export const simpleStringScopeMatcher = (user: User) => (scopes: string[], params: string[] = []) =>
  scopes.find(scope => user!.roleAssignments.map(x => x.role.roleName).includes(scope))

export type AuthDecoratorType = <T>(providers: ValidAuthProvider[],
  scopes: AuthScopes,
  resourceAuthChecker?: ResourceAuthChecker<T>) =>
  (callback: ((authContext: AuthContext<AuthAttempted>) => ObservableInput<FlowContext<Result<T>>>)) => FlowOperatorFunction<Request, Result<T>>;

export abstract class AuthAttempted {
  constructor(public isSuccess: boolean, public isAuthed: boolean, public httpStatus: number) { }
}

export class JWTAuthenticated extends AuthAttempted {
  public jwtPayload: JwtPayload

  constructor(public payload: string | JwtPayload) {
    super(true, false, HttpStatus.UNAUTHORIZED)
    if (payload.hasOwnProperty("exp")) {
      this.jwtPayload = payload as JwtPayload
      this.payload = "jwtPayload"
    }
  }
}

export class JWTAuthSuccessful extends JWTAuthenticated {
  constructor(public payload: string | JwtPayload, public provider: ValidAuthProvider, public authedScopes: string[] = []) {
    super(payload)
    this.isAuthed = true
    this.httpStatus = HttpStatus.OK

    if (payload.hasOwnProperty("exp")) {
      this.jwtPayload = payload as JwtPayload
      this.payload = "jwtPayload"
    }
  }
}

export class AuthenticationNotAttempted extends AuthAttempted {
  constructor(public message: string = "Authentication not attempted") {
    super(true, false, HttpStatus.OK)
  }
}

export class AuthenticationAbsent extends AuthAttempted {
  constructor() {
    super(false, false, HttpStatus.UNAUTHORIZED)
  }
}

export class AuthenticationFailed extends AuthAttempted {
  constructor() {
    super(false, false, HttpStatus.UNAUTHORIZED);
  }
}

export class AuthorizationFailed extends AuthAttempted {
  constructor() {
    super(false, false, HttpStatus.FORBIDDEN);
  }
}

export class AuthContext<T extends AuthAttempted> extends RequestContext {
  // reflex here is to have T be strongly typed, but this comes with some issues. Might just be better to have it be the super class AuthAttempted and leave it there.
  // This shows up as an issue particularly for NoneAuthorizer which can ONLY product AuthContext<AuthNotAttempted>.
  // Some methods genuinely require an Auth available context, and we generally value avoiding guard clauses where possible.
  constructor(requestId: string, public authAttempted: T, public authUser: User | undefined, asyncExecutionStack: AsyncCallStack[], asyncPathExecutionRecord: Record<string, CallExecutionRecord>, asyncCardinalityExecutionRecord: Record<string, CallExecutionRecord>) {
    super(requestId)
    this.requestProgress = new RequestProgress(requestId)
    this.asyncExecutionStack = asyncExecutionStack
    this.asyncPathExecutionRecord = asyncPathExecutionRecord
    this.asyncCardinalityExecutionRecord = asyncCardinalityExecutionRecord
  }

  override user = (): User | undefined => { return this.authUser }

  asLoggingPayload = (): any => {
    return {
      ...super.asLoggingPayload(),
      keyStoreProperties: Object.keys(this.keyStore),
      user: {
        id: this.user()?.id,
        emailAddress: this.user()?.email,
        roleAssignments: this.user()?.roleAssignments,
        otherPropertyCount: Object.entries(this.user || {}).length
      },
      authAttempted: {
        ...topLevelCopy(this.authAttempted),
        jwtPayload: topLevelCopy(this.authAttempted)["jwtPayload"] ? "<Present>" : undefined
      }
    }
  }

  static fromRequestContext = <T extends AuthAttempted>(context: RequestContext, auth: T, person: User | undefined) => {
    const newContext = new AuthContext(context.requestId, auth, person, context.asyncExecutionStack, context.asyncPathExecutionRecord, context.asyncCardinalityExecutionRecord)

    newContext.requestProgress = context.requestProgress
    newContext.startTime = context.startTime
    newContext.keyStore = context.keyStore

    return newContext
  }

  mergeTo<A extends RequestContext>(outerContext: A): RequestContext {
    // Build a new user context because user information flows outwards
    const userOuterContext = AuthContext.fromRequestContext(outerContext, this.authAttempted, this.user())

    // We can't do that here because 1 to n cardinatliy may apply - this must be done in a complete() on a subscription (merge the stack up so we have the call tracing correctly)
    //TelemetryService.mergeStack(userOuterContext, this)

    // Copy any keystore information from the inner context up
    // TODO This should probably be done in a complete() too...
    Object.keys(this.keyStore).forEach(k => {
      // TODO more efficient to make this a diff?
      userOuterContext.setKey(k, this.getKey(k))
    })

    return userOuterContext
  }
}


export abstract class AuthenticationService extends FlowLogging {
  constructor(telemetryService: TelemetryService) {
    super(telemetryService)
  }

  abstract withAuth: AuthDecoratorType
}
