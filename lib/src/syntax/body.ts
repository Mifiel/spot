/**
 * Decorator for describing the body of requests and responses. This is used to decorate a parameter object in `@request` and `@response` decorated methods.
 *
 * @example
```
@endpoint({
  // ...
})
class CreateUserEndpoint {
  @request
  request(
    @body body: CreateUserBody
    // ...
  ) {}
  // ...

  @response(
    // ...
  )
  successResponse(
    @body body: UserBody
    // ...
  ) {}
  // ...
}

interface CreateUserBody {
  firstName: string;
  lastName: string;
}

interface UserBody {
  firstName: string;
  lastName: string;
}
```
 * 
 * @example With custom content type
```
@endpoint({
  // ...
})
class UploadFileEndpoint {
  @request
  request(
    @body({ contentType: "multipart/form-data" }) body: FileUploadBody
    // ...
  ) {}
  // ...
}

interface FileUploadBody {
  file: File;
  description: string;
}
```
 */
export declare function body(
  target: any,
  propertyKey: string,
  parameterIndex: number
): void;

export declare function body(
  config: BodyConfig
): (target: any, propertyKey: string, parameterIndex: number) => void;

export interface BodyConfig {
  contentType: string;
}
