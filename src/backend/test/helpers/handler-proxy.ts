/**
 * Helper cho unit test — proxy tới các method trên service gộp (Template Simple, ADR-0003).
 *
 * Mỗi key gọi `service.<method>(...)` — giữ logic test nguyên vẹn khi flatten.
 */
import type { TestingModule } from '@nestjs/testing';

/** Bất kỳ class service nào có method cùng tên key. */
export type HandlerClass = abstract new (...args: never[]) => unknown;

/** Suy luận type của proxy từ map `{ methodName: HandlerClass }`. */
export type ProxyOf<T extends Record<string, HandlerClass>> = {
  [K in keyof T]: T[K] extends abstract new (...args: never[]) => infer I
    ? K extends keyof I
      ? I[K] extends (...args: infer A) => infer R
        ? (...args: A) => Promise<Awaited<R>>
        : (...args: never[]) => Promise<unknown>
      : (...args: never[]) => Promise<unknown>
    : never;
};

/**
 * Tạo proxy: mỗi key là tên method; resolve lazily để chỉ instantiate
 * những class thực sự được dùng, rồi gọi `service[method](...)`.
 */
export function createHandlerProxy<T extends Record<string, HandlerClass>>(
  moduleRef: TestingModule,
  handlers: T,
): ProxyOf<T> {
  const proxy: Record<string, unknown> = {};
  for (const [method, cls] of Object.entries(handlers)) {
    proxy[method] = (...args: never[]) => {
      const instance = moduleRef.get(cls, { strict: false }) as Record<string, unknown>;
      const direct = instance[method];
      if (typeof direct === 'function') {
        return (direct as (...a: never[]) => unknown).apply(instance, args);
      }
      throw new Error(`Proxy: ${String((cls as { name?: string }).name ?? cls)} thieu method '${method}'`);
    };
  }
  return proxy as ProxyOf<T>;
}
