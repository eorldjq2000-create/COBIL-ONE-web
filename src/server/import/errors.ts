export class ParseError extends Error {
  public readonly code: string;

  constructor(code: string, message?: string) {
    super(message || code);
    this.name = 'ParseError';
    this.code = code;
  }
}
