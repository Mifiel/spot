import { ClassDeclaration, ObjectLiteralExpression, Node } from "ts-morph";
import { Webhook, Response } from "../definitions";
import { ParserError } from "../errors";
import { LociTable } from "../locations";
import { WebhookConfig } from "../syntax/webhook";
import { TypeTable } from "../types";
import { err, ok, Result } from "../util";
import { parseDefaultResponse } from "./default-response-parser";
import {
  getDecoratorConfigOrThrow,
  getJsDoc,
  getMethodWithDecorator,
  getObjLiteralProp,
  getObjLiteralPropOrThrow,
  getPropValueAsArrayOrThrow,
  getPropValueAsStringOrThrow,
  isHttpMethod
} from "./parser-helpers";
import { parseRequest } from "./request-parser";
import { parseResponse } from "./response-parser";

export function parseWebhook(
  klass: ClassDeclaration,
  typeTable: TypeTable,
  lociTable: LociTable
): Result<Webhook, ParserError> {
  const decorator = klass.getDecoratorOrThrow("webhook");
  const decoratorConfig = getDecoratorConfigOrThrow(decorator);

  // Handle name
  const nameProp = getObjLiteralPropOrThrow<WebhookConfig>(
    decoratorConfig,
    "name"
  );
  const nameLiteral = getPropValueAsStringOrThrow(nameProp);
  const name = nameLiteral.getLiteralText();

  // Handle method
  const methodProp = getObjLiteralPropOrThrow<WebhookConfig>(
    decoratorConfig,
    "method"
  );
  const methodLiteral = getPropValueAsStringOrThrow(methodProp);
  const method = methodLiteral.getLiteralText();
  if (!isHttpMethod(method)) {
    throw new Error(`expected a HttpMethod, got ${method}`);
  }

  // Handle tags
  const tagsResult = extractWebhookTags(decoratorConfig);
  if (tagsResult.isErr()) return tagsResult;
  const tags = tagsResult.unwrap();

  // Handle jsdoc
  const jsDocNode = getJsDoc(klass);
  const summary = jsDocNode?.getDescription().trim();

  // Handle description from decorator config
  const descriptionProp = getObjLiteralProp<WebhookConfig>(
    decoratorConfig,
    "description"
  );
  const description = descriptionProp
    ? getPropValueAsStringOrThrow(descriptionProp).getLiteralText().trim()
    : undefined;

  // Handle request
  let request;
  const requestMethod = getMethodWithDecorator(klass, "request");
  if (requestMethod) {
    const requestResult = parseRequest(requestMethod, typeTable, lociTable);
    if (requestResult.isErr()) return requestResult;
    request = requestResult.unwrap();
  }

  // Handle responses
  const responseMethods = klass
    .getMethods()
    .filter(m => m.getDecorator("response") !== undefined);
  const responses: Response[] = [];
  for (const responseMethod of responseMethods) {
    const responseResult = parseResponse(responseMethod, typeTable, lociTable);
    if (responseResult.isErr()) return responseResult;
    responses.push(responseResult.unwrap());
  }

  // Handle default response
  let defaultResponse;
  const defaultResponseMethod = getMethodWithDecorator(klass, "defaultResponse");
  if (defaultResponseMethod) {
    const defaultResponseResult = parseDefaultResponse(
      defaultResponseMethod,
      typeTable,
      lociTable
    );
    if (defaultResponseResult.isErr()) return defaultResponseResult;
    defaultResponse = defaultResponseResult.unwrap();
  }

  return ok({
    name,
    summary,
    description,
    tags,
    method,
    request,
    responses,
    defaultResponse
  });
}

function extractWebhookTags(
  decoratorConfig: ObjectLiteralExpression
): Result<string[], ParserError> {
  const tagsProp = getObjLiteralProp<WebhookConfig>(decoratorConfig, "tags");
  if (!tagsProp) {
    return ok([]);
  }

  const tagsArray = getPropValueAsArrayOrThrow(tagsProp);
  const tags = tagsArray.getElements().map(tagElement => {
    if (!Node.isStringLiteral(tagElement)) {
      throw new Error("expected tag to be a string literal");
    }
    return tagElement.getLiteralText();
  });

  return ok(tags);
}

