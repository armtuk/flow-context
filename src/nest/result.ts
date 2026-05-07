import {Observable, OperatorFunction} from "rxjs";
import {
  BadRequestException, ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException, RequestTimeoutException,
  UnauthorizedException
} from "@nestjs/common"
import {FlowContext, Flow as F} from "../flow/flow.ts"
import {FlowOperatorFunction} from "../flow/flow-operator-function.ts";
import {Result} from "../flow/web/result.ts";

export const Flow = {
  Result: {
    Ok: <T>(): FlowOperatorFunction<T, Result<T>> => <T>(op$: Observable<FlowContext<T>>) => op$.pipe(
      F.map(fc => new Result<T>(fc.context, 200, fc.data)),
    ),

    Forbidden: <T>(message: string, cause?: Error): OperatorFunction<FlowContext<Result<T>>, FlowContext<Result<T>>> =>
      F.map(fc => new Result<T>(fc.context, 403, null, new ForbiddenException(message, { description: message, cause }))),

    NotFound: <T>(message: string, data?: any, cause?: Error): OperatorFunction<FlowContext<Result<T>>, FlowContext<Result<T>>> =>
      F.map(fc => new Result<T>(fc.context, 404, null, new NotFoundException(message, { description: message, cause }))),

    BadRequest: <T>(message: string, data?: any, cause?: Error): OperatorFunction<FlowContext<Result<T>>, FlowContext<Result<T>>> =>
      F.map(fc => new Result<T>(fc.context, 400, null, new BadRequestException(message, { description: message, cause }))),

    InternalServerError: <T>(message: string, data?: any, cause?: Error): OperatorFunction<FlowContext<Result<T>>, FlowContext<Result<T>>> =>
      F.map(fc => new Result<T>(fc.context, 500, null, new InternalServerErrorException(message, { description: message, cause }))),

    Unauthorized: <T>(message: string, data?: any, cause?: Error): OperatorFunction<FlowContext<Result<T>>, FlowContext<Result<T>>> =>
      F.map(fc => new Result<T>(fc.context, 401, null, new UnauthorizedException(message, { description: message, cause }))),

    Timeout: <T>(message: string, data?: any, cause?: Error): OperatorFunction<FlowContext<Result<T>>, FlowContext<Result<T>>> =>
      F.map(fc => new Result<T>(fc.context, 408, null, new RequestTimeoutException(message, { description: message, cause }))),

    Conflict: <T>(message: string, data?: any, cause?: Error): OperatorFunction<FlowContext<Result<T>>, FlowContext<Result<T>>> =>
      F.map(fc => new Result<T>(fc.context, 409, null, new ConflictException(message, { description: message, cause })))
  }
}