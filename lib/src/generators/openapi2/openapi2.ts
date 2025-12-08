import assertNever from "assert-never";
import {
  Config,
  Contract,
  DefaultResponse,
  Endpoint,
  HttpMethod,
  isSpecificResponse,
  Request,
  Response,
  Webhook
} from "../../definitions";
import { TypeTable } from "../../types";
import { KeyOfType } from "../../util";
import {
  pathParamToPathParameterObject,
  queryParamToQueryParameterObject,
  requestHeaderToHeaderParameterObject,
  responseHeaderToHeaderObject
} from "./openapi2-parameter-util";
import {
  BodyParameterObject,
  DefinitionsObject,
  HeaderObject,
  HeaderParameterObject,
  OpenApiV2,
  OperationObject,
  ParameterObject,
  PathItemObject,
  PathParameterObject,
  PathsObject,
  QueryParameterObject,
  ResponseObject,
  ResponsesObject,
  SecurityDefinitionsObject,
  WebhooksObject
} from "./openapi2-specification";
import {
  typeToSchemaObject,
  isReferenceSchemaObject
} from "./openapi2-type-util";

const DEFAULT_SECURITY_HEADER_SCHEME_NAME = "SecurityHeader";

export function generateOpenAPI2(contract: Contract): OpenApiV2 {
  const typeTable = TypeTable.fromArray(contract.types);
  const openapi: OpenApiV2 = {
    swagger: "2.0",
    info: {
      title: contract.name,
      description: contract.description,
      version: contract.version ?? "0.0.0"
    },
    consumes: ["application/json"],
    produces: ["application/json"],
    paths: endpointsToPathsObject(
      contract.endpoints,
      typeTable,
      contract.config
    ),
    definitions: contractTypesToDefinitionsObject(contract.types, typeTable),
    securityDefinitions: contractSecurityToSecurityDefinitionsObject(
      contract.security
    ),
    security:
      contract.security && contract.security.length > 0
        ? [
            contract.security.reduce(
              (acc, securityHeader) => {
                acc[
                  securityHeader.authName || DEFAULT_SECURITY_HEADER_SCHEME_NAME
                ] = [];
                return acc;
              },
              {} as Record<string, string[]>
            )
          ]
        : undefined,
    "x-webhooks": contract.webhooks && webhooksToWebhooksObject(
      contract.webhooks,
      typeTable,
      contract.config
    )
  };

  return openapi;
}

function contractTypesToDefinitionsObject(
  types: Contract["types"],
  typeTable: TypeTable
): DefinitionsObject | undefined {
  if (types.length === 0) {
    return;
  }

  return types.reduce<DefinitionsObject>((acc, t) => {
    const schemaObject = typeToSchemaObject(t.typeDef.type, typeTable);
    if (!isReferenceSchemaObject(schemaObject)) {
      schemaObject.description = t.typeDef.description;
    }
    acc[t.name] = schemaObject;
    return acc;
  }, {});
}

function contractSecurityToSecurityDefinitionsObject(
  security: Contract["security"]
): SecurityDefinitionsObject | undefined {
  if (!security || security.length === 0) {
    return undefined;
  }

  return security.reduce((acc, securityHeader) => {
    acc[securityHeader.authName || DEFAULT_SECURITY_HEADER_SCHEME_NAME] = {
      type: "apiKey",
      in: "header",
      name: securityHeader.name,
      description: securityHeader.description
    };
    return acc;
  }, {} as SecurityDefinitionsObject);
}

function endpointsToPathsObject(
  endpoints: Endpoint[],
  typeTable: TypeTable,
  config: Config
): PathsObject {
  return endpoints.reduce<PathsObject>((acc, endpoint) => {
    const pathName = endpoint.path
      .split("/")
      .map(component =>
        component.startsWith(":") ? `{${component.slice(1)}}` : component
      )
      .join("/");

    acc[pathName] = acc[pathName] ?? {};
    const pathItemMethod = httpMethodToPathItemMethod(endpoint.method);
    acc[pathName][pathItemMethod] = endpointToOperationObject(
      endpoint,
      typeTable,
      config
    );
    return acc;
  }, {});
}

function endpointToOperationObject(
  endpoint: Endpoint,
  typeTable: TypeTable,
  config: Config
): OperationObject {
  const endpointRequest = endpoint.request;

  // Determine consumes from request body content type
  let consumes: string[] | undefined;
  if (endpointRequest?.body?.contentType) {
    consumes = [endpointRequest.body.contentType];
  }

  return {
    tags: endpoint.tags.length > 0 ? endpoint.tags : undefined,
    description: endpoint.description,
    summary: endpoint.summary,
    operationId: endpoint.name,
    consumes,
    parameters:
      endpointRequest &&
      endpointRequestToParameterObjects(endpointRequest, typeTable, config),
    responses: endpointResponsesToResponsesObject(
      {
        specific: endpoint.responses,
        default: endpoint.defaultResponse
      },
      typeTable
    )
  };
}

function endpointRequestToParameterObjects(
  request: Request,
  typeTable: TypeTable,
  config: Config
): ParameterObject[] {
  const pathParameters: PathParameterObject[] = request.pathParams.map(p =>
    pathParamToPathParameterObject(p, typeTable)
  );

  const queryParameters: QueryParameterObject[] = request.queryParams.map(p =>
    queryParamToQueryParameterObject(p, typeTable, config)
  );

  const headerParameters: HeaderParameterObject[] = request.headers.map(p =>
    requestHeaderToHeaderParameterObject(p, typeTable)
  );

  const bodyParameter: BodyParameterObject | undefined = request.body && {
    in: "body",
    name: "Body", // name has no effect on the body parameter
    required: true, // TODO: currently Spot does not support optional request body
    schema: typeToSchemaObject(request.body.type, typeTable)
  };

  const parameters: ParameterObject[] = [];

  return parameters
    .concat(pathParameters, queryParameters, headerParameters)
    .concat(bodyParameter ?? []);
}

function endpointResponsesToResponsesObject(
  responses: {
    specific: Response[];
    default?: DefaultResponse;
  },
  typeTable: TypeTable
): ResponsesObject {
  const responsesObject = responses.specific.reduce<ResponsesObject>(
    (acc, response) => {
      acc[response.status.toString(10)] = endpointResponseToResponseObject(
        response,
        typeTable
      );
      return acc;
    },
    {}
  );

  if (responses.default) {
    responsesObject.default = endpointResponseToResponseObject(
      responses.default,
      typeTable
    );
  }

  return responsesObject;
}

function endpointResponseToResponseObject(
  response: Response | DefaultResponse,
  typeTable: TypeTable
): ResponseObject {
  const description =
    response.description ??
    (isSpecificResponse(response)
      ? `${response.status} response`
      : "default response");

  const headers =
    response.headers.length > 0
      ? response.headers.reduce<{ [name: string]: HeaderObject }>(
          (acc, header) => {
            acc[header.name] = responseHeaderToHeaderObject(header, typeTable);
            return acc;
          },
          {}
        )
      : undefined;

  const schema =
    response.body && typeToSchemaObject(response.body.type, typeTable);

  return { description, headers, schema };
}

function httpMethodToPathItemMethod(
  method: HttpMethod
): KeyOfType<PathItemObject, OperationObject> {
  switch (method) {
    case "GET":
      return "get";
    case "PUT":
      return "put";
    case "POST":
      return "post";
    case "DELETE":
      return "delete";
    case "PATCH":
      return "patch";
    case "HEAD":
      return "head";
    default:
      assertNever(method);
  }
}

function webhooksToWebhooksObject(
  webhooks: Webhook[],
  typeTable: TypeTable,
  config: Config
): WebhooksObject {
  return webhooks.reduce<WebhooksObject>((acc, webhook) => {
    const pathItem: PathItemObject = webhookToPathItemObject(webhook, typeTable, config);
    acc[webhook.name] = pathItem;
    return acc;
  }, {});
}

function webhookToPathItemObject(
  webhook: Webhook,
  typeTable: TypeTable,
  config: Config
): PathItemObject {
  const operation = webhookToOperationObject(webhook, typeTable, config);
  
  // Webhooks typically use POST, but we support the method defined by the user
  switch (webhook.method) {
    case "GET":
      return { get: operation };
    case "POST":
      return { post: operation };
    case "PUT":
      return { put: operation };
    case "PATCH":
      return { patch: operation };
    case "DELETE":
      return { delete: operation };
    case "HEAD":
      return { head: operation };
    default:
      assertNever(webhook.method);
  }
}

function webhookToOperationObject(
  webhook: Webhook,
  typeTable: TypeTable,
  config: Config
): OperationObject {
  const webhookRequest = webhook.request;

  let consumes: string[] | undefined;
  if (webhookRequest?.body?.contentType) {
    consumes = [webhookRequest.body.contentType];
  }

  return {
    summary: webhook.summary,
    description: webhook.description,
    tags: webhook.tags.length > 0 ? webhook.tags : undefined,
    operationId: webhook.name,
    consumes,
    parameters:
      webhookRequest &&
      webhookRequestToParameterObjects(webhookRequest, typeTable, config),
    responses: webhookResponsesToResponsesObject(
      {
        responses: webhook.responses,
        default: webhook.defaultResponse
      },
      typeTable
    )
  };
}

function webhookRequestToParameterObjects(
  request: Request,
  typeTable: TypeTable,
  config: Config
): ParameterObject[] {
  const parameters: ParameterObject[] = [];

  // Query parameters
  const queryParameters: QueryParameterObject[] = request.queryParams.map(
    p => queryParamToQueryParameterObject(p, typeTable, config)
  );

  // Header parameters  
  const headerParameters: HeaderParameterObject[] = request.headers.map(
    p => requestHeaderToHeaderParameterObject(p, typeTable)
  );

  // Body parameter (if exists)
  if (request.body) {
    const bodyParameter: BodyParameterObject = {
      name: "body",
      in: "body",
      required: true,
      schema: typeToSchemaObject(request.body.type, typeTable)
    };
    parameters.push(bodyParameter);
  }

  return parameters.concat(queryParameters, headerParameters);
}

function webhookResponsesToResponsesObject(
  responses: {
    responses: Response[];
    default?: DefaultResponse;
  },
  typeTable: TypeTable
): ResponsesObject {
  const responsesObject: ResponsesObject = {};

  for (const response of responses.responses) {
    responsesObject[response.status.toString()] = endpointResponseToResponseObject(
      response,
      typeTable
    );
  }

  if (responses.default) {
    responsesObject.default = endpointResponseToResponseObject(
      responses.default,
      typeTable
    );
  }

  return responsesObject;
}
