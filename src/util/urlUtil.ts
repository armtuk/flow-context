import { Request } from 'express';
export const urlFromRequest = (request: Request | undefined) => {
  if (request?.originalUrl) {
    // Because for some reason, request.originalURL when we run in local mode is just the path, not the full URL!!
    if (request.originalUrl.startsWith("http")) {
      return new URL(request.originalUrl)
    }
    else {
      return new URL(`${request.protocol}://${request.get('host')}${request.originalUrl}`)
    }
  }
  else return undefined
}
