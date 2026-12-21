export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
export const bad = (m: string, code = 'bad_request') => new ApiError(400, code, m);
export const forbidden = (m: string, code = 'forbidden') => new ApiError(403, code, m);
export const notFound = (m = 'Not found') => new ApiError(404, 'not_found', m);
export const conflict = (m: string, code = 'conflict') => new ApiError(409, code, m);
