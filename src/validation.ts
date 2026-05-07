import { ZodObject, ZodRecord } from "zod";
import { ObjectLiteral } from "./object-literal.ts"

export type ValidatorType<T> = ZodObject | ZodRecord

export const opt = <T extends ObjectLiteral>(dstKey: string, source: T, key: string): Record<string, any> => {
  return source.hasOwnProperty(key) ? { [dstKey]: source[key] } : {}
}

