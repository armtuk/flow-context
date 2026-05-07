import {z} from "zod"

export const paginatedParamsValidator = z.object({
  offset: z.number().gte(0).optional().describe("Offset into the set of search results to start from. I.e. the offset will make the n<sup>th</sup> result be the first returned."),
  limit: z.number().gte(1).lte(1000).default(100).optional().describe("The number of results to return in the response between 1 and 1000.")
})
export type PaginationParams = z.infer<typeof paginatedParamsValidator>

export interface Pagination extends PaginationParams {
  offset: number
  limit: number
}