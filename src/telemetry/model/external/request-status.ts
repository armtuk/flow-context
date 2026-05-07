import { z } from "zod"

export const requestStatusValidator = z.object({
  requestId: z.string(),
  startTime: z.date(),
  isCompleted: z.boolean(),
  totalDurationMillis: z.number().optional()
}).strict()

export type RequestStatus = z.infer<typeof requestStatusValidator> 