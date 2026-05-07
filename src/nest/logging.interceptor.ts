import {CallHandler, ExecutionContext, HttpException, Injectable, NestInterceptor} from "@nestjs/common"
import {TelemetryService} from "../telemetry/Telemetry.service"
import {catchError, Observable, tap, throwError} from "rxjs"
import {Request, Response} from "express"
import {RequestContext, rumSessionIdHeaderKey} from "../web/request-context.ts"
import {v4 as uuidv4} from "uuid"
import {buildVersion} from "../../lib/buildVersion"
import {urlFromRequest} from "../util/urlUtil"
import {Dimension, SuccessTelemetryEvent} from "../telemetry/model/telemetry-event.ts"

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  constructor(private telemetryService: TelemetryService) {
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<Request>()
    const aqContext = new RequestContext(uuidv4(), request.header(rumSessionIdHeaderKey), request)
    // TODO this seems fucking irresponsible and dumb as a way to set custom data going down from the interceptor. NEST should provide a construct for this.
    // @ts-ignore
    request.customContext = aqContext
    const url: URL | undefined = urlFromRequest(request)
    const basePayload = {url: request.url, hostname: url?.hostname, host: url?.host, path: url?.pathname, headers: this.filterHeaders(Object.entries(request.headers)), buildVersion: buildVersion}
    console.log("Base payload",basePayload)
    this.telemetryService.info(aqContext)("Aquarius/API/Service", "Starting HTTP Request for " + request.url, {basePayload})

    return next
      .handle()
      .pipe(
        tap(() => {
          const response = context.switchToHttp().getResponse<Response>()
          this.telemetryService.logEvent(new SuccessTelemetryEvent(aqContext, "debug", "Aquarius/HTTP", [new Dimension("className", "LoggingInterceptor"), new Dimension("method", aqContext.requestOperationName || "<unknown>")], aqContext.startTime, Date.now() - aqContext.startTime.getTime(), `HTTP Request ${request.url}`, {
            ...basePayload,
            httpStatus: response.statusCode
          }))
          this.telemetryService.info(aqContext)("Aquarius/API/Service", request.url + " async stack info", {pathTraces: aqContext.asyncPathExecutionRecord, cardinalityTraces: aqContext.asyncCardinalityExecutionRecord})
        }),
      )
      .pipe(
        catchError(err => {
          const opName = aqContext.requestOperationName || "[Unknown Operation]"

          if (err instanceof HttpException) {
            const message = (typeof err.message  === "object") ? JSON.stringify(err.message) : err.message
            const errResponse = err.getResponse()
            if (typeof errResponse === "object" && Array.isArray((errResponse as any).message)) {
              const msg = JSON.stringify((errResponse as any).message)

              const payload = {...basePayload, httpStatus: err.getStatus(), message: msg, errorBody: {...err}, requestContext: {requestOperationName: opName}}

              this.telemetryService.error(aqContext)("Aquarius/HTTP", `HTTP ${err.getStatus()} ${err.name} : ${msg} ${opName} ${url?.pathname}`, payload)
            }
            else {
              this.telemetryService.error(TelemetryService.internalContext)("Aquarius/HTTP", `HTTP ${err.getStatus()} ${err.name} : ${message} ${opName} ${url?.pathname}`, {
                ...basePayload,
                requestContext: {
                  requestOperationName: opName
                },
                httpStatus: err.getStatus(),
                error: err
              })
            }
          }

          console.log(err)
          return throwError(() => err)
        }),
      );
  }

  filterHeaders(headers: [string, string | string[] | undefined][]): [string, string | string[] | undefined][] {
    return headers.map(x => {
      if (x[0].toLowerCase() === "authorization") {
        return [x[0], "Bearer (REDACTED)"]
      }
      else return x
    })
  }

}