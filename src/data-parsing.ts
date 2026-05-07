import { ZodNullable, ZodObject, ZodOptional, ZodRawShape, ZodRecord, ZodTypeAny } from "zod";
import { setFromStringPath } from "./util/object-utils.ts"
import { FlowLogging } from "./flow-logging.ts";
import { TelemetryService } from "./telemetry/telemetry.service.ts";
import { ValidatorType } from "./validation.ts";

export class DataParserError extends Error {
  constructor(public element: string[], cause?: Error) {
    super("Element missing from data object: " + element.join("/"), { cause })
  }
}

export class DataParserService extends FlowLogging {
  className = "DataParserService"

  constructor(telemetryService: TelemetryService) {
    super(telemetryService)
  }

  getZodShape = <T>(validator: ValidatorType<T>, property: string) => {
    const zodShape: ZodTypeAny = (validator as ZodObject<ZodRawShape>).shape[property]

    if (!zodShape) {
      throw new DataParserError([property])
    }

    // I hope it's always nested this way around... nope....
    if (zodShape._def.typeName === "ZodOptional" || zodShape._def.typeName === "ZodNullable") {
      if (zodShape._def.typeName === "ZodOptional") {
        if ((zodShape as ZodOptional<ZodTypeAny>)._def.innerType._def.typeName === "ZodNullable") {
          return ((zodShape as ZodOptional<ZodTypeAny>)._def.innerType as ZodNullable<ZodTypeAny>)._def.innerType
        }
        else {
          return (zodShape as ZodOptional<ZodTypeAny>)._def.innerType
        }
      }
      else {
        if ((zodShape as ZodNullable<ZodTypeAny>)._def.innerType._def.typeName === "ZodOptional") {
          return ((zodShape as ZodNullable<ZodTypeAny>)._def.innerType as ZodOptional<ZodTypeAny>)._def.innerType
        }
        else {
          return (zodShape as ZodNullable<ZodTypeAny>)._def.innerType
        }
      }
    }
    else {
      return zodShape
    }
  }


  parseData<Output>(dest: any, dataObject: any, validator: ValidatorType<Output>): Output {
    const ar = Object.entries(dataObject)

    const extractAndParse = (zodShape: ZodTypeAny, value: any): any => {
      switch (zodShape._def.typeName) {
        case "ZodObject":
        case "ZodRecord":
          return this.parseData({}, value, zodShape as (ZodObject<ZodRawShape> | ZodRecord))
        case "ZodLazy":
          return this.parseData({}, value, (zodShape as any)._def.getter())
        case "ZodDate":
          return new Date(value.toString())
        case "ZodNumber":
          return parseFloat(value.toString())
        case "ZodString":
        case "ZodEnum":
          return value
        case "ZodBoolean":
          return value
        case "ZodArray":
          const elem = value as Array<any>
          if (!zodShape) {
            throw new DataParserError([])
          }
          return elem.map(e => extractAndParse((zodShape as any)._def.type, e))
        case "ZodAny":
          return value
        default:
          return value
      }
    }

    ar.reduce((p, cur: [string, any]) => {
      const [key, value] = cur

      const zodShape = this.getZodShape(validator, key)

      if (value === null || value === undefined) {
        setFromStringPath(dest, key, value)
      }
      else {
        if (!zodShape) {
          throw new DataParserError([key])
        } else {
          try {
            setFromStringPath(dest, key, extractAndParse(zodShape, value))
          }
          catch (e) {
            if (e instanceof DataParserError) {
              throw new DataParserError([key, ...e.element], e)
            }
          }
        }
      }

      return dest
    }, {})

    return dest
  }


}

