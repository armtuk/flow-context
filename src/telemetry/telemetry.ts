import { conf } from "../conf/application.conf.ts"
import { redactLoggingEntries, topLevelCopy } from "./telemetry.service.ts"
import { Module } from "@nestjs/common"
import { NestApplicationContext } from "@nestjs/core/nest-application-context"
import { valueOnlyCopy } from "../util/object-utils.ts";

export function sanitizePayload(value: any): any {
  if (value === null || typeof value !== "object") return value
  if (value.hasOwnProperty("module") && (value.module instanceof Module || value.module instanceof NestApplicationContext)) {
    return "{Nest-Internal-Object}"
  }

  const valueCopy = valueOnlyCopy(value)

  const body = Object.fromEntries(redactLoggingEntries(Object.entries(valueCopy).filter(x => valueCopy.hasOwnProperty(x[0])), 0, new Set([valueCopy])))
  try {
    if (body && JSON.stringify(body).length > conf.telemetry.logObjectTruncateSize) {
      return [topLevelCopy(body), true]
    }
    else {
      if (body) {
        return [body, false]
      }
      else {
        return body
      }
    }
  }
  catch (err) {
    if (err instanceof RangeError) {
      return [topLevelCopy(body), true]
    }
    else {
      const body2 = Object.fromEntries(redactLoggingEntries(Object.entries(valueCopy).filter(x => valueCopy.hasOwnProperty(x[0])), 0, new Set([valueCopy])))
      throw err
    }
  }

}
