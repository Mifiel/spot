/**
 * Decorator for describing a security header used across the entire API.
 * 
 * This should be used only once within an `@api` decorated class.
 * 
 * @example
```
@api({
  // ...
})
class Api {
  @securityHeader
  'x-auth-token': string;
  
  // With optional parameters
  @securityHeader({
    authType: "http",
    scheme: "bearer",
    in: "header"
  })
  'authorization': string;
  
  // With custom name and auth scheme name
  @securityHeader({
    name: "X-API-Key",
    authType: "apiKey",
    in: "header",
    authName: "ApiKeyAuth"
  })
  'apiKey': string;
  
  // Multiple security headers are supported!
  @securityHeader({
    authType: "oauth2",
    authName: "OAuth2"
  })
  'oauth': string;
}
```
 */
export function securityHeader(
  config?: SecurityHeaderConfig
): (target: any, propertyKey: string) => void;
export function securityHeader(target: any, propertyKey: string): void;
export function securityHeader(
  configOrTarget?: SecurityHeaderConfig | any,
  propertyKey?: string
): any {
  if (
    typeof configOrTarget === "object" &&
    configOrTarget !== null &&
    propertyKey === undefined
  ) {
    // Called as decorator factory: @securityHeader({...})
    return (target: any, key: string) => {};
  } else {
    // Called as simple decorator: @securityHeader
    return;
  }
}

export interface SecurityHeaderConfig {
  /** Name of the security header. If not provided, uses the property key */
  name?: string;
  /** Authentication type. Defaults to "apiKey" */
  authType?: "apiKey" | "http" | "oauth2" | "openIdConnect";
  /** Authentication scheme (for HTTP auth type) */
  scheme?: string;
  /** Location of the API key (for apiKey type). Defaults to "header" */
  in?: "query" | "header" | "cookie";
  /** Name for the security scheme in OpenAPI. Defaults to "SecurityHeader" */
  authName?: string;
}
