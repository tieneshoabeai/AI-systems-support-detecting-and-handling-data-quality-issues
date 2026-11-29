/**
 * WORKSPACES — Adapter cho facade port `WORKSPACE_ACCESS_PORT`.
 *
 * `WorkspaceAccessPort` là hợp đồng công khai để module khác thao tác với
 * `workspaces` mà không phụ thuộc trực tiếp `WorkspacesService`; adapter này
 * uỷ quyền các lời gọi từ port sang `WorkspacesService`.
 */
import { Injectable } from '@nestjs/common';
import {
  WORKSPACE_ACCESS_PORT,
  type WorkspaceAccessPort,
  type WorkspaceAccessRole,
} from './workspaces.types';
import { WorkspacesService } from './workspaces.service';

@Injectable()
export class WorkspaceAccessAdapter implements WorkspaceAccessPort {
  constructor(private readonly workspacesService: WorkspacesService) {}

  resolveUserWorkspaceRole(workspaceId: string, userId: string): Promise<WorkspaceAccessRole | null> {
    return this.workspacesService.resolveUserWorkspaceRole(workspaceId, userId);
  }

  incrementStorageUsed(workspaceId: string, deltaBytes: number): Promise<void> {
    return this.workspacesService.incrementStorageUsed(workspaceId, deltaBytes);
  }

  checkWorkspaceUploadQuota(
    workspaceId: string,
    incomingBytes: number,
    quotaBytes: number,
  ): Promise<void> {
    return this.workspacesService.checkWorkspaceUploadQuota(workspaceId, incomingBytes, quotaBytes);
  }
}

export { WORKSPACE_ACCESS_PORT };
