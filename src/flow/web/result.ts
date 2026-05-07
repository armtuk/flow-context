import {
  BadRequestException, ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException, RequestTimeoutException, UnauthorizedException
} from "@nestjs/common"
import { flowContext, FlowContext } from "../flow.ts"
import { emptyTypeCallStack } from "../../type-call-stack.ts"
import { RequestContext } from "../../web/request-context.ts";

// I don't love this particular construct - an algebraic data type would be better, but it might just not work that well here.
export class Result<T> {
  // @ts-ignore
  data: T
  // TODO figure out how to encode content type here properly too
  constructor(public context: RequestContext, public httpStatus: number, data: T | null, public error: any = {}) {
    if (data)
      this.data = data
  }

  isSuccess() { return this.httpStatus === 200 }
  isAuthFailure() { return this.httpStatus === 401 || this.httpStatus === 403 }

  asFlow = () => flowContext(this.context)(this)

  static Ok = (context: RequestContext) => <T>(data: T) => {
    return new Result<T>(context, 200, data)
  }

  static Forbidden = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new Result<T>(context, 403, null, new ForbiddenException(message, { description: message, cause }))
  }

  static NotFound = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new Result<T>(context, 404, null, new NotFoundException(message, {
      description: message,
      cause,
    }))
  }

  static BadRequest = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new Result<T>(context, 400, null, new BadRequestException(message, { description: message, cause }))
  }

  static InternalServerError = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new Result<T>(context, 500, null, new InternalServerErrorException(message, { description: message, cause }))
  }

  static Unauthorized = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new Result<T>(context, 401, null, new UnauthorizedException(message, { description: message, cause }))
  }

  static Timeout = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new Result<T>(context, 408, null, new RequestTimeoutException(message, { description: message, cause }))
  }

  static Conflict = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new Result<T>(context, 409, null, new ConflictException(message, { description: message, cause }))
  }
}


export class ContextResult {
  static Ok = <T>(fc: FlowContext<T>) => {
    return fc.apply(new Result<T>(fc.context, 200, fc.data))
  }

  static Forbidden = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new FlowContext<Result<T>>(context, new Result<T>(context, 403, null, new ForbiddenException(message, { description: message, cause })), emptyTypeCallStack, [])
  }

  static NotFound = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new FlowContext<Result<T>>(context, new Result<T>(context, 404, null, new NotFoundException(message, {
      description: message,
      cause,
    })), emptyTypeCallStack, [])
  }

  static BadRequest = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new FlowContext<Result<T>>(context, new Result<T>(context, 400, null, new BadRequestException(message, { description: message, cause })), emptyTypeCallStack, [])
  }

  static InternalServerError = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new FlowContext<Result<T>>(context, new Result<T>(context, 500, null, new InternalServerErrorException(message, { description: message, cause })), emptyTypeCallStack, [])
  }

  static Unauthorized = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new FlowContext<Result<T>>(context, new Result<T>(context, 401, null, new UnauthorizedException(message, { description: message, cause })), emptyTypeCallStack, [])
  }

  static Timeout = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new FlowContext<Result<T>>(context, new Result<T>(context, 408, null, new RequestTimeoutException(message, { description: message, cause })), emptyTypeCallStack, [])
  }

  static Conflict = (context: RequestContext) => <T>(message: string, data?: any, cause?: Error) => {
    return new FlowContext<Result<T>>(context, new Result<T>(context, 409, null, new ConflictException(message, { description: message, cause })), emptyTypeCallStack, [])
  }
}
