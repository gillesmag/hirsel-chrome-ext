// Tree-sitter capture name -> token class. Each class is painted through the
// `hirsel-<class>` CSS highlight styled in content/styles.css; captures mapped
// to null keep the default text color.
export const captures = {
  keyword: "keyword",
  "keyword.conditional": "keyword",
  "keyword.repeat": "keyword",
  "keyword.return": "keyword",
  attribute: "attribute",
  "type.builtin": "type",
  type: "type",
  "type.definition": "type",
  constructor: "constructor",
  function: "function",
  "function.call": "function",
  "variable.parameter": null,
  property: null,
  comment: "comment",
  string: "string",
  character: "string",
  number: "constant",
  "number.float": "constant",
  boolean: "constant",
  label: "label",
  operator: "operator",
  "punctuation.bracket": null,
  "punctuation.delimiter": null,
};

export const tokenClasses = [...new Set(Object.values(captures).filter(Boolean))];
