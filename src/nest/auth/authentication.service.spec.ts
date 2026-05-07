import { AuthenticationService } from "./authentication.service.ts";
import { Test, TestingModule } from "@nestjs/testing";
import { createRequest } from "node-mocks-http";
import { testCMJWT, testJWT } from "./test/values";


import { StandardAuthenticationService } from "./standard-authentication.service.ts";
import { lastValueFrom, of } from "rxjs"
import { asFlowObservable, FlowContext, flowContext } from "../../flow/flow.ts"
import { describe, it, expect, beforeAll, afterAll } from "vitest"
import { RequestContext } from "../../web/request-context.ts";
import { Result } from "../../flow/web/result.ts";
import { CacheModule } from "@nestjs/cache-manager"

import { FlowSystemProviders } from "../../nest/flow-system.providers.ts";

describe("AuthenticationService", () => {
  let app: TestingModule;
  let authService: StandardAuthenticationService;
  const context = new RequestContext(`test ${new Date().getTime()}`)

  beforeAll(async () => {
    app = await Test.createTestingModule({
      imports: [CacheModule.register()],
      controllers: [],
      providers: [...FlowSystemProviders]
    }).compile();

    authService = app.get<AuthenticationService>(AuthenticationService) as StandardAuthenticationService;
  });

  afterAll(() => {
    setTimeout(() => app.close(), 5000);
  })

  it("Should run a method with a valid JWT token", async () => {
    const request = createRequest({
      method: "GET",
      url: "/v1/task/list",
      headers: { Authorization: "Bearer " + testJWT }
    });

    const r = await lastValueFrom(asFlowObservable(context)(request).pipe(authService.withAuth(["auth0SSO"], [])((authContext) => {
      expect(authContext.user).toBeTruthy();
      return of(flowContext(context)(Result.Ok(context)("Success")));
    })));

    console.log(r);
  });

  it("Should run method with a valid JWT with Center Manager scope", async () => {
    const request = createRequest({
      method: "GET",
      url: "/",
      headers: { Authorization: "Bearer " + testCMJWT }
    });

    const r = await lastValueFrom(asFlowObservable(context)(request).pipe(authService.withAuth(["auth0SSO"], ["LisaCenterManager"])((authContext) => {
      expect(authContext.user()).toBeTruthy()
      expect(authContext.authAttempted.isSuccess).toBeTruthy()
      expect(authContext.authAttempted.httpStatus).toBe(200)

      return of(flowContext(context)(Result.Ok(context)("Success")));
    })));

    console.log(r);
  });

  it("Should run method with a valid JWT with no scopes and auth successfully", async () => {
    const request = createRequest({
      method: "GET",
      url: "/",
      headers: { Authorization: "Bearer " + testCMJWT }
    })

    const r: any = await lastValueFrom(asFlowObservable(context)(request).pipe(authService.withAuth(["auth0SSO"], [])((authContext) => {
      expect(authContext.user()).toBeTruthy()
      expect(authContext.authAttempted.isSuccess).toBeTruthy()
      expect(authContext.authAttempted.httpStatus).toBe(200)

      return asFlowObservable(context)(Result.Ok(context)("Success"));
    }), FlowContext.unwrap()))

    expect(r.data).toBe("Success")
    console.log(r);
  });

  it("should run method with two providers where the first fails", async () => {
    const request = createRequest({
      method: "GET",
      url: "/",
    })

    const r: any = await lastValueFrom(asFlowObservable(context)(request).pipe(authService.withAuth(["auth0SSO", "none"], [])((authContext) => {
      expect(authContext.user()).toBeFalsy()
      expect(authContext.authAttempted.isSuccess).toBeTruthy()
      expect(authContext.authAttempted.httpStatus).toBe(200)

      return of(flowContext(context)(Result.Ok(context)("Success")));
    }), FlowContext.unwrap()))

    expect(r.data).toBe("Success")
  })
});
