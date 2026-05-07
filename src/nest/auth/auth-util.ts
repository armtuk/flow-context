import {filter, map, Observable, of, OperatorFunction} from "rxjs"
import {conf} from "../../conf/application.conf"
import {Request} from "express"
import {JwtPayload} from "jsonwebtoken"
import {decode} from "./oauth2/OAuthJwtAuthorizer"

const jwtFromHeader = (request: Request): Observable<JwtPayload> => {
  return of(request.header(conf.auth.headerName)).pipe(
    filter(x => x !== undefined),
    filter(x => x.startsWith("Bearer")),
    map(x => x.slice(7)),
    map(x => decode(x))
  )
}