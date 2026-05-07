import {Test, TestingModule} from "@nestjs/testing"
import {AquariusSystemProviders} from "../../common/AquariusSystemProviders"
import {Imports} from "../../common/imports"
import {RequestContext} from "../../common/RequestContext"
/*
import {AzureAuthorizer} from "./AzureAuthorizer"

describe("AzureAuthorizer", () => {
  let app: TestingModule
  let service: AzureAuthorizer;
  const context = new RequestContext(`test ${new Date().getTime()}`)

  beforeAll(async () => {
    app = await Test.createTestingModule({
      imports: [...Imports],
      controllers: [PersonController],
      providers: [...Providers]
    }).compile();

    service = app.get<AzureAuthorizer>(AzureAuthorizer)
  });

  afterAll(() => {
    // Give finally() blocks a chance to finish up
    setTimeout(() => app.close(), 5000)
  })

  it("should fetch roles for a user", async () => {
    const r = await service.userDetailsByEmail(context)("aturner@landmarkworldwide.com")

    expect(r).toBeTruthy()

    const r2 = await service.userPermissionsById(context)(r!.id)

    expect(r2!.value.length).toBeGreaterThan(10)

    expect(r2!.value.find(x => x.displayName === "LisaStaff")).toBeDefined()
  })

  it("Should fail where the user is not found", async () => {
    const r = await service.userDetailsByEmail(context)("foobarlemon@example.com")

    expect(r).toBeNull()
  })

});

 */