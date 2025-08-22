import { api, endpoint, request, body } from "@airtasker/spot";

@api({ name: "string-formats-api" })
class StringFormatsApi {}

@endpoint({
  method: "POST",
  path: "/user"
})
class CreateUserEndpoint {
  @request
  request(
    @body body: CreateUserBody
  ) {}
}

interface CreateUserBody {
  name: string;
  
  /** User's email address
   * @oaSchemaProp format
   * "email"
   */
  email: string;
  
  /** User's unique identifier
   * @oaSchemaProp format
   * "uuid"
   */
  userId: string;
  
  /** User's phone number
   * @oaSchemaProp pattern
   * "^\\+[1-9]\\d{1,14}$"
   */
  phone: string;
}
