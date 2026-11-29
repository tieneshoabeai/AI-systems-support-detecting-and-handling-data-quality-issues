# ADR-0003: Modular Monolith, mỗi module là một khối phẳng

- **Trạng thái:** Đã chấp nhận
- **Ngày:** 2026-11-29
- **Thay thế:** [ADR-0002](./0002-hybrid-modular-monolith.md) (6 module Simple + 7 module Hexagonal)

## Bối cảnh

Theo ADR-0002, backend có vỏ Modular Monolith nhưng ruột gồm hai kiểu: 6 module phẳng và 7 module Hexagonal 4 tầng với 87 handler. Hai kiểu trong một repo buộc người đọc phải biết module nào theo kiểu nào.

## Quyết định

Cả 13 module theo **Template Simple**: mọi tệp nằm phẳng ở gốc module, gồm cả `analysis` và `datasets` (chỉ `analysis/assets` chứa font). Use case nằm trong method của service thay cho handler.

Giữ nguyên: API, cơ sở dữ liệu, transaction, outbox, Symbol port, policy loader, adapter, subscriber.

## Lý do

- Một cấu trúc thống nhất cho cả 13 module.
- Ít tệp hơn.
- Dễ lần theo luồng code: controller → service → repository.

## Các lựa chọn đã cân nhắc

| Lựa chọn | Vì sao không chọn |
|---|---|
| Giữ 6 Simple + 7 Hexagonal (ADR-0002) | Vẫn còn hai kiểu cấu trúc |
| 4 tầng + thư mục `public/` cho mọi module | Nhiều thư mục; module nhỏ gần như rỗng |
| Phẳng, riêng `analysis` và `datasets` chia thư mục con | Lại thành hai kiểu cấu trúc |
| Microservices | Phải làm lại triển khai, giao tiếp và tính nhất quán dữ liệu |

## Đánh đổi

- Service lớn: `analysis.service.ts` 1.183 dòng.
- `analysis` có 42 tệp `.ts` (không tính spec) chung một thư mục.
- Ranh giới tầng trong module dựa vào **hậu tố tên tệp** thay vì thư mục, nên đặt tên sai hậu tố là lọt kiểm tra.

## Kiểm tra tự động

- `layerOf()` (`src/backend/test/helpers/resolve-import.ts`) phân tầng theo hậu tố, nên CA1–CA11 và CA20 vẫn có hiệu lực.
- `modular-monolith.spec.ts` bắt buộc module phẳng.
- `mongo-session-arch.spec.ts` (OPEN-09) quét `*.repository|mapper|schema.ts` của mọi module, có chốt chống quét rỗng.
- ESLint: luật MM2 trước đây ghi đè làm CA1/CA2 mất tác dụng, nay đã gộp. MM2 chặn mọi import sâu vào module khác.

## Giới hạn còn lại

Một số module vẫn ghi qua repository port của module khác: `auth → users`, `feedback → analysis`, `issues → notifications`, `notifications → users`.

## Số liệu đo (2026-11-29)

| | Trước | Sau |
|---|---:|---:|
| Tệp `.ts` trong `src/modules` (không tính spec) | 309 | 175 |
| Dòng code trong `src/modules` (không tính spec) | 31.705 | 29.077 |
| Tệp của 7 module Hexagonal cũ | 262 | 128 |
| Use case của 7 module | 87 handler | 8 service |
| Route | 84/84 | 84/84 |
| Unit test | 1282 đạt, 1 bỏ qua | 1282 đạt |
| E2E | 103/103 | 103/103 |
| Integration | 193/196 | 193/196 |

Ba ca integration không đạt thuộc `cascade-delete.spec.ts` và đã fail từ trước thay đổi.
