import {Authorizer} from "./Authorizer"
import {TelemetryService} from "../telemetry/Telemetry.service"
import {Injectable} from "@nestjs/common"
import {
  AuthAttempted,
  AuthContext,
  AuthenticationNotAttempted,
  AuthScopes
} from "./Authentication.service"
import {Result} from "../common/Result"
import {Request} from "express"
import {Observable} from "rxjs"
import {FlowContext} from "../common/observable/Flow"
import {AquariusOperatorFunction} from "../common/observable/AquariusOperatorFunction"
import {mergeMap} from "rxjs/operators"

@Injectable()
export class NoneAuthorizer extends Authorizer {
  id = "none"
  className = "NoneAuthorizer"

  constructor(telemetryService: TelemetryService) {
    super(telemetryService)
  }

  override withAuthorization = <T, K extends AuthAttempted>(scopes: AuthScopes, f: (context: AuthContext<K>) => Observable<FlowContext<Result<T>>>): AquariusOperatorFunction<Request, Result<T>> =>
    this.withContextOperatorTelemetry("NoneAuthorizer:withAuthorization", () => "Attempting to authorize with NoneAuthorizer", {})(
      op$ => op$.pipe(
        mergeMap((fc: FlowContext<Request>) => {
          // @ts-ignore We're going to do this for now because f for this authorizer must always be AuthenticationNotAttempted, and K technically could be anything. I think we should probably change K
          return f(new AuthContext<K>(fc.context.requestId, new AuthenticationNotAttempted(), undefined, fc.context.asyncExecutionStack, fc.context.asyncPathExecutionRecord, fc.context.asyncCardinalityExecutionRecord))
        })
      )
    )
}