
export interface TypeCallStackEntry {
  name: string
  id: string | undefined
}

export type TypeCallStack = TypeCallStackEntry[]

export const emptyTypeCallStack = []
