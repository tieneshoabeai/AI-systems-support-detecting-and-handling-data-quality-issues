# Sơ đồ kiến trúc (13 module phẳng)

Theo [ADR-0003](../adr/0003-all-simple-modular-monolith.md).

## Vỏ Modular Monolith (cả 13 module)

```mermaid
graph LR
    APP["AppModule<br/>(1 process/deploy)"] --> M13["13 modules<br/>(mỗi module + index.ts)"]
    M13 --> SHARED["shared/<br/>(kernel: guard/filter/pipe/outbox/tx)"]
    M13 --> DB[("MongoDB / Redis / S3")]
```

## Ruột một module (cả 13 module)

```mermaid
graph LR
    OTHER["module khác"] -->|"chỉ qua index.ts (MM2)"| IDX["index.ts"]
    subgraph M["Một module phẳng"]
        IDX --> TYP["*.types.ts<br/>(entity, port)"]
        IDX --> SVC
        CTL["*.controller.ts"] --> SVC["*.service.ts"]
        SVC -->|"qua port"| REPO["*.repository.ts"]
        SVC --> TYP
        REPO --> SCH["*.schema / *.mapper"]
    end
    SCH --> DB[("MongoDB")]
```

## Phụ thuộc giữa các module (theo import thật)

```mermaid
graph LR
    auth --> users
    workspaces --> users
    projects --> users
    projects --> workspaces
    realtime --> users
    realtime --> workspaces
    realtime --> projects
    notifications --> users
    notifications --> realtime
    issues --> users
    issues --> notifications
    issues --> realtime
    issues --> audit
    datasets --> projects
    datasets --> workspaces
    datasets --> audit
    dataview["data-view"] --> datasets
    overview --> projects
    overview --> workspaces
    analysis --> datasets
    analysis --> projects
    analysis --> users
    analysis --> notifications
    analysis --> realtime
    analysis --> audit
    feedback --> analysis
    feedback --> projects
    feedback --> workspaces
    feedback --> users
    feedback --> realtime
    feedback --> audit
```

## Lịch sử: ruột hybrid 6+7 (ADR-0002, đã bị thay thế)

```mermaid
graph LR
    subgraph S["Simple × 6 (audit/overview/data-view/realtime/notifications/feedback)"]
        R["*.controller.ts (Simple)"] --> SVC["*.service.ts"]
        SVC --> SCH["*.schema/repository (nếu có)"]
    end
    subgraph H["Hexagonal × 7 (analysis/auth/datasets/projects/workspaces/users/issues)"]
        P["presentation"] --> A["application"]
        A --> D["domain"]
        D --> I["infrastructure"]
    end
    S -.->|"qua index.ts (MM2)"| H
```
