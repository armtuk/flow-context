import { Injectable } from "@nestjs/common"
import {Request} from "express"
import {TelemetryService} from "../telemetry/Telemetry.service"
import {
  AuthAttempted,
  AuthContext,
  AuthenticationService,
  AuthScopes,
  noScopes,
  ResourceAuthChecker,
  ValidAuthProvider
} from "./Authentication.service"
import {S2SBearerAuthorizer} from "./auth0/S2SBearerAuthorizer"
import {NoneAuthorizer} from "./NoneAuthorizer"
import {Authorizer} from "./Authorizer"
import {ContextResult, Result} from "../common/Result"
import {OAuthJwtAuthorizer} from "./oauth2/OAuthJwtAuthorizer"
import {concatMap, EMPTY, filter, from, map, Observable, ObservableInput, of, take, tap} from "rxjs"
import {Flow, FlowContext} from "../common/observable/Flow"
import { AquariusOperatorFunction } from "../common/observable/AquariusOperatorFunction"
import {switchIfEmpty} from "../common/ObservableUtil"


@Injectable()
export class StandardAuthenticationService extends AuthenticationService {
  className = "StandardAuthenticationService"

  authorizers: Authorizer[] = []

  constructor(telemetryService: TelemetryService,
              private lisaJwtAuthorizer: OAuthJwtAuthorizer,
              private s2sJwtAuthorizer: S2SBearerAuthorizer,
              private noneAuthorizer: NoneAuthorizer) {
    super(telemetryService)

    this.authorizers = [this.lisaJwtAuthorizer, this.s2sJwtAuthorizer, this.noneAuthorizer]

  }

  override withAuth = <T>(providers: ValidAuthProvider[] = ["none"], scopes: AuthScopes = noScopes, resourceAuthChecker?: ResourceAuthChecker<T>) => (callback: (authContext: AuthContext<AuthAttempted>) => ObservableInput<FlowContext<Result<T>>>): AquariusOperatorFunction<Request, Result<T>> =>
    //this.withContextOperatorTelemetry("withAuth", () => "Attempting to authenticate", { providers: providers, scopes, body: [] })((op$: Observable<FlowContext<Request>>) => op$.pipe(
      op$ => op$.pipe(concatMap(inner => {
        const failed: Result<T>[] = []
        // Check that this fires the full chain for one provider AND THEN the next one rather than trying to stream both of them simultaneously and collect later
        return from(providers).pipe(
          tap(providerName => {
            console.log(`Attempting to authenticate with provider: ${providerName}`)
          }),
          map(providerName => this.authorizers.find(x => x.id === providerName)),
          filter(authorizer => authorizer !== undefined),
          map(x => inner.apply(x)),
          concatMap((ll: FlowContext<Authorizer>) => of(inner).pipe(
              ll.data.withAuthorization<T>(scopes, callback) // This could return true... so we want the first true authorizer... but
            )
          ),

          // I'm making a design choice here right now which is that if an authorizer succeeds and allows auth, we're using that, and resource authorizer does what it does as a result.
          // So you should generally pass the least trust authorizer first. If resourceAuthorizer fails then the request will fail with a 403.
          concatMap(result => {
            if (result.data.isAuthFailure()) {
              failed.push(result.data)
              return EMPTY
            }
            else {
              return result.of({result: result.data})
            }
          }),
          take(1), // We only want the first successful authorizer
          Flow.enhanceMap(x => (resourceAuthChecker && !!x.data) ? resourceAuthChecker(x.context)(x.data): Promise.resolve(true),
            x => ({resourceCheck: x}),
            (x: {result: Result<T>}) => x.result.data
          ),
          map(x => {
            if (!x.data.resourceCheck) {
              return x.apply({...x.data, result: Result.Forbidden(x.context)<T>("Forbidden - not authorized to access this resource")})
            }
            else {
              return x
            }
          }),
          Flow.map((x: FlowContext<{result: Result<T>, resourceCheck: boolean}>) => x.data.result),
          switchIfEmpty(() => {
            return of(failed.length > 0 ? inner.apply(failed[0]) : ContextResult.Unauthorized(inner.context)<T>("Unauthorized"))
          })
        ) as Observable<FlowContext<Result<T>>>
      })
      )
  //))

}