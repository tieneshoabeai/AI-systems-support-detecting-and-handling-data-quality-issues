> Đường dẫn cập nhật 29/11 theo cấu trúc phẳng. Vài điểm **logic và thời gian** dưới đây vẫn khác code thật, xem nút "flow.md khác với code thật" trong `luong-xoa-workspace.html`.

① Poll outbox_events collection
       ② Thấy event `WORKSPACE_DELETED` (không được processed)
       ③ Phát event tới event bus
          → src/shared/infrastructure/events/hybrid-event.publisher.ts
             → Kafka (nếu `KAFKA_BROKERS` config)
             → Hoặc In-process event handler (nếu không có Kafka)

 → Domain event handler registry nhận event
    → src/shared/infrastructure/events/domain-event-handler.registry.ts: handlersFor()
    
 → Cascade subscriber #1: Projects
    → src/modules/projects/cascade-project-event.subscriber.ts: onModuleInit()
       (Đã register handler khi module khởi động)
    
    → Handler invoke
       → src/modules/projects/cascade-project-event.subscriber.ts: handle()
          → Gọi ProjectsService.handleEvent()
             → src/modules/projects/projects.service.ts: handleEvent()
                → Validate workspaceId từ payload
                → Gọi cascadeWorkspaceProjects()
    
    → src/modules/projects/projects.service.ts: cascadeWorkspaceProjects()
       ① Soft delete toàn bộ project thuộc workspace
          → src/modules/projects/projects.types.ts: softDeleteByWorkspace()
             → src/modules/projects/projects.repository.ts: softDeleteByWorkspace()
                → MongoDB: updateMany({ workspace_id, deleted_at: null }, { $set: { deleted_at: new Date() } })
                → Trả số project đã xóa
       
       ② Record event `PROJECT_DELETED` vào outbox (cascade thêm level)
          → src/shared/application/ports/outbox.port.ts: recordEvent()
             → src/shared/infrastructure/outbox/outbox.service.ts: recordEvent()
                → MongoDB: insert { aggregate_type: 'PROJECT', event_type: 'PROJECT_DELETED', payload: { project_id, workspace_id } }
       
       ③ Log số lượng project xóa
          → "Cascade xoa N project thuoc workspace X"

t=70ms
 → Outbox event publisher scan lại
    → Thấy event `PROJECT_DELETED` mới
    → Phát event tới event bus
 
 → Cascade subscriber #2: Datasets
    → src/modules/datasets/cascade-dataset-event.subscriber.ts: onModuleInit()
       (Đã register handler khi module khởi động)
    
    → Handler invoke
       → src/modules/datasets/cascade-dataset-event.subscriber.ts: handle()
          → Gọi DatasetsService.handleEvent()
             → src/modules/datasets/datasets.service.ts: handleEvent()
                → Validate projectId từ payload
                → Gọi cascadeProjectDatasets()
    
    → src/modules/datasets/datasets.service.ts: cascadeProjectDatasets()
       ① Soft delete toàn bộ dataset thuộc project
→ src/modules/datasets/datasets.types.ts: softDeleteByProject()
             → src/modules/datasets/datasets.repository.ts: softDeleteByProject()
                → MongoDB: updateMany({ project_id, deleted_at: null }, { $set: { deleted_at: new Date() } })
       
       ② Record event `DATASET_DELETED` vào outbox (nếu có downstream khác)
          → src/shared/infrastructure/outbox/outbox.service.ts: recordEvent()
             → MongoDB: insert { aggregate_type: 'DATASET', event_type: 'DATASET_DELETED', payload: { dataset_id, project_id } }
       
       ③ Xóa các tài liệu liên quan (storage, indices,...)
          (Nếu dataset có file lưu ở S3/local → trigger xóa)

t=100ms
 → Các defense layer (query trong service, policy loader) tự động loại:
    → src/modules/projects/projects.service.ts: listAllProjects()
       ← Loại project có workspace_id nằm trong danh sách deleted workspaces
    
    → src/modules/projects/project-scope-policy.loader.ts
       ← Project đã xoá mềm thì nạp không ra → 404, nên không đọc được dataset của nó
    
    ← Người dùng không thấy project/dataset mồ côi dù cascade chưa chạy xong


========== TÓMT TẮT TIMELINE ==========

t=0ms:    DELETE /api/v1/workspaces/:id request
t=5ms:    Event WORKSPACE_DELETED ghi vào outbox
t=10ms:   HTTP 204 NO_CONTENT return
           ↑ **Request xong, không chờ cascade**
           
t=50ms:   Worker scan outbox, phát WORKSPACE_DELETED
t=55ms:   Projects cascade subscriber xử lý, xóa N project
t=60ms:   Event PROJECT_DELETED ghi vào outbox
           
t=70ms:   Worker scan outbox, phát PROJECT_DELETED
t=75ms:   Datasets cascade subscriber xử lý, xóa M dataset
t=80ms:   Event DATASET_DELETED ghi vào outbox
           
t=100ms:  Tất cả xong, database clean