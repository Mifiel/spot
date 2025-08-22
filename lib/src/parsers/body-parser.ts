import { ParameterDeclaration } from "ts-morph";
import { Body } from "../definitions";
import { OptionalNotAllowedError, ParserError } from "../errors";
import { LociTable } from "../locations";
import { TypeTable } from "../types";
import { err, ok, Result, isOk } from "../util";
import { parseType } from "./type-parser";
import { 
  getDecoratorConfigOrThrow,
  getObjLiteralProp,
  getPropValueAsStringOrThrow 
} from "./parser-helpers";

export function parseBody(
  parameter: ParameterDeclaration,
  typeTable: TypeTable,
  lociTable: LociTable
): Result<Body, ParserError> {
  // TODO: retrieve JsDoc as body description https://github.com/dsherret/ts-morph/issues/753
  const decorator = parameter.getDecoratorOrThrow("body");
  
  if (parameter.hasQuestionToken()) {
    return err(
      new OptionalNotAllowedError("@body parameter cannot be optional", {
        file: parameter.getSourceFile().getFilePath(),
        position: parameter.getQuestionTokenNodeOrThrow().getPos()
      })
    );
  }

  // Extract content type from decorator config if it's a decorator factory
  let contentType: string | undefined;
  if (decorator.isDecoratorFactory()) {
    try {
      const decoratorConfig = getDecoratorConfigOrThrow(decorator);
      const contentTypeProp = getObjLiteralProp(decoratorConfig, "contentType");
      if (contentTypeProp) {
        const contentTypeLiteral = getPropValueAsStringOrThrow(contentTypeProp);
        contentType = contentTypeLiteral.getLiteralText();
      }
    } catch (error) {
      // If we can't parse the decorator config, it might be an invalid format
      // Let the error propagate up as a ParserError
      return err(
        new ParserError(`Invalid @body decorator configuration: ${error}`, {
          file: parameter.getSourceFile().getFilePath(),
          position: decorator.getPos()
        })
      );
    }
  }

  const typeResult = parseType(
    parameter.getTypeNodeOrThrow(),
    typeTable,
    lociTable
  );
  if (typeResult.isErr()) return typeResult as Result<Body, ParserError>;
  
  // TODO: add loci information
  if (!isOk(typeResult)) {
    // This should never happen since we checked isErr() above, but TypeScript doesn't know that
    throw new Error("Unexpected error state");
  }
  const parsedType = typeResult.unwrap();
  const body: Body = { type: parsedType };
  if (contentType) {
    body.contentType = contentType;
  }
  
  return ok(body);
}
