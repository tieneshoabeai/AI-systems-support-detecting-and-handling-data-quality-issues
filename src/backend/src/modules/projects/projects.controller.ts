/** PROJECTS — Controller + DTO (Template Simple). */
import { z } from 'zod';
import { PROJECT_MEMBER_SORT_OPTIONS, PROJECT_SORT_OPTIONS } from './projects.types';
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../shared/interfaces/guards/jwt-auth.guard';
import { PoliciesGuard } from '../../shared/interfaces/casl/policies.guard';
import { CheckPolicies } from '../../shared/interfaces/casl/check-policies.decorator';
import { PolicyResource } from '../../shared/interfaces/casl/policy-resource.decorator';
import { Action } from '../../shared/domain/security/action';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../shared/interfaces/decorators/current-user.decorator';
import type {
  CurrentUser as CurrentUserWithScope,
} from '../../shared/domain/security/current-user';
import { ZodValidationPipe } from '../../shared/interfaces/pipes/zod-validation.pipe';
import { ApiZodBody, ApiZodQuery } from '../../shared/interfaces/swagger/api-zod.decorator';
import { ProjectsService } from './projects.service';
import { ProjectPolicyLoader } from './project-policy.loader';
import { WorkspaceScopePolicyLoader } from './workspace-scope-policy.loader';
import type { ProjectMemberView } from '.';
import type { CursorMeta } from '../../shared/domain/pagination/cursor-paginated.response';
import { toProjectResponse, toProjectResponses, type ProjectResponse } from './project.response';

/**
 * PROJ-01 — Tạo dự án trong không gian làm việc.
 *
 * `owner_id` (F1): chỉ định Project Owner. Nếu bỏ trống → người tạo
 * (Workspace Owner) làm Project Owner. Người được chỉ định phải là
 * **thành viên của workspace** (F2), nếu không sẽ trả 400.
 */
export const CreateProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Tên dự án không được để trống')
    .max(100, 'Tên dự án tối đa 100 ký tự'),
  description: z
    .string()
    .trim()
    .max(500, 'Mô tả tối đa 500 ký tự')
    .optional(),
  owner_id: z
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{24}$/, 'owner_id không hợp lệ (phải là ObjectId hex 24 ký tự)')
    .optional(),
});

export type CreateProjectDto = z.infer<typeof CreateProjectSchema>;

/**
 * PROJ-09 — Query danh sách thành viên project.
 *
 * - `search`: tìm theo tên hoặc email (partial, không phân biệt hoa/thường).
 * - `role`: lọc theo vai trò (`owner` | `member` | `viewer`).
 * - `cursor` / `limit`: phân trang keyset (con trỏ opaque lấy từ `meta.nextCursor`).
 */
export const ListProjectMembersQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  role: z.enum(['owner', 'member', 'viewer']).optional(),
  sort: z.enum(PROJECT_MEMBER_SORT_OPTIONS).default('name_asc'),
  cursor: z.string().trim().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(15),
});

export type ListProjectMembersQueryDto = z.infer<typeof ListProjectMembersQuerySchema>;

/**
 * PROJ-02 — Query danh sách project theo workspace.
 *
 * Phân trang dùng **keyset cursor** (không dùng `page`/`offset`):
 *   - `cursor`: con trỏ opaque (Base64) lấy từ `meta.nextCursor` của trang trước.
 *   - `limit`: số bản ghi tối đa mỗi trang (1..100).
 *
 * Lưu ý: con trỏ gắn với tham số `sort` của trang đó. Nếu đổi `sort` giữa các
 * lần gọi thì phải bắt đầu lại từ trang đầu (không truyền `cursor`).
 */
export const ListProjectsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(['not_started', 'in_progress', 'completed']).optional(),
  sort: z.enum(PROJECT_SORT_OPTIONS).default('last_accessed'),
  cursor: z.string().trim().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(15),
});

export type ListProjectsQueryDto = z.infer<typeof ListProjectsQuerySchema>;

export const AddProjectMemberSchema = z.object({
  email: z.string().trim().email('Định dạng email không hợp lệ'),
  role: z.enum(['member', 'viewer'], {
    errorMap: () : { message: string; } => ({ message: 'Vai trò project phải là member hoặc viewer' }),
  }).default('viewer'),
});

export type AddProjectMemberDto = z.infer<typeof AddProjectMemberSchema>;

export const UpdateProjectMemberSchema = z.object({
  role: z.enum(['member', 'viewer'], {
    errorMap: () : { message: string; } => ({ message: 'Vai trò project phải là member hoặc viewer' }),
  }),
  expectedVersion: z.number().int().min(1, 'expectedVersion là bắt buộc'),
});

export type UpdateProjectMemberDto = z.infer<typeof UpdateProjectMemberSchema>;

export const TransferProjectOwnerSchema = z.object({
  email: z.string().trim().email('Định dạng email không hợp lệ'),
  expectedVersion: z.number().int().min(1, 'expectedVersion là bắt buộc'),
});

export type TransferProjectOwnerDto = z.infer<typeof TransferProjectOwnerSchema>;

export const MarkCompletedSchema = z.object({
  expectedVersion: z.number().int().min(1, 'expectedVersion là bắt buộc'),
});

export type MarkCompletedDto = z.infer<typeof MarkCompletedSchema>;

export const UpdateProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Tên dự án không được để trống')
    .max(100, 'Tên dự án tối đa 100 ký tự')
    .optional(),
  description: z
    .string()
    .trim()
    .max(500, 'Mô tả tối đa 500 ký tự')
    .optional(),
  expectedVersion: z.number().int().min(1).optional(),
});

export type UpdateProjectDto = z.infer<typeof UpdateProjectSchema>;

@ApiTags('Projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller()
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post('workspaces/:workspaceId/projects')
  @ApiOperation({ summary: 'PROJ-01: Tạo dự án mới trong không gian làm việc' })
  @ApiZodBody(CreateProjectSchema)
  // UC-05: chỉ WS-OWNER tạo project → instance check theo `workspace_id`.
  @PolicyResource('Project', WorkspaceScopePolicyLoader, 'workspaceId')
  @CheckPolicies((ability) => ability.can(Action.Create, 'Project'))
  @ApiResponse({ status: 201, description: 'Tạo mới thành công' })
  async createProject(
    @Param('workspaceId') workspaceId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body(new ZodValidationPipe(CreateProjectSchema)) dto: CreateProjectDto,
  ): Promise<{ message: string; project: ProjectResponse; }> {
    const project = await this.projectsService.createProject(workspaceId, user.userId, dto);
    return {
      message: 'Tạo dự án thành công',
      project: toProjectResponse(project),
    };
  }

  @Get('workspaces/:workspaceId/projects')
  @ApiOperation({
    summary: 'PROJ-02: Danh sách project (phân trang cursor/tìm kiếm/lọc status/sắp xếp)',
    description:
      'Phân trang keyset: dùng `meta.nextCursor` làm tham số `cursor` của request kế tiếp. ' +
      'Response: `{ items, meta: { nextCursor, hasMore, limit } }` — không có `total`/`page`.',
  })
  @ApiZodQuery(ListProjectsQuerySchema)
  // PROJ-02: WS-OWNER và WS-MEMBER đều xem được danh sách project.
  @PolicyResource('Project', WorkspaceScopePolicyLoader, 'workspaceId')
  @CheckPolicies((ability) => ability.can(Action.Read, 'Project'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async listByWorkspace(
    @Param('workspaceId') workspaceId: string,
    @Query(new ZodValidationPipe(ListProjectsQuerySchema)) query: Record<string, unknown>,
  ): Promise<{ items: ProjectResponse[]; meta: CursorMeta; }> {
    const result = await this.projectsService.listProjectsByWorkspace(workspaceId, query as never);
    return { items: toProjectResponses(result.items), meta: result.meta };
  }

  /**
   * PROJ-02b — Danh sách project **toàn hệ thống** (không giới hạn theo workspace).
   *
   * Khác `GET /workspaces/:workspaceId/projects` (PROJ-02) ở chỗ endpoint này
   * **không** gắn với một workspace cụ thể: trả về mọi project mà người dùng
   * có quyền đọc, gom từ mọi workspace (project thuộc workspace user làm chủ /
   * thành viên, hoặc project user trực tiếp là thành viên / người tạo).
   *
   * Dùng cho màn hình "Danh sách dự án" — người dùng chọn project mà không cần
   * biết nó nằm ở workspace nào.
   *
   * Phân trang keyset giống PROJ-02: `{ items, meta: { nextCursor, hasMore, limit } }`.
   */
  @Get('projects')
  @ApiOperation({
    summary: 'PROJ-02b: Danh sách project toàn hệ thống (không theo workspace)',
    description:
      'Trả về mọi project người dùng có quyền đọc, gom từ tất cả workspace. ' +
      'Phân trang keyset: dùng `meta.nextCursor` làm tham số `cursor` của request kế tiếp. ' +
      'Response: `{ items, meta: { nextCursor, hasMore, limit } }`.',
  })
  @ApiResponse({ status: 200, description: 'Danh sách project + cursor phân trang' })
  @ApiZodQuery(ListProjectsQuerySchema)
  // PROJ-02b: đọc project — không cần instance check (đã lọc theo quyền ở query).
  @CheckPolicies((ability) => ability.can(Action.Read, 'Project'))
  async listAllProjects(
    @CurrentUser() user: CurrentUserWithScope,
    @Query(new ZodValidationPipe(ListProjectsQuerySchema)) query: Record<string, unknown>,
  ): Promise<{ items: ProjectResponse[]; meta: CursorMeta; }> {
    // Admin (`can(Action.Manage, 'all')`) xem được toàn bộ project → không lọc.
    const isAdmin = user.role === 'admin';
    const workspaceIds = isAdmin
      ? []
      : [...(user.ownedWorkspaceIds ?? []), ...(user.workspaceIds ?? [])];
    const result = await this.projectsService.listAllProjects(
      user.userId,
      workspaceIds,
      query as never,
      isAdmin,
    );
    return { items: toProjectResponses(result.items), meta: result.meta };
  }

  @Get('projects/:id')
  @ApiOperation({ summary: 'PROJ-03: Xem chi tiết dự án' })
  @PolicyResource('Project', ProjectPolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Read, 'Project'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async getProjectById(@Param('id') id: string): Promise<{ project: ProjectResponse & { workspaceName: string | null; }; }> {
    const project = await this.projectsService.getProjectById(id, true);
    // H3 — kèm tên workspace để frontend không cần gọi thêm 1 request.
    const workspaceName = await this.projectsService.getWorkspaceName(project.workspaceId);
    return {
      project: { ...toProjectResponse(project), workspaceName },
    };
  }

  @Patch('projects/:id')
  @ApiOperation({ summary: 'PROJ-04: Cập nhật thông tin dự án' })
  @ApiZodBody(UpdateProjectSchema)
  // PROJ-04: chỉ PROJ-OWNER hoặc WS-OWNER được sửa thông tin project.
  @PolicyResource('Project', ProjectPolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Update, 'Project'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async updateProject(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateProjectSchema)) dto: UpdateProjectDto,
  ): Promise<{ message: string; project: ProjectResponse; }> {
    const project = await this.projectsService.updateProject(id, dto);
    return {
      message: 'Cập nhật dự án thành công',
      project: toProjectResponse(project),
    };
  }

  @Delete('projects/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'PROJ-05: Xóa mềm dự án' })
  // PROJ-05: chỉ WS-OWNER được xoá project.
  @PolicyResource('Project', ProjectPolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Delete, 'Project'))
  @ApiResponse({ status: 204, description: 'Thành công, không có nội dung phản hồi' })
  async deleteProject(@Param('id') id: string): Promise<void> {
    await this.projectsService.deleteProject(id);
  }

  @Put('projects/:id/snapshot')
  @ApiOperation({ summary: 'PROJ-12: Lưu trạng thái project (optimistic locking)' })
  @ApiZodBody(MarkCompletedSchema)
  // PROJ-12 / UC-25: PROJ-MEMBER trở lên đều được lưu trạng thái project.
  @PolicyResource('Project', ProjectPolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Execute, 'Project'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async markCompleted(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(MarkCompletedSchema)) dto: MarkCompletedDto,
  ): Promise<{ project: ProjectResponse; }> {
    await this.projectsService.markCompleted(id, dto.expectedVersion);
    const project = await this.projectsService.getProjectById(id);
    return { project: toProjectResponse(project) };
  }

  @Get('projects/:id/members')
  @ApiOperation({
    summary: 'PROJ-09: Danh sách thành viên project (tìm kiếm/lọc/phân trang cursor)',
    description:
      'Phân trang keyset: dùng `meta.nextCursor` làm tham số `cursor` của request kế tiếp. ' +
      'Response: `{ items, meta: { nextCursor, hasMore, limit } }` — không có `total`/`page`.',
  })
  @ApiZodQuery(ListProjectMembersQuerySchema)
  @PolicyResource('Project', ProjectPolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Read, 'Project'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async listMembers(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(ListProjectMembersQuerySchema)) query: Record<string, unknown>,
  ): Promise<{ items: ProjectMemberView[]; meta: CursorMeta; }> {
    const result = await this.projectsService.listMembers(id, query as never);
    return { ...result };
  }

  @Post('projects/:id/members')
  @ApiOperation({ summary: 'PROJ-09: Thêm thành viên project' })
  @ApiZodBody(AddProjectMemberSchema)
  // UC-06: quản lý thành viên project chỉ PROJ-OWNER hoặc WS-OWNER.
  @PolicyResource('Project', ProjectPolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Update, 'Project'))
  @ApiResponse({ status: 201, description: 'Tạo mới thành công' })
  async addMember(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AddProjectMemberSchema)) dto: AddProjectMemberDto,
  ): Promise<{ message: string; project: ProjectResponse; }> {
    const project = await this.projectsService.addProjectMember(id, dto);
    return {
      message: 'Thêm thành viên project thành công',
      project: toProjectResponse(project),
    };
  }

  @Patch('projects/:id/members/:userId')
  @ApiOperation({ summary: 'PROJ-10: Đổi vai trò thành viên project' })
  @ApiZodBody(UpdateProjectMemberSchema)
  // PROJ-10: chỉ PROJ-OWNER (hoặc WS-OWNER tiếp quản).
  @PolicyResource('Project', ProjectPolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Update, 'Project'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async updateMember(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body(new ZodValidationPipe(UpdateProjectMemberSchema)) dto: UpdateProjectMemberDto,
  ): Promise<{ message: string; project: ProjectResponse; }> {
    const project = await this.projectsService.updateProjectMemberRole(id, userId, dto);
    return {
      message: 'Cập nhật vai trò thành viên thành công',
      project: toProjectResponse(project),
    };
  }

  @Delete('projects/:id/members/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xóa thành viên khỏi project' })
  // Quản lý thành viên project chỉ PROJ-OWNER hoặc WS-OWNER.
  @PolicyResource('Project', ProjectPolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Update, 'Project'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async removeMember(@Param('id') id: string, @Param('userId') userId: string): Promise<{ message: string; project: ProjectResponse; }> {
    const project = await this.projectsService.removeProjectMember(id, userId);
    return {
      message: 'Xóa thành viên project thành công',
      project: toProjectResponse(project),
    };
  }

  @Post('projects/:id/transfer-owner')
  @ApiOperation({ summary: 'PROJ-11: Nhượng quyền Project Owner' })
  @ApiZodBody(TransferProjectOwnerSchema)
  // PROJ-11: chỉ PROJ-OWNER (hoặc WS-OWNER tiếp quản) được nhượng quyền.
  @PolicyResource('Project', ProjectPolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Update, 'Project'))
  @ApiResponse({ status: 201, description: 'Tạo mới thành công' })
  async transferOwner(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body(new ZodValidationPipe(TransferProjectOwnerSchema)) dto: TransferProjectOwnerDto,
  ): Promise<{ message: string; project: ProjectResponse; }> {
    const project = await this.projectsService.transferProjectOwner(id, user.userId, dto);
    return {
      message: 'Nhượng quyền Project Owner thành công',
      project: toProjectResponse(project),
    };
  }
}
