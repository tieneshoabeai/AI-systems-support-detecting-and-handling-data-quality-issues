import { Logger } from '@nestjs/common';

/**
 * Dựng service chỉ với những phụ thuộc test cần, gán theo **tên** thuộc tính
 * (không qua constructor — service Simple gộp nhiều phụ thuộc, truyền theo vị trí dễ lệch).
 */
export function makeService<T extends object>(
  cls: abstract new (...args: never[]) => T,
  deps: Record<string, unknown>,
): T {
  return Object.assign(Object.create(cls.prototype as object) as T, {
    logger: new Logger(cls.name),
    ...deps,
  });
}

/**
 * Provider rỗng cho các port mà service gộp yêu cầu nhưng test không chạm tới.
 * Đặt **đầu** mảng `providers` — provider thật khai báo sau sẽ ghi đè.
 */
export function stubProviders(...tokens: symbol[]): { provide: symbol; useValue: object }[] {
  return tokens.map((provide) => ({ provide, useValue: {} }));
}
