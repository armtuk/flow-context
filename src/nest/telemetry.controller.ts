import {
  Controller,
  Get,
  Param,
  Req,
  Res,
  UsePipes
} from "@nestjs/common"
import {AquariusController} from "../common/AquariusController"
import {TelemetryService} from "../telemetry/Telemetry.service.ts"
import {AuthenticationService} from "../auth/Authentication.service"
import {ApiBearerAuth, ApiNotFoundResponse, ApiOkResponse, ApiOperation, ApiParam, ApiTags} from "@nestjs/swagger"
import {ApiResult} from "../../common/ControllerHelper"
import {Request, Response} from "express"
import {Result} from "../flow/web/result.ts"
import {LoggingInterceptor} from "../common/LoggingInterceptor"
import {createZodDto, ZodValidationPipe} from "@anatine/zod-nestjs"
import {
  executionPathElementValidator,
  executionPathSetValidator
} from "./model/external/ExecutionPath"
import {extendApi} from "@anatine/zod-openapi"
import { requestStatusValidator } from "./model/external/RequestStatus"
import {Observable} from "rxjs"
import {RequestProgressService} from "../common/RequestProgress.service"
import {requestProgressValidator} from "../common/model/RequestProgressTransit"
import {opt} from "../common/Validation"
import {asFlowObservable, Flow} from "../flow/flow.ts"

export class ExecutionPathElementDTO extends createZodDto(extendApi(executionPathElementValidator)) {}
export class ExecutionPathRecordDTO extends createZodDto(extendApi(executionPathSetValidator)) {}
export class RequestStatusDTO extends createZodDto(extendApi(requestStatusValidator)) {}
export class RequestProgressDTO extends createZodDto(extendApi(requestProgressValidator)) {}

@ApiTags("telemetry")
@Controller('telemetry')
@UsePipes(LoggingInterceptor, ZodValidationPipe)
export class TelemetryController extends AquariusController {
  className = "telemetry:TelemetryController"

  constructor(telemetryService: TelemetryService, authService: AuthenticationService, requestProgressService: RequestProgressService) {
    super(telemetryService, authService, requestProgressService)
  }

  @Get('/v1/telemetry/executionPaths/:requestId')
  @ApiBearerAuth()
  @ApiOperation({summary: "Get telemetry events for a given request ID"})
  @ApiNotFoundResponse({description: "No request found for request ID"})
  @ApiParam({name: "requestId", description: "Request ID", required: true})
  fetchTelemetryForRequest(@Req() request: Request, @Res({passthrough: true}) response: Response, @Param('requestId') requestId: string): Observable<ApiResult<ExecutionPathRecordDTO>> {
    return this.handle<ExecutionPathRecordDTO>("fetchTelemetryForRequest", request, response, ["none", "auth0SSO"])((context) => {
      if (!requestId) {
        return Promise.resolve(Result.BadRequest(context)<ExecutionPathRecordDTO>("Request ID is required").asFlow())
      }
      if (this.telemetryService.stackHistories[requestId]) {
        return Promise.resolve(Result.Ok(context)<ExecutionPathRecordDTO>(ExecutionPathRecordDTO.create(this.telemetryService.stackHistories[requestId])).asFlow())
      }
      else {
        return Promise.resolve(Result.NotFound(context)<ExecutionPathRecordDTO>("No request found for request ID").asFlow())
      }
    })
  }

  @Get('v1/telemetry/listRequests')
  @ApiBearerAuth()
  @ApiOperation({summary: "Get a list of all requests"})
  @ApiOkResponse({description: "List of all requests", type: ExecutionPathElementDTO, isArray: true})
  listTelemetryForRequests(@Req() request: Request, @Res({passthrough: true}) response: Response): Observable<ApiResult<ExecutionPathElementDTO[]>> {
    return this.handle<ExecutionPathElementDTO[]>("listTelemetryForRequest", request, response, ["none"])((context) => {
      return Promise.resolve(
        Result.Ok(context)(Object.keys(this.telemetryService.stackHistories).map(x => ExecutionPathElementDTO.create({
          requestId: x,
          timestamp: this.telemetryService.stackHistories[x].timestamp,
          name: this.telemetryService.stackHistories[x].name
        }))).asFlow()
      )
    })
  }

  @Get('v1/telemetry/pendingPromises')
  @ApiBearerAuth()
  @ApiOperation({summary: "Get a list of all pending promises"})
  listPendingPromises(@Req() request: Request, @Res({passthrough: true}) response: Response): Observable<ApiResult<{name: string, time: number}[]>> {
    return this.handle<{name: string, time: number}[]>("listPendingPromises", request, response, ["auth0SSO"])((context) => {
      return Promise.resolve(
        Result.Ok(context)(this.telemetryService.promises.map(x => ({name: x.className + "." + x.methodName, time: x.startTime}))).asFlow()
      )
    })
  }

  @Get('v1/telemetry/request/:requestId/status')
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get the status of a request by its ID" })
  @ApiNotFoundResponse({ description: "No request found for request ID" })
  @ApiParam({ name: "requestId", description: "Request ID", required: true })
  @ApiOkResponse({ description: "Request status", type: RequestStatusDTO })
  getRequestStatus(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Param('requestId') requestId: string): Observable<ApiResult<RequestStatusDTO>> {
    return this.handle<RequestStatusDTO>("getRequestStatus", request, response, ["auth0SSO"])((context) => {
      if (!requestId) {
        return Promise.resolve(Result.BadRequest(context)<RequestStatusDTO>("Request ID is required").asFlow())
      }

      const executionPathSet = this.telemetryService.stackHistories[requestId]
      if (!executionPathSet) {
        return Promise.resolve(Result.NotFound(context)<RequestStatusDTO>("No request found for request ID", {requestId}).asFlow())
      }

      return Promise.resolve(Result.Ok(context)(RequestStatusDTO.create({
          requestId,
          startTime: executionPathSet.timestamp,
          isCompleted: executionPathSet.completed,
          totalDurationMillis: executionPathSet.completed ? executionPathSet.durationMillis : undefined
        }
      )).asFlow())
    })
  }

  @Get('v1/telemetry/request/:requestId/progress')
  @ApiBearerAuth()
  @ApiOperation({ summary: "Get the progress of a request by its ID" })
  @ApiNotFoundResponse({ description: "No request found for request ID" })
  @ApiParam({ name: "requestId", description: "Request ID", required: true })
  @ApiOkResponse({ description: "Request progres", type: RequestStatusDTO })
  getRequestProgress(@Req() request: Request, @Res({ passthrough: true }) response: Response, @Param('requestId') requestId: string): Observable<ApiResult<RequestProgressDTO>> {
    return this.handle<RequestProgressDTO>("getRequestProgress", request, response, ["auth0SSO"])((context) => {
      if (!requestId) {
        return Promise.resolve(Result.BadRequest(context)<RequestProgressDTO>("Request ID is required").asFlow())
      }

      const progressContext = this.telemetryService.requests[requestId]
      if (!progressContext) {
        this.info(context)(`Requests available ${Object.keys(this.telemetryService.requests).join(", ")}`)
        return Promise.resolve(Result.NotFound(context)<RequestProgressDTO>("No request found for request ID", {requestId}).asFlow())
      }

      const result = progressContext.getKey("result")

      return Promise.resolve(Result.Ok(context)(RequestProgressDTO.create({
          requestId,
          events: progressContext.requestProgress.events,
          error: progressContext.getKey("error") || undefined,
          complete: progressContext.requestProgress.isComplete,
          progressGauge: progressContext.requestProgress.progressGauge,
          progressTarget: progressContext.requestProgress.progressTarget,
          ...(result ? {result: JSON.stringify(result)} : {})
        }
      )).asFlow())
    })
  }


  @Get("/hardfail")
  doHardFail(@Req() request: Request, @Res({passthrough: true}) response: Response) {
    return this.handle<string>("doHardFail", request, response, ["none"])((context) => {
      const foo = { bar: "baz" }
      return asFlowObservable(context)(foo).pipe(
        Flow.inner.map(x => {
          return x.bar + (x as any).nothere.foo
        }),
        Flow.Result.Ok()
      )
    })
  }
}