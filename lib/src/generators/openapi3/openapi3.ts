import assertNever from "assert-never";
import {
  Body,
  Config,
  Contract,
  DefaultResponse,
  Endpoint,
  Example,
  Header,
  HttpMethod,
  isSpecificResponse,
  Oa3ServerVariable,
  Request,
  Response,
  SecurityHeader,
  Webhook
} from "../../definitions";
import {
  areStringLiteralTypes,
  isArrayType,
  isNotNullType,
  isObjectType,
  isUnionType,
  possibleRootTypes,
  Type,
  TypeTable
} from "../../types";
import { KeyOfType } from "../../util";
import {
  ComponentsObject,
  HeaderObject,
  HeaderParameterObject,
  OpenApiV3,
  OperationObject,
  ParameterObject,
  PathItemObject,
  PathParameterObject,
  PathsObject,
  QueryParameterObject,
  RequestBodyObject,
  ResponseObject,
  ResponsesObject,
  ExamplesSet,
  ServerObject,
  ServerVariableObject,
  WebhooksObject
} from "./openapi3-specification";
import {
  typeToSchemaOrReferenceObject,
  isReferenceObject,
  exampleToOpenApiExampleSet
} from "./openapi3-type-util";

const DEFAULT_SECURITY_HEADER_SCHEME_NAME = "SecurityHeader";

export function generateOpenAPI3(contract: Contract): OpenApiV3 {
  const typeTable = TypeTable.fromArray(contract.types);

  const openapi: OpenApiV3 = {
    openapi: "3.0.2",
    info: {
      title: contract.name,
      description: contract.description,
      version: contract.version ?? "0.0.0"
    },
    paths: endpointsToPathsObject(
      contract.endpoints,
      typeTable,
      contract.config
    ),
    components: contractToComponentsObject(contract, typeTable),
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
    servers: contract.oa3servers && contractToOa3ServerObject(contract),
    "x-webhooks": contract.webhooks && webhooksToWebhooksObject(
      contract.webhooks,
      typeTable,
      contract.config
    )
  };

  return openapi;
}

function contractToComponentsObject(
  contract: Contract,
  typeTable: TypeTable
): ComponentsObject | undefined {
  if (
    contract.types.length === 0 &&
    (!contract.security || contract.security.length === 0)
  ) {
    return undefined;
  }

  return {
    schemas:
      contract.types.length > 0
        ? contractTypesToComponentsObjectSchemas(contract.types, typeTable)
        : undefined,
    securitySchemes:
      contract.security && contract.security.length > 0
        ? contract.security.reduce(
            (acc, securityHeader) => {
              const schemes = acc || {};
              schemes[
                securityHeader.authName || DEFAULT_SECURITY_HEADER_SCHEME_NAME
              ] = createSecuritySchemeObject(securityHeader);
              return schemes;
            },
            {} as ComponentsObject["securitySchemes"]
          )
        : undefined
  };
}

function createSecuritySchemeObject(security: SecurityHeader) {
  const authType = security.authType || "apiKey";
  const inLocation = security.in || "header";

  switch (authType) {
    case "apiKey":
      return {
        type: "apiKey" as const,
        in: inLocation,
        name: security.name,
        description: security.description
      };
    case "http":
      return {
        type: "http" as const,
        scheme: security.scheme || "bearer",
        description: security.description
      };
    case "oauth2":
      return {
        type: "oauth2" as const,
        flows: {}, // This would need additional configuration
        description: security.description
      };
    case "openIdConnect":
      return {
        type: "openIdConnect" as const,
        openIdConnectUrl: "", // This would need additional configuration
        description: security.description
      };
    default:
      return {
        type: "apiKey" as const,
        in: inLocation,
        name: security.name,
        description: security.description
      };
  }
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
  const endpointRequestBody = endpointRequest?.body;

  return {
    tags: endpoint.tags.length > 0 ? endpoint.tags : undefined,
    description: endpoint.description,
    summary: endpoint.summary,
    operationId: endpoint.name,
    parameters:
      endpointRequest &&
      endpointRequestToParameterObjects(endpointRequest, typeTable, config),
    requestBody:
      endpointRequestBody &&
      endpointRequestBodyToRequestBodyObject(endpointRequestBody, typeTable),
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
  const pathParameters: PathParameterObject[] = request.pathParams.map(p => ({
    name: p.name,
    in: "path",
    description: p.description,
    required: true,
    schema: typeToSchemaOrReferenceObject(p.type, typeTable),
    examples: exampleToOpenApiExampleSet(p.examples)
  }));

  const queryParameters: QueryParameterObject[] = request.queryParams.map(
    p => ({
      name: p.name,
      in: "query",
      description: p.description,
      ...typeToQueryParameterSerializationStrategy(p.type, typeTable, config),
      required: !p.optional,
      schema: typeToSchemaOrReferenceObject(p.type, typeTable),
      examples: exampleToOpenApiExampleSet(p.examples)
    })
  );

  const headerParameters: HeaderParameterObject[] = request.headers.map(p => ({
    name: p.name,
    in: "header",
    description: p.description,
    required: !p.optional,
    schema: typeToSchemaOrReferenceObject(p.type, typeTable),
    examples: exampleToOpenApiExampleSet(p.examples)
  }));

  const parameters: ParameterObject[] = [];

  return parameters.concat(pathParameters, queryParameters, headerParameters);
}

function typeToQueryParameterSerializationStrategy(
  type: Type,
  typeTable: TypeTable,
  config: Config
): Pick<QueryParameterObject, "style" | "explode"> {
  const possibleTypes = possibleRootTypes(type, typeTable).filter(
    isNotNullType
  );

  if (possibleTypes.length === 0) {
    throw new Error("Unexpected error: query param resolved to no types");
  }

  // Style is ambigious for a union containing both object and array types
  // TODO: warn
  const possiblyObjectType = possibleTypes.some(isObjectType);
  const possiblyArrayType = possibleTypes.some(isArrayType);

  if (possiblyObjectType && !possiblyArrayType) {
    return { style: "deepObject", explode: true };
  }

  if (possiblyArrayType && !possiblyObjectType) {
    switch (config.paramSerializationStrategy.query.array) {
      case "ampersand": {
        return { style: "form", explode: true };
      }
      case "comma": {
        return { style: "form", explode: false };
      }
      default:
        assertNever(config.paramSerializationStrategy.query.array);
    }
  }

  return {};
}

function endpointRequestBodyToRequestBodyObject(
  requestBody: Body,
  typeTable: TypeTable
): RequestBodyObject {
  const contentType = requestBody.contentType ?? "application/json";
  const content = {
    [contentType]: {
      schema: typeToSchemaOrReferenceObject(requestBody.type, typeTable)
    }
  };

  // TODO: currently Spot does not support optional request body
  return { content, required: true };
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
            acc[header.name] = headerToHeaderObject(header, typeTable);
            return acc;
          },
          {}
        )
      : undefined;

  const content = response.body && {
    "application/json": {
      schema: typeToSchemaOrReferenceObject(response.body.type, typeTable)
    }
  };

  return { description, headers, content };
}

function headerToHeaderObject(
  header: Header,
  typeTable: TypeTable
): HeaderObject {
  return {
    description: header.description,
    required: !header.optional,
    schema: typeToSchemaOrReferenceObject(header.type, typeTable),
    examples: exampleToOpenApiExampleSet(header.examples)
  };
}

function contractTypesToComponentsObjectSchemas(
  types: Contract["types"],
  typeTable: TypeTable
): ComponentsObject["schemas"] {
  return types.reduce<Required<ComponentsObject>["schemas"]>((acc, t) => {
    const typeObject = typeToSchemaOrReferenceObject(t.typeDef.type, typeTable);
    if (!isReferenceObject(typeObject)) {
      typeObject.description = t.typeDef.description;
    }
    acc[t.name] = typeObject;
    return acc;
  }, {});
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



function contractToOa3ServerObject(
  contract: Contract
): ServerObject[] | undefined {
  if (contract.oa3servers?.length === 0) {
    return undefined;
  }
  const servers = contract.oa3servers;
  const serversObject: ServerObject[] = [];

  servers?.map(server => {
    const serverVariables =
      server.oa3ServerVariables.length > 0
        ? server.oa3ServerVariables.reduce<{
            [serverVariable: string]: ServerVariableObject;
          }>((acc, serverVariable) => {
            acc[serverVariable.parameterName] =
              oa3ServerVariableToServerVariableObject(serverVariable);
            return acc;
          }, {})
        : undefined;
    serversObject.push({
      url: server.url,
      description: server.description,
      variables: serverVariables
    });
  });
  return serversObject;
}

function oa3ServerVariableToServerVariableObject(
  oa3ServerVariable: Oa3ServerVariable
): ServerVariableObject {
  if (isUnionType(oa3ServerVariable.type)) {
    const nonNullTypes = oa3ServerVariable.type.types.filter(isNotNullType);
    if (areStringLiteralTypes(nonNullTypes)) {
      const enums = nonNullTypes.map(t => t.value);
      return {
        default: oa3ServerVariable.defaultValue,
        enum: enums
      };
    }
  }
  return {
    default: oa3ServerVariable.defaultValue
  };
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

  return {
    summary: webhook.summary,
    description: webhook.description,
    tags: webhook.tags.length > 0 ? webhook.tags : undefined,
    operationId: webhook.name,
    parameters:
      webhookRequest &&
      webhookRequestToParameterObjects(webhookRequest, typeTable, config),
    requestBody:
      webhookRequest?.body &&
      webhookRequestBodyToRequestBodyObject(webhookRequest.body, typeTable),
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
  // For webhooks, we typically don't have path parameters, but we support headers and query params
  const queryParameters: QueryParameterObject[] = request.queryParams.map(
    p => ({
      name: p.name,
      in: "query",
      description: p.description,
      ...typeToQueryParameterSerializationStrategy(p.type, typeTable, config),
      required: !p.optional,
      schema: typeToSchemaOrReferenceObject(p.type, typeTable),
      examples: exampleToOpenApiExampleSet(p.examples)
    })
  );

  const headerParameters: HeaderParameterObject[] = request.headers.map(p => ({
    name: p.name,
    in: "header",
    description: p.description,
    required: !p.optional,
    schema: typeToSchemaOrReferenceObject(p.type, typeTable),
    examples: exampleToOpenApiExampleSet(p.examples)
  }));

  const parameters: ParameterObject[] = [];
  return parameters.concat(queryParameters, headerParameters);
}

function webhookRequestBodyToRequestBodyObject(
  requestBody: Body,
  typeTable: TypeTable
): RequestBodyObject {
  const contentType = requestBody.contentType ?? "application/json";
  const content = {
    [contentType]: {
      schema: typeToSchemaOrReferenceObject(requestBody.type, typeTable)
    }
  };
  return { content, required: true };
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
