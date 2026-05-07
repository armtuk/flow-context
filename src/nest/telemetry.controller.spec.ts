import {Test, TestingModule} from "@nestjs/testing"
import {TelemetryService} from "../telemetry/telemetry.service.ts"
import {RequestContext} from "../common/RequestContext"
import {Imports} from "../common/imports"
import {AquariusSystemProviders, TestFixtureProviders} from "../common/AquariusSystemProviders"
import {TelemetryController} from "./telemetry.controller.ts"
import {createRequest, createResponse} from "node-mocks-http"
import {ATurnerJWT} from "../auth/test/values"
import {StatusController} from "../../status/Status.controller"
import {asApiResult} from "../../test/TestHelper"
import {Controller, Get, Req, Res} from "@nestjs/common"
import {AquariusController} from "../common/AquariusController"
import {Request, Response} from "express"
import {Result} from "../common/Result"
import {lastValueFrom, Observable} from "rxjs"
import {flowContext} from "../common/observable/Flow"

@Controller('test')
class TestDelayController extends AquariusController {
  className = "test:TestDelayController"

  @Get('/v1/test/delay')
  delay(@Req() request: Request, @Res({passthrough: true}) response: Response): Observable<any> {
    return this.handle("delay", request, response, ["none"])((context) => {
      return new Promise(resolve => setTimeout(resolve, 100))
        .then(() => Promise.resolve(Result.Ok(context)<any>({ message: "Delayed response" })))
        .then(x => flowContext(context)(x))
    })
  }
}

describe('TelemetryController', () => {
  let app: TestingModule
  let telemetryController: TelemetryController
  let telemetryService: TelemetryService
  let statusController: StatusController
  let testDelayController: TestDelayController

  let context = new RequestContext(`test ${new Date().getTime()}`)
  let headers = {Authorization: "Bearer " + ATurnerJWT}

  beforeAll(async () => {
    app = await Test.createTestingModule({
      imports: [...Imports],
      controllers: [TelemetryController, StatusController, TestDelayController],
      providers: [...AquariusSystemProviders, ...TestFixtureProviders]
    }).compile();

    telemetryController = app.get<TelemetryController>(TelemetryController);
    statusController = app.get<StatusController>(StatusController)
    testDelayController = app.get<TestDelayController>(TestDelayController)
    telemetryService = app.get<TelemetryService>(TelemetryService)

    //await publisher.clear(context)
  });

  afterAll(async () => {
    // Give finally() blocks a chance to finish up
    setTimeout(() => app.close(), 5000)
  })

  afterEach(async () => {
    await telemetryService.info(context)("Test", "Context async stack info", {
      pathTraces: context.asyncPathExecutionRecord,
      cardinalityTraces: context.asyncCardinalityExecutionRecord
    })
    console.log(context.asyncPathExecutionRecord)
    context = new RequestContext(`test ${new Date().getTime()}`)
  })

  it("should list all telemetry", async () => {
    // Generate some telemetry
    const preRequestId = `pre ${new Date().getTime()}`
    context = new RequestContext(preRequestId)
    const preRequest = createRequest({method:'GET', url:'status/v1/status'})
    preRequest.customContext = context
    const preR1 = await lastValueFrom(statusController.status(preRequest, createResponse()))


    const requestId = `test ${new Date().getTime()}`
    context = new RequestContext(requestId)
    const request = createRequest({method: 'GET', url: 'telemetry/v1/telemetry/listRequests', headers})
    request.customContext = context
    const r = await asApiResult(telemetryController.listTelemetryForRequests(request, createResponse()))

    const e = r.find(x => x.requestId === preRequestId)
    expect(e).toBeDefined()
  })

  it("should list telemetry for test request", async () => {
    // Generate some telemetry
    const preRequestId = `pre ${new Date().getTime()}`
    context = new RequestContext(preRequestId)
    const preRequest = createRequest({method:'GET', url:'status/v1/status'})
    preRequest.customContext = context
    const preR1 = await asApiResult(statusController.status(preRequest, createResponse()))


    const requestId = `test ${new Date().getTime()}`
    context = new RequestContext(requestId)
    const request = createRequest({method: 'GET', url: `telemetry/v1/telemetry/executionPaths/${preRequestId}`, headers})
    request.customContext = context
    const r = await asApiResult(telemetryController.fetchTelemetryForRequest(request, createResponse(), preRequestId))

    const e = r.paths["StatusController/status"]
    expect(e).toBeDefined()
  })

  it("should list all open promises", async () => {

    const request = createRequest({method: 'GET', url: `telemetry/v1/telemetry/listOpenPromises`, headers})
    const r = await asApiResult(telemetryController.listPendingPromises(request, createResponse()))

    expect(r.length).toBeGreaterThan(0)
    expect(r.map(x => x.time)[0]).toBeLessThan(Date.now())
  })

  it("should get status for a completed request", async () => {
    // Generate some telemetry with a completed request that has a known duration
    const preRequestId = `pre ${new Date().getTime()}`
    context = new RequestContext(preRequestId)
    const preRequest = createRequest({method:'GET', url:'test/v1/test/delay'})
    preRequest.customContext = context
    await asApiResult(testDelayController.delay(preRequest, createResponse()))

    // Wait a moment to ensure the request completes
    await new Promise(resolve => setTimeout(resolve, 150))

    const request = createRequest({method: 'GET', url: `telemetry/v1/telemetry/request/${preRequestId}/status`, headers})
    request.customContext = new RequestContext(`test ${new Date().getTime()}`)
    const result = await asApiResult(telemetryController.getRequestStatus(request, createResponse(), preRequestId))

    expect(result.requestId).toBe(preRequestId)
    expect(result.startTime).toBeDefined()
    expect(result.isCompleted).toBe(true)
    expect(result.totalDurationMillis).toBeGreaterThanOrEqual(100)
    expect(result.totalDurationMillis).toBeLessThan(300)
  })

  it("should get status for an incomplete request", async () => {
    // Create a new request context but don't complete it
    const incompleteRequestId = `incomplete ${new Date().getTime()}`
    const incompleteContext = new RequestContext(incompleteRequestId)
    telemetryService.stackHistories[incompleteRequestId] = {
      timestamp: new Date(),
      name: "TestRequest",
      paths: {
        "TestController/handle": {
          invocations: 1,
          totalDurationMillis: 0,
          cardinality: 1
        }
      },
      durationMillis: 0,
      completed: false
    }

    const request = createRequest({method: 'GET', url: `telemetry/v1/telemetry/request/${incompleteRequestId}/status`, headers})
    request.customContext = new RequestContext(`test ${new Date().getTime()}`)
    const result = await asApiResult(telemetryController.getRequestStatus(request, createResponse(), incompleteRequestId))

    expect(result.requestId).toBe(incompleteRequestId)
    expect(result.startTime).toBeDefined()
    expect(result.isCompleted).toBe(false)
    expect(result.totalDurationMillis).toBeUndefined()
  })

  it("should get progress for an incomplete request", async () => {
    // Create a new request context but don't complete it
    const incompleteRequestId = `incomplete-progress ${new Date().getTime()}`
    const incompleteContext = new RequestContext(incompleteRequestId)
    telemetryService.stackHistories[incompleteRequestId] = {
      timestamp: new Date(),
      name: "TestRequest",
      paths: {
        "TestController/handle": {
          invocations: 1,
          totalDurationMillis: 0,
          cardinality: 1
        }
      },
      durationMillis: 0,
      completed: false
    }
    incompleteContext.requestProgress.progress(
      incompleteContext.progressBegin("Test Progress", 1)
    )
    telemetryService.requests[incompleteRequestId] = incompleteContext

    const request = createRequest({method: 'GET', url: `telemetry/v1/telemetry/request/${incompleteRequestId}/status`, headers})
    request.customContext = new RequestContext(`test ${new Date().getTime()}`)
    const result = await asApiResult(telemetryController.getRequestProgress(request, createResponse(), incompleteRequestId))

    expect(result.requestId).toBe(incompleteRequestId)
    //expect(result.startTime).toBeDefined()
    expect(result.complete).toBe(false)
    //expect(result.totalDurationMillis).toBeUndefined()

    expect(result.events.length).toBe(1)
    expect(result.events[0].label).toBe("Test Progress")
    expect(result.events[0].progressGauge).toBe(0)
  })

  it("should get progress for an complete request", async () => {
    const preRequestId = `pre ${new Date().getTime()}`
    context = new RequestContext(preRequestId)
    const preRequest = createRequest({method:'GET', url:'status/v1/status'})
    preRequest.customContext = context
    const preR1 = await lastValueFrom(statusController.status(preRequest, createResponse()))
    const rId = preR1.requestId

    const request = createRequest({method: 'GET', url: `telemetry/v1/telemetry/request/${rId}/status`, headers})
    request.customContext = new RequestContext(`test ${new Date().getTime()}`)
    const result = await asApiResult(telemetryController.getRequestProgress(request, createResponse(), rId))

    expect(result.requestId).toBe(preRequestId)
    //expect(result.startTime).toBeDefined()
    expect(result.complete).toBe(true)
    //expect(result.totalDurationMillis).toBeUndefined()
    expect(result.result).toBeDefined()

    expect(result.events.length).toBe(4)
    expect(result.events[0].label).toBe("Authentication")
    expect(result.events[0].progressGauge).toBe(0)
  })

  it("should return not found for non-existent request ID", async () => {
    const nonExistentId = "non-existent-id"
    const request = createRequest({method: 'GET', url: `telemetry/v1/telemetry/request/${nonExistentId}/status`, headers})
    request.customContext = new RequestContext(`test ${new Date().getTime()}`)
    
    await lastValueFrom(telemetryController.getRequestStatus(request, createResponse(), nonExistentId)).catch(err => {
      expect(err.status).toBe(404)
      expect(err.message).toBe("No request found for request ID")
    })
      .then(x => {
        expect(x).toBeUndefined()
      })
  })

  it("should return bad request for empty request ID", async () => {
    const request = createRequest({method: 'GET', url: `telemetry/v1/telemetry/request//status`, headers})
    request.customContext = new RequestContext(`test ${new Date().getTime()}`)
    
    await lastValueFrom(telemetryController.getRequestStatus(request, createResponse(), ""))
      .catch(err => {
        expect(err.status).toBe(400)
        expect(err.message).toBe("Request ID is required")
      })
  })
})