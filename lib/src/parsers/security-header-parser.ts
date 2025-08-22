import { PropertyDeclaration } from "ts-morph";
import { SecurityHeader } from "../definitions";
import { OptionalNotAllowedError, ParserError } from "../errors";
import { LociTable } from "../locations";
import { isNotStringType, possibleRootTypes, Type, TypeTable } from "../types";
import { err, ok, Result } from "../util";
import {
  getJsDoc,
  getPropertyName,
  getDecoratorConfigOrThrow,
  getObjLiteralProp,
  getPropValueAsStringOrThrow
} from "./parser-helpers";
import { parseType } from "./type-parser";

export function parseSecurityHeader(
  property: PropertyDeclaration,
  typeTable: TypeTable,
  lociTable: LociTable
): Result<SecurityHeader, ParserError> {
  const decorator = property.getDecoratorOrThrow("securityHeader");

  if (property.hasQuestionToken()) {
    return err(
      new OptionalNotAllowedError(
        "@securityHeader property cannot be optional",
        {
          file: property.getSourceFile().getFilePath(),
          position: property.getQuestionTokenNodeOrThrow().getPos()
        }
      )
    );
  }

  // Handle name - always use property key first, then check for override in config
  const nameResult = extractName(property);
  if (nameResult.isErr()) return nameResult;
  let name = nameResult.unwrap();

  // Parse config once if it's a decorator factory
  let config;
  if (decorator.isDecoratorFactory()) {
    config = getDecoratorConfigOrThrow(decorator);

    // Check if name is overridden in config
    const nameProp = getObjLiteralProp(config, "name");
    if (nameProp) {
      const configName = getPropValueAsStringOrThrow(nameProp).getLiteralText();
      // Validate the configured name
      if (!/^[\w-]*$/.test(configName)) {
        return err(
          new ParserError(
            "@securityHeader name may only contain alphanumeric, underscore and hyphen characters",
            {
              file: property.getSourceFile().getFilePath(),
              position: nameProp.getPos()
            }
          )
        );
      }
      if (configName.length === 0) {
        return err(
          new ParserError("@securityHeader name must not be empty", {
            file: property.getSourceFile().getFilePath(),
            position: nameProp.getPos()
          })
        );
      }
      name = configName; // Override with config name
    }
  }

  // Handle description
  const description = getJsDoc(property)?.getDescription().trim();

  // Handle type
  const typeResult = extractType(property, typeTable, lociTable);
  if (typeResult.isErr()) return typeResult;
  const type = typeResult.unwrap();

  // Handle optional config parameters
  let authType: SecurityHeader["authType"];
  let scheme: SecurityHeader["scheme"];
  let inLocation: SecurityHeader["in"];
  let authName: SecurityHeader["authName"];

  if (config) {
    // Extract authType
    const authTypeProp = getObjLiteralProp(config, "authType");
    if (authTypeProp) {
      const authTypeValue =
        getPropValueAsStringOrThrow(authTypeProp).getLiteralText();
      if (
        !["apiKey", "http", "oauth2", "openIdConnect"].includes(authTypeValue)
      ) {
        return err(
          new ParserError(
            `authType must be one of: "apiKey", "http", "oauth2", "openIdConnect"`,
            {
              file: property.getSourceFile().getFilePath(),
              position: authTypeProp.getPos()
            }
          )
        );
      }
      authType = authTypeValue as SecurityHeader["authType"];
    }

    // Extract scheme
    const schemeProp = getObjLiteralProp(config, "scheme");
    if (schemeProp) {
      scheme = getPropValueAsStringOrThrow(schemeProp).getLiteralText();
    }

    // Extract in
    const inProp = getObjLiteralProp(config, "in");
    if (inProp) {
      const inValue = getPropValueAsStringOrThrow(inProp).getLiteralText();
      if (!["query", "header", "cookie"].includes(inValue)) {
        return err(
          new ParserError(`in must be one of: "query", "header", "cookie"`, {
            file: property.getSourceFile().getFilePath(),
            position: inProp.getPos()
          })
        );
      }
      inLocation = inValue as SecurityHeader["in"];
    }

    // Extract authName
    const authNameProp = getObjLiteralProp(config, "authName");
    if (authNameProp) {
      authName = getPropValueAsStringOrThrow(authNameProp).getLiteralText();
    }
  }

  return ok({
    name,
    description,
    type,
    authType,
    scheme,
    in: inLocation,
    authName
  });
}

function extractName(
  property: PropertyDeclaration
): Result<string, ParserError> {
  const name = getPropertyName(property);
  if (!/^[\w-]*$/.test(name)) {
    return err(
      new ParserError(
        "@securityHeader field name may only contain alphanumeric, underscore and hyphen characters",
        {
          file: property.getSourceFile().getFilePath(),
          position: property.getPos()
        }
      )
    );
  }
  if (name.length === 0) {
    return err(
      new ParserError("@securityHeader field name must not be empty", {
        file: property.getSourceFile().getFilePath(),
        position: property.getPos()
      })
    );
  }
  return ok(name);
}

function extractType(
  property: PropertyDeclaration,
  typeTable: TypeTable,
  lociTable: LociTable
): Result<Type, ParserError> {
  const typeResult = parseType(
    property.getTypeNodeOrThrow(),
    typeTable,
    lociTable
  );
  if (typeResult.isErr()) return typeResult;
  const rootTypes = possibleRootTypes(typeResult.unwrap(), typeTable);
  if (rootTypes.some(isNotStringType)) {
    return err(
      new ParserError("@securityHeader type may only be a string type", {
        file: property.getSourceFile().getFilePath(),
        position: property.getPos()
      })
    );
  }
  return typeResult;
}
