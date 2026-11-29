import type { Request } from 'express';
import busboy from 'busboy';
import { ValidationError } from '../domain/errors';

/** Lỗi phân tích multipart luôn do body phía client sai, nên trả 400 thay vì 500. */
export function multipartError(): ValidationError {
  return new ValidationError('Yêu cầu tải tệp phải là multipart/form-data hợp lệ');
}

/** `busboy()` ném lỗi đồng bộ khi Content-Type thiếu hoặc sai. */
export function createMultipartParser(req: Request, maxFileBytes: number): busboy.Busboy {
  try {
    return busboy({ headers: req.headers, limits: { fileSize: maxFileBytes } });
  } catch {
    throw multipartError();
  }
}
