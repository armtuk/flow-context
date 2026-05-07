import { z } from 'zod';

export const userValidator = z.object({
  mail: z.string(),
  id: z.string(),
  givenName: z.string().nullable(),
  surname: z.string().nullable(),
  displayName: z.string(),
  userPrincipalName: z.string()
})

export type MicrosoftUser = z.infer<typeof userValidator>

export const groupValidator = z.object({
  "id": z.string(),
  "deletedDateTime": z.date().nullable(),
  "classification": z.string().nullable(),
  "createdDateTime": z.date().nullable(),
  "creationOptions": z.string().array(),
  "description": z.string().nullable(),
  "displayName": z.string(),
  "expirationDateTime": z.date().nullable(),
  "groupTypes": z.string().array(),
  "isAssignableToRole": z.boolean().nullable(),
  "mail": z.string().nullable(),
  "mailEnabled": z.boolean(),
  "mailNickname": z.string(),
  "renewedDateTime": z.date().nullable(),
  "resourceBehaviorOptions": z.string().array(),
  "resourceProvisioningOptions": z.string().array(),
  "securityEnabled": z.boolean(),
  "securityIdentifier": z.string(),
  "theme": z.string().nullable(),
  "uniqueName": z.string().nullable(),
  "visibility": z.string().nullable()
})

export type MicrosoftGroup = z.infer<typeof groupValidator>


export const memberOfValidator = z.object({
  value: groupValidator.array()
})

export type MicrosoftUserMemberOf = z.infer<typeof memberOfValidator>
