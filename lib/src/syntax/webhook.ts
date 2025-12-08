import { HttpMethod } from "../definitions";

/**
 * Webhook decorator factory for describing outbound HTTP requests.
 *
 * @param config configuration
 * @example
```
@webhook({
  name: "userCreated",
  method: "POST",
  description: "Fired when a new user is created"
})
class UserCreatedWebhook {
  @request
  request(@body body: UserCreatedPayload) {}

  @response({ status: 200 })
  acknowledgment(@body body: AcknowledgmentResponse) {}
}
```
 */
export function webhook(config: WebhookConfig) {
  return (target: any) => {};
}

export interface WebhookConfig {
  /** Unique name/identifier for the webhook */
  name: string;
  /** HTTP method (usually POST) */
  method: HttpMethod;
  /** Description of when this webhook is triggered */
  description?: string;
  /** Optional grouping tags */
  tags?: string[];
}

