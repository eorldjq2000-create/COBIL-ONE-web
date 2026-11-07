export class V2Error extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message?: string);
  constructor(code: 'UNAUTHENTICATED');
  constructor(statusOrCode: number | string, code?: string, message?: string) {
    const status = typeof statusOrCode === 'number' ? statusOrCode : 401;
    const errorCode = typeof statusOrCode === 'string' ? statusOrCode : code ?? `HTTP_${status}`;
    super(message || errorCode);
    this.name = 'V2Error';
    this.status = status;
    this.code = errorCode;
  }
}

export async function responseError(response: Response): Promise<V2Error> {
  const body: unknown = await response.json().catch(() => null);
  const error = body && typeof body === 'object' && 'error' in body ? body.error : null;
  let code = `HTTP_${response.status}`;
  let message = `Request failed (${response.status})`;
  if (error && typeof error === 'object') {
    if ('code' in error && typeof error.code === 'string' && error.code.trim()) code = error.code;
    if ('message' in error && typeof error.message === 'string' && error.message.trim()) message = error.message;
  }
  return new V2Error(response.status, code, message);
}
