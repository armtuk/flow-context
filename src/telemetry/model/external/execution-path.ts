import {z} from "zod"

export const callExecutionRecordValidator = z.object({
  invocations: z.number(),
  totalDurationMillis: z.number(),
  cardinality: z.number()
})

export type CallExecutionRecord = z.infer<typeof callExecutionRecordValidator>

export const executionPathElementValidator = z.object({
  requestId: z.string(),
  name: z.string(),
  timestamp: z.date()
}).strict()

export type ExecutionPathElement = z.infer<typeof executionPathElementValidator>

export const executionPathSetValidator = z.object({
  timestamp: z.date(),
  name: z.string(),
  paths: z.record(z.string(), callExecutionRecordValidator),
  durationMillis: z.number(),
  completed: z.boolean()
}).strict()

export type ExecutionPathSet = z.infer<typeof executionPathSetValidator>