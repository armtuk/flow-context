import {RequestContext} from "../../web/request-context.ts";

export class TelemetryNestedError extends Error {
  constructor(message: string, public options: ErrorOptions, public context: RequestContext) {
    super(message, options)
  }
}