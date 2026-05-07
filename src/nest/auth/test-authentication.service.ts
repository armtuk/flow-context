import {
  Injectable,
} from "@nestjs/common";
import { tokenVerifier } from "./auth0/auth0";
import { JwtPayload } from "jsonwebtoken";
import { TelemetryService } from "../telemetry/Telemetry.service";
import { StandardAuthenticationService } from "./StandardAuthentication.service";
import {NoneAuthorizer} from "./NoneAuthorizer"
import {S2SBearerAuthorizer} from "./auth0/S2SBearerAuthorizer"
import {OAuthJwtAuthorizer} from "./oauth2/OAuthJwtAuthorizer"


@Injectable()
export class TestAuthenticationService extends StandardAuthenticationService {
  className = "TestAuthenticationService"

  tokenVerifier: (token: string) => string | JwtPayload
  constructor(telemetryService: TelemetryService,
              lisaJwtAuthorizer: OAuthJwtAuthorizer,
              s2sBearerAuthorizer: S2SBearerAuthorizer,
              noneAuthorizer: NoneAuthorizer
              ) {
    super(telemetryService, lisaJwtAuthorizer, s2sBearerAuthorizer, noneAuthorizer)
    this.tokenVerifier = tokenVerifier
  }
}