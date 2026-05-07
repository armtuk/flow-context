import {TelemetryService} from "../telemetry/telemetry.service.ts"
import {
  AuthenticationService,
  noResourceAuthChecker,
  ResourceAuthChecker,
  ValidAuthProvider
} from "./auth/authentication.service"
import {Request, Response} from "express"
import {ApiResult, ControllerHelper} from "./ControllerHelper"
import {v4 as uuidv4} from "uuid"
import {ContextResult, Result} from "../flow/web/result.ts"
import {conf} from "../../conf/application.conf"
import {
  HttpException,
  InternalServerErrorException,
  UsePipes
} from "@nestjs/common"
import {RequestContext, requestIdHeaderKey, rumSessionIdHeaderKey} from "../web/request-context.ts"
import {Pagination} from "./model/Pagination"
import {LoggingInterceptor} from "./logging.interceptor.ts"
import {TelemetryNestedError} from "../telemetry/model/telemetry-nested.error.ts"
import {
  catchError, concatMap,
  defaultIfEmpty,
  defer, filter,
  finalize, from, last,
  map,
  mergeMap,
  Observable, ObservableInput,
  of, OperatorFunction,
  tap
} from "rxjs"
import {asFlowObservable, Flow, FlowContext} from "./observable/Flow"
import {emptyTypeCallStack} from "./TypeCallStack"
import {RequestProgressService} from "./request-progress.service.ts"
import {FlowOperatorFunction} from "../flow/flow-operator-function.ts"
import {FlowLogging} from "../flow-logging.ts";

export type Serializer<T> = (requestContext: RequestContext, result: T) => T

export const defaultSerializer = <T>(requestContext: RequestContext, result: T) => result

@UsePipes(LoggingInterceptor)
export abstract class FlowController extends FlowLogging {
  public abstract className: string;

  successResponse = (context: RequestContext) => <T>(t: T) => ControllerHelper.successResponse(context)(t)
  failureResponse = (context: RequestContext) => <T>(msg: string, payload?: any) => ControllerHelper.failedResponse(context)<T>(msg, payload)

  constructor(telemetryService: TelemetryService,
              private authService: AuthenticationService,
              private progressService: RequestProgressService) {
    super(telemetryService)
  }

  setResponseHeaders = (context: RequestContext) => (response: Response) => {
    response.setHeader(requestIdHeaderKey, context.requestId)
    response.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Request-Id")
    response.setHeader("Access-Control-Expose-Headers", "X-Request-Id, X-Ms-Middleware-Request-Id")
    response.contentType("application/json")
    return response
  }

  handle = <T>(method: string, request: Request, response: Response,
               providers: ValidAuthProvider[] = ["none"], scopes: string[] = [],
               resourceAuthChecker: ResourceAuthChecker<T> = noResourceAuthChecker) =>
    (callback: ((requestContext: RequestContext) => ObservableInput<FlowContext<Result<T>>>), serializer: Serializer<T> = defaultSerializer): Observable<ApiResult<T>> => {
      const flowContext = this.flowContextFromRequest(request, method)

      return defer(() =>
        this.withObservableTelemetry(flowContext.context)(method, "API Call to " + method + " on " + String(request.url), {url: request.url})((context) =>
          of(new FlowContext(context, flowContext.data, flowContext.typeCallStack, flowContext.flowStack)).pipe(
            tap(fc => this.pushStackHistory(fc.context, fc.data)),
            tap(fc => this.pushContext(fc.context)),
            tap(fc => {
              this.progressService.progress(fc.context)(fc.context.progressEvent("Authentication", 0, 1))
              console.log("running handle observable pipeline", fc)
            }),
            Flow.map(x => ({request: x.data, context: x.context})),
            // TODO this definitely feels stupid
            Flow.enhanceOp(this.authService.withAuth(providers, scopes, resourceAuthChecker)(callback),
              x => ({result: x}),
              (x: { request: Request, context: RequestContext }) => x.request
            ),
            tap(fc => {
              this.progressService.progress(fc.context)(fc.context.progressEvent("Authentication", 1, 1))
              console.log("authing handle observable pipeline", fc)
            }),
            map(resultContext => {
              if (!resultContext.data.result.isSuccess()) this.handleException<T>(resultContext.context, resultContext.data.result.error)
              return resultContext
            }),
            tap(fc => {
              this.progressService.progress(fc.context)(fc.context.progressBegin("Serializing"))
            }),
            ControllerHelper.flowSuccessResponse(serializer),
            tap(fc => {
              this.progressService.progress(fc.context)(fc.context.progressEvent("Serializing", 1, 1))
              fc.context.setKey("result", fc.data.data)
            }),
            FlowContext.unwrap(),
            catchError(err => {
              // TODO complete on anything except a 408
              if (err instanceof HttpException && err.getStatus() === 408) {
                this.info(flowContext.context)(`408 Request Timeout for API Call on ${method} - switching to polling for ${flowContext.context.requestId}`, {url: request.url})
              }
              else {
                flowContext.context.complete()
              }
              return this.handleException<T>(flowContext.context, err)
            }),
            finalize(() => {
              this.info(flowContext.context)(`finalize for API Call on ${method} running`, {url: request.url, body: []})
              this.finalizeStackHistory(flowContext.context, request)
              this.pushContext(flowContext.context)
              this.setResponseHeaders(flowContext.context)(response)
              // TODO is this the right place to copmlete, or should it be in the wrapper layer?
            })
          ))
        ) as Observable<ApiResult<T>> // ONCE AGAIN we are forced to case here because of the 9 parameter limit of pipe()
    }


    /*
  handle = <T>(method: string, request: Request, response: Response,
            providers: ValidAuthProvider[] = ["none"], scopes: string[] = [],
            resourceAuthChecker: ResourceAuthChecker<T> = noResourceAuthChecker) =>
    (callback: ((requestContext: RequestContext) => Promise<Result<T>>), serializer: Serializer<T> = defaultSerializer): Promise<ApiResult<T>> => {

    const context = this.contextFromRequest(request, method)

    this.pushStackHistory(context, request)

    // Wrapper wraps wrapper that's then unwrapped....
    const r = lastValueFrom(from(this.authService.withAuth(context)(request, providers, scopes, resourceAuthChecker)((requestContext) => callback(requestContext))))

    return this.asyncTelemetry(context, conf.telemetry.defaultTimeoutMillis, "debug")("API/Service", this.dimensions(method), "invocations", "API Call to " + method + " on " + String(request.url), {...request.params, apiName: method, url: request.url, body: [this.className+"/"+method]})<ApiResult<T>>((context) => {
        return r.then<ApiResult<T>>(result => {
          if (result.isSuccess()) {
            return this.successResponse(result.context)(serializer(result.context, result.data))
          }
          else {
            throw result.error
          }
        })
    .catch((err) => {
      if (err instanceof TelemetryNestedError) {
        return this.handleException(context, err.cause)
      }
      else {
        return this.handleException(context, err)
      }
    })
    .finally(() => {
      this.info(context)(`finally for API Call on ${method} running`, {url: request.url, body: []})
      this.setResponseHeaders(context)(response)
    })
    })
  }

     */

  contextFromRequest = (request: Request, method: string) => {
    // @ts-ignore
    const context: RequestContext = request.customContext || new RequestContext(uuidv4(), request.header(rumSessionIdHeaderKey), request)
    context.requestOperationName = method

    if (!request.hasOwnProperty("customContext")) {
      this.warn(context)("AquariusController/handle : No custom context set on request object", {url: request.url})
    }

    return context
  }

  // TODO this seems imperfect, we have a Flow of Request, that is encapsulated with a FlowContext that has Request as a member - what's the real value here - check your type arrows buddy?
  flowContextFromRequest = (request: Request, method: string): FlowContext<Request> => {
    // @ts-ignore
    const context: RequestContext = request.customContext || new RequestContext(uuidv4(), request.header(rumSessionIdHeaderKey), request)
    context.requestOperationName = method

    if (!request.hasOwnProperty("customContext")) {
      this.warn(context)("AquariusController/handle : No custom context set on request object", {url: request.url})
    }

    return new FlowContext(context, request, emptyTypeCallStack, [])
  }

  pushStackHistory = (context: RequestContext, request: Request) => {
    this.telemetryService.stackHistories[context.requestId] = {
      timestamp: new Date(),
      name: `${context.requestOperationName || "Unknown"} - ${request.url}`,
      paths: context.asyncPathExecutionRecord,
      durationMillis: 0,
      completed: false
    }
  }

  pushContext = (context: RequestContext) => {
    //this.telemetryService.purgeContexts()
    this.telemetryService.requests[context.requestId] = context
  }

  finalizeStackHistory = (context: RequestContext, request: Request) => {
    this.telemetryService.stackHistories[context.requestId] = {
      timestamp: new Date(),
      name: `${context.requestOperationName || "Unknown"} - ${request.url}`,
      paths: context.asyncPathExecutionRecord,
      durationMillis: Date.now() - context.startTime.getTime(),
      completed: true
    }
  }

  withExistenceCheck = (context: RequestContext) => <ID>(id: ID, op: () => AquariusOperatorFunction<ID, boolean>) =>
    <K>(g: (id: FlowContext<ID>) => ObservableInput<FlowContext<K> | FlowContext<Result<K>>>): Observable<FlowContext<Result<K>>> => this.withObservableTelemetry(context)("withExistenceCheck", "Check if an object exists", { id, body: [id] })(
      (context) => {
        return asFlowObservable(context)(id).pipe(
          op(),
          filter(x => Boolean(x.data)),
          mergeMap(fc => g(fc.apply(id))),
          map(x => {
            if (x.data instanceof Result) {
              return x as FlowContext<Result<K>>
            }
            else {
              return ContextResult.Ok(x as FlowContext<K>)
            }
          }),
          defaultIfEmpty(ContextResult.NotFound(context)(`Not Found: ${id}`))
        )
      })

  asPagination(offset: string | number | undefined, limit: string | number | undefined): Pagination {
    return {offset: parseInt(String(offset)), limit: parseInt(String(limit)) || conf.pagination.defaultLimit}
  }

  orNotFound = (context: RequestContext) => (notFoundMessage: string) => <T>(r: T | null | undefined): Result<T> => {
    if (r) return Result.Ok(context)(r)
    else return Result.NotFound(context)(notFoundMessage)
  }

  handleException = <T>(context: RequestContext, error: any) => {
    const err: any = (error instanceof TelemetryNestedError) ? error.cause : error

    if (err instanceof HttpException) {
      // TODO ideally all these should be expressed as Result<T> error types
      // pass it through if it's a properly formed HTTP Exception from the stack
      throw err
    }
    else {
      const exception = new InternalServerErrorException(this.failureResponse(context)<T>("Internal Server Error", {error: err}))
      exception.cause = err
      throw exception
    }
  }
}
