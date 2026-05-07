import {AuthAttempted, AuthContext, AuthScopes} from "./authentication.service.ts"
import {Injectable} from "@nestjs/common"
import {TelemetryService} from "../../telemetry/Telemetry.service"
import {JwtPayload} from "jsonwebtoken"
import {tokenVerifier} from "./auth0/auth0"
import {Request} from "express"
import {Result} from "../../flow/web/result.ts"
import {ObservableInput} from "rxjs"
import {FlowContext} from "../../flow/flow.ts"
import {FlowLogging} from "../../flow-logging.ts";

@Injectable()
export abstract class Authorizer extends FlowLogging {
  abstract id: string

  tokenVerifier: (token: string) => JwtPayload
  constructor(telemetryService: TelemetryService) {
    super(telemetryService)

    this.tokenVerifier = tokenVerifier
  }

  // Emits EMPTY if authorization soft-fails, or an unsuccessful Result if it hard-fails, or a successful Result if it passes
  abstract withAuthorization<T>(scopes: AuthScopes, f: ((a: AuthContext<AuthAttempted>) => ObservableInput<FlowContext<Result<T>>>)): AquariusOperatorFunction<Request, Result<T>>
}