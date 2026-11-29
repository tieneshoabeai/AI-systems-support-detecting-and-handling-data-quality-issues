import { ArgumentsHost, HttpException } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { AllExceptionsFilter } from '../../../src/shared/interfaces/filters/all-exceptions.filter';

function run(exception: unknown): { status: number; error: { code: string; message: unknown } } {
  const out = { status: 0, body: {} as { error: { code: string; message: unknown } } };
  const res = {
    setHeader: jest.fn(),
    status(s: number) {
      out.status = s;
      return res;
    },
    json(b: typeof out.body) {
      out.body = b;
    },
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => res,
      getRequest: () => ({ method: 'POST', url: '/favicon.ico' }),
    }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return { status: out.status, error: out.body.error };
}

describe('AllExceptionsFilter — 429', () => {
  it('ThrottlerException (response dạng chuỗi) → LIMIT_EXCEEDED + thông báo tiếng Việt', () => {
    expect(run(new ThrottlerException())).toEqual({
      status: 429,
      error: expect.objectContaining({
        code: 'LIMIT_EXCEEDED',
        message: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau.',
      }),
    });
  });

  it('HttpException 429 dạng object, không có mã → LIMIT_EXCEEDED, giữ nguyên message', () => {
    const r = run(new HttpException({ message: 'Đợi 5 phút' }, 429));
    expect(r.error).toMatchObject({ code: 'LIMIT_EXCEEDED', message: 'Đợi 5 phút' });
  });

  it('429 đã có mã riêng thì không bị ghi đè', () => {
    const r = run(new HttpException({ message: 'x', error: 'CUSTOM' }, 429));
    expect(r.error.code).toBe('CUSTOM');
  });
});
