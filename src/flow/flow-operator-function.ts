import {OperatorFunction} from "rxjs"
import {FlowContext} from "./flow.ts"

export interface FlowOperatorFunction<T, U> extends OperatorFunction<FlowContext<T>, FlowContext<U>> {}
