import {AuthAttempted, AuthContext, AuthScopes, JWTAuthenticated} from "../Authentication.service"

export interface OAuthAuthorizer {
  authorize: (authContext: AuthContext<JWTAuthenticated>, scopes: AuthScopes) => Promise<AuthContext<AuthAttempted>>
}
