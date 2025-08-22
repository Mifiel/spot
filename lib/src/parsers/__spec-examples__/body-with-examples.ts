import { api, endpoint, request, body } from "@airtasker/spot";

@api({ name: "example-test-api" })
class ExampleTestApi {}

@endpoint({
  method: "POST",
  path: "/users"
})
class CreateUserEndpoint {
  @request
  request(
    @body body: CreateUserBody
  ) {}
}

interface CreateUserBody {
  /** User's first name
   * @example user-name
   * "John"
   */
  firstName: string;
  
  /** User's age
   * @example user-age
   * 25
   */
  age: number;
  
  /** User's email address
   * @example user-email
   * "john@example.com"
   * @oaSchemaProp format
   * "email"
   */
  email: string;
  
  /** User's active status
   * @example user-active
   * true
   */
  active: boolean;
  
  /** User's unique identifier
   * @example user-uuid
   * "550e8400-e29b-41d4-a716-446655440000"
   * @oaSchemaProp format
   * "uuid"
   */
  id: string;
}
