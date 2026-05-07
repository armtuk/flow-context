import { z } from "zod";

export const userIdValidator = z.string()
export const GUIDValidator = z.string().uuid()

export type UserId = z.infer<typeof userIdValidator>
export type GUID = z.infer<typeof GUIDValidator>

export const roleDomains = {
  azureEntra: "AzureEntra",
  cognito: "Cognito",
} as const

export const roleValidator = z.object({
  roleId: z.string(),
  roleName: z.string().describe("A short textual description of the role, for example 'GlobalAdmin', 'SalesPerson', 'SiteAdministrator' etc."),
  roleDomain: z.string().describe("Represents the source system/domain this role is appropriate for. For example web users may use Cognito and roles defined in cognito, but internal company users may use Active Directory/Entra or LDAP."),
  createdTimestamp: z.date(),
  updatedTimestamp: z.date()
})

export type Role = z.infer<typeof roleValidator>

export const roleAssignmentValidator = z.object({
  role: roleValidator,
  roleAssociation: z.string().optional(),
  validFromTimestamp: z.date().optional().describe("When the role will become active. If this date is in the past then the role is considered active."),
  validToTimestamp: z.date().optional().describe("When the role will cease to be active. If this date is in the future then the role is considered active."),
  createdTimestamp: z.date(),
  updatedTimestamp: z.date()
})

export type roleAssignment = z.infer<typeof roleAssignmentValidator>

export const userValidator = z.object({
  id: userIdValidator,
  guid: z.string().min(1),
  email: z.string(),
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  groups: z.array(z.string()).optional(),
  lastActivityTimestamp: z.date().optional(),
  createdTimestamp: z.date(),
  modifiedTimestamp: z.date(),
  deletedTimestamp: z.date().nullable().describe("Timestamp when the user was deleted, if null, then the user is not deleted."),

  activeStartTimestamp: z.date().nullable().describe("From when the user is considered active, if null, then the user is not active"),
  activeEndTimestamp: z.date().nullable().describe("When the user ceased to be active, if null, then the user is still active. This means there are still active records associated to this user, but they are no longer able to login and interact with the system."),

  roleAssignments: roleAssignmentValidator.array()
}).strict()

export type User = z.infer<typeof userValidator>

export class UserOps {
  static rolesForDomain = (user: User, roleDomainName: string) => user.roleAssignments.filter(x => x.role.roleDomain === roleDomainName)

  static listAllRoleNames = (user: User): string[] => {
    return (user.roleAssignments.map(x => x.role.roleName) || [])
  }

  static hasOneOfRoles = (user: User, roles: string[]): boolean => {
    return !!(UserOps.listAllRoleNames(user).find(x => {
      return roles.includes(x)
    }))
  }
}
