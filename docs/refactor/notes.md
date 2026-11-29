# Ghi chú quá trình refactor

## Baseline (2026-11-23)
- File .ts src/modules: 340 · LOC: 31 505 · thư mục con: ~60
- Handler: 107 (61 cmd + 46 query) + 3 subscriber · Route: 82 HTTP + 1 WS gateway (xem 12_business_invariants.md §12.1–12.2) · Test: 1 277 / 79 suite
- Coverage stmts: 71.03%

## Quyết định
| Phase | Quyết định | Lý do |
|---|---|---|
| P0 | Giữ nguyên `shared/` | rủi ro cao, không đóng góp M1–M4 |
| P0 | Giữ `index.ts` của mỗi module | đã enforce tốt (116 import qua index.ts) |

## Kết quả từng phase
| Phase | File | LOC | Ghi chú |
|---|---|---|---|
| P0.1 baseline | 340 | 31 505 | tag v1.1.0-baseline |
| P0 full (ADR+diagram+notes) | 340 | 31 505 | ADR-0001, architecture-diagram.md |
| 2026-11-24 | Hybrid 6+7 (ADR-0002), revert về P1 `31cd2f3` | ép 1 template cho 13 module là sai |
| P1 enforce (MM2+MM5/MM6+measure) | 340 | 31 505 | ESLint MM2 (chỉ chặn deep import tầng khác module), test/modular-monolith.spec.ts (MM5 chuyển tiếp + FINAL skip, MM6), scripts/measure-refactor.sh |
| 2026-11-24 hybrid (viết lại kịch bản) | ~305 (mục tiêu) | ~28 500 (mục tiêu) | ADR-0002 + 00–11 viết lại, 12/13 cập nhật, chỉ flatten 6 Simple |
| P2 audit (Simple) | 338 | 31 439 | file handler 107->106 (LogHandler gop thanh AuditService.log) | type-check 0, lint 0, arch+guard+contract xanh, api 84/84 |
| P3.1 overview (Simple) | 338 | 31 416 | handler 106->104, subdirs 150->146 | type-check 0, lint 0, step3 34/34, arch+guard+contract xanh, api 84/84 (tooling ho tro *.controller.ts) |
| P3.2 realtime (Simple) | 338 | 31 416 | subdirs 146->139 | type-check 0, lint 0, realtime 47/47, arch+guard+contract xanh, api 84/84 |
| P3.3 data-view (Simple) | 329 | 31 306 | handler 104->100, subdirs 139->131 | type-check 0, lint 0, data-view/chart/datasets 52+42 xanh, arch+guard+contract xanh, api 84/84 |
| P3.4 notifications (Simple) | 320 | 31 200 | handler 100->94 (6 handler gop thanh NotificationsService), subdirs 131->127 | type-check 0, lint 0, notifications 48/48 + guard/step1 xanh, api 84/84 |
| P3.5 feedback (Simple) | 311 | ~31 000 | handler 94->87 (7 handler gop thanh FeedbackService), subdirs 127->123 | type-check 0, lint 0, feedback 33/33 + guard/contract xanh, api 84/84 |
| P4 Hexagonal (datasets/projects/workspaces/users) | 311 | ~31 000 | file khong doi, chi them 4 dong Template Hexagonal vao README | type-check 0, api 84/84 | tag v1.2.0-p4 |
| P5 Hexagonal (issues/analysis/auth) | 311 | ~31 000 | file khong doi, chi them 3 dong Template Hexagonal vao README | type-check 0, api 84/84 | tag v1.2.0-p5 |
| P6/P7 thuc te (2026-11-24) | 306 | 30 567 | subdirs modules 105 (tong), 13 README du Template S/H, diagram vo/ruot co san | type-check 0, lint 0, api 84/84 | chuan bi tag v1.2.0-final |

## 2026-11-29 — 13 module phẳng (ADR-0003)

- `src/modules` (không tính spec): 309 -> 175 tệp `.ts`, 31.705 -> 29.077 dòng.
- 7 module Hexagonal cũ: 262 -> 128 tệp, 87 handler -> 8 service.
- Route 84/84; unit 1282/1282; E2E 103/103; integration 193/196 (3 ca `cascade-delete` fail từ trước).
- Sửa kèm: ESLint MM2 không còn ghi đè CA1/CA2; OPEN-09 quét cả repository của module phẳng.
