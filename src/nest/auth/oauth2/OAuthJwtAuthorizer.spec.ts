import {OAuthJwtAuthorizer} from "./OAuthJwtAuthorizer"
import {TestingModule} from "@nestjs/testing"
import {testCMJWT, testJWT} from "../test/values"
import {createRequest} from "node-mocks-http"
import {ContextResult, Result} from "../../common/Result"
import {testConstructor} from "../../../test/common"
import {asFlowObservable, Flow} from "../../common/observable/Flow"
import {concatMap, lastValueFrom, map, of} from "rxjs"

describe("LisaJwtAuthorizer", () => {

  const testingContext = testConstructor((app: TestingModule, testContext: Record<string, any>) => {
    testContext.service = app.get<OAuthJwtAuthorizer>(OAuthJwtAuthorizer)
  })

  it("should auth a token", () => {
    const service: OAuthJwtAuthorizer = (testingContext as Record<string, any>)["service"] as OAuthJwtAuthorizer
    try {
      const jwt = service.tokenVerifier(testJWT)
      expect(jwt).toBeUndefined()
    }
    catch (e) {
      expect(e.cause.name).toBe("TokenExpiredError")
    }
  })

  it("Should run a method with a valid JWT token", async () => {
    const service: OAuthJwtAuthorizer = (testingContext as Record<string, any>)["service"] as OAuthJwtAuthorizer
    const context = testingContext.context
    const request = createRequest({
      method: "GET",
      url: "/v1/task/list",
      headers: {Authorization: "Bearer " + testJWT}
    })

    const r = await lastValueFrom(
      asFlowObservable(context)(request).pipe(
        service.withAuthorization([], (authContext) => {
          return asFlowObservable(context)(request).pipe(
            Flow.map(x => {
              expect(authContext.user).toBeTruthy()
              return "success"
            }),
            Flow.Result.Ok()
          )
        })
      )
    )

    console.log(r)
  })

  it("Should run method with a valid JWT with Center Manager scope", async () => {
    const service: OAuthJwtAuthorizer = (testingContext as Record<string, any>)["service"] as OAuthJwtAuthorizer
    const context = testingContext.context
    const request = createRequest({
      method: "GET",
      url: "/",
      headers: {Authorization: "Bearer " + testCMJWT}
    })

    const r = await lastValueFrom(
      asFlowObservable(context)(request).pipe(
        service.withAuthorization(["LisaCenterManager"], (authContext) =>
            asFlowObservable(context)(request).pipe(
              Flow.map(x => {
                expect(authContext.user()).toBeTruthy()
                expect(authContext.authAttempted.isSuccess).toBeTruthy()
                expect(authContext.authAttempted.httpStatus).toBe(200)
                return "Success"
              }),
              Flow.Result.Ok()
            )
          )
      )
    )

    console.log(r)
  })

  it("Should run method with a valid JWT with Lisa Staff Azure scope", async () => {
    const service: OAuthJwtAuthorizer = (testingContext as Record<string, any>)["service"] as OAuthJwtAuthorizer
    const context = testingContext.context
    const request = createRequest({
      method: "GET",
      url: "/",
      headers: {Authorization: "Bearer " + testCMJWT}
    })

    const r = await lastValueFrom(
      asFlowObservable(context)(request).pipe(
        service.withAuthorization(["LisaStaff"], (authContext) =>
          asFlowObservable(context)(request).pipe(
            Flow.map(x => {
              expect(authContext.user()).toBeTruthy()
              expect(authContext.authAttempted.isSuccess).toBeTruthy()
              expect(authContext.authAttempted.httpStatus).toBe(200)
              return "Success"
            }),
            Flow.Result.Ok()
          )
        )
      )
    )

    console.log(r)
  })

})