import { ArgumentMetadata, Injectable, PipeTransform } from "@nestjs/common"
import { DataParserService } from "../data-parsing.ts"
import { ZodDtoStatic } from "@anatine/zod-nestjs"
import { ValidatorType } from "../validation.ts"

@Injectable()
export class AquariusValidatorPipe implements PipeTransform {
  constructor(private parser: DataParserService) {
  }

  transform(value: any, metadata: ArgumentMetadata): Promise<any> {
    console.log(metadata)

    const zodSchema = (metadata.metatype as ZodDtoStatic)?.zodSchema as ValidatorType<any>

    if (zodSchema) {
      return this.parser.parseData({}, value, zodSchema)
    }
    else {
      if (metadata.metatype?.name === "Number") {
        // Note that URL params will ALWAYS be integers and never floats, so I think this okay.
        return Promise.resolve(parseInt(value))
      }
      else {
        return Promise.resolve(value)
      }
    }
  }
}
