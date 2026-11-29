/**
 * PROJECTS — Adapter cho facade port `PROJECT_ACCESS_PORT`.
 *
 * `ProjectAccessPort` là hợp đồng công khai để module khác thao tác với
 * `projects` mà không phụ thuộc trực tiếp `ProjectsService`; adapter này
 * uỷ quyền các lời gọi từ port sang `ProjectsService`.
 */
import { Injectable } from '@nestjs/common';
import {
  PROJECT_ACCESS_PORT,
  type ProjectAccessPort,
  type ProjectAccessRole,
  type Project,
} from './projects.types';
import { ProjectsService } from './projects.service';

@Injectable()
export class ProjectAccessAdapter implements ProjectAccessPort {
  constructor(private readonly projectsService: ProjectsService) {}

  getProjectById(id: string): Promise<Project> {
    return this.projectsService.getProjectById(id);
  }

  resolveUserProjectRole(
    projectId: string,
    userId: string,
    workspaceRole?: 'owner' | 'member' | null,
  ): Promise<ProjectAccessRole | null> {
    return this.projectsService.resolveUserProjectRole(projectId, userId, workspaceRole);
  }

  setHasDataset(projectId: string, hasDataset: boolean): Promise<boolean> {
    return this.projectsService.setHasDataset(projectId, hasDataset);
  }
}

export { PROJECT_ACCESS_PORT };
