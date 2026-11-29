/** WORKSPACES — Controller + DTO (Template Simple). */
import { z } from 'zod';
import { WORKSPACE_MEMBER_SORT_OPTIONS, WORKSPACE_SORT_OPTIONS } from './workspaces.types';
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../shared/interfaces/guards/jwt-auth.guard';
import { PoliciesGuard } from '../../shared/interfaces/casl/policies.guard';
import { CheckPolicies } from '../../shared/interfaces/casl/check-policies.decorator';
import { PolicyResource } from '../../shared/interfaces/casl/policy-resource.decorator';
import { Action } from '../../shared/domain/security/action';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../shared/interfaces/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../shared/interfaces/pipes/zod-validation.pipe';
import { ApiZodBody, ApiZodQuery } from '../../shared/interfaces/swagger/api-zod.decorator';
import { WorkspacesService } from './workspaces.service';
import { WorkspacePolicyLoader } from './workspace-policy.loader';
import type { WorkspaceMemberView } from '.';
import {
  toWorkspaceResponse,
  toWorkspaceResponses,
  type WorkspaceResponse,
} from './workspace.response';
import type { CursorMeta } from '../../shared/domain/pagination/cursor-paginated.response';

export const AddMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .email('Định dạng email thành viên không hợp lệ'),
  role: z.enum(['owner', 'member'], {
    errorMap: () : { message: string; } => ({ message: 'Vai trò workspace phải là owner hoặc member' }),
  }).default('member'),
});

export type AddMemberDto = z.infer<typeof AddMemberSchema>;

export const CreateWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Tên không gian làm việc không được để trống')
    .max(100, 'Tên không gian làm việc tối đa 100 ký tự'),
  description: z
    .string()
    .trim()
    .max(500, 'Mô tả tối đa 500 ký tự')
    .optional(),
  /**
   * H2 — Danh sách email thành viên được mời kèm lúc tạo workspace.
   * Email phải hợp lệ; email chưa có tài khoản sẽ bị báo lỗi rõ ràng (400).
   */
  member_emails: z
    .array(
      z
        .string()
        .trim()
        .email('Định dạng email không hợp lệ')
        .toLowerCase(),
    )
    .max(50, 'Tối đa 50 email thành viên')
    .optional(),
});

export type CreateWorkspaceDto = z.infer<typeof CreateWorkspaceSchema>;

/**
 * WS-06 — Query danh sách thành viên workspace.
 *
 * - `search`: tìm theo tên hoặc email (partial, không phân biệt hoa/thường).
 * - `role`: lọc theo vai trò (`owner` | `member`).
 * - `cursor` / `limit`: phân trang keyset (con trỏ opaque lấy từ `meta.nextCursor`).
 */
export const ListWorkspaceMembersQuerySchema = z.object({
  search: z.string().trim().max(200).optional(),
  role: z.enum(['owner', 'member']).optional(),
  sort: z.enum(WORKSPACE_MEMBER_SORT_OPTIONS).default('name_asc'),
  cursor: z.string().trim().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(15),
});

export type ListWorkspaceMembersQueryDto = z.infer<typeof ListWorkspaceMembersQuerySchema>;

/**
 * WS-02 — Query danh sách workspace.
 *
 * Phân trang dùng **keyset cursor** (không dùng `page`/`offset`):
 *   - `cursor`: con trỏ opaque (Base64) lấy từ `meta.nextCursor` của trang trước.
 *   - `limit`: số bản ghi tối đa mỗi trang (1..100).
 *
 * Lưu ý: con trỏ gắn với tham số `sort` của trang đó. Nếu đổi `sort` giữa các
 * lần gọi thì phải bắt đầu lại từ trang đầu (không truyền `cursor`).
 */
export const ListWorkspacesQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  role: z.enum(['owner', 'member']).optional(),
  sort: z.enum(WORKSPACE_SORT_OPTIONS).default('last_accessed'),
  cursor: z.string().trim().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(15),
});

export type ListWorkspacesQueryDto = z.infer<typeof ListWorkspacesQuerySchema>;

export const TransferOwnerSchema = z.object({
  email: z.string().trim().email('Định dạng email không hợp lệ'),
  expectedVersion: z.number().int().min(1, 'expectedVersion là bắt buộc'),
});

export type TransferOwnerDto = z.infer<typeof TransferOwnerSchema>;

export const UpdateWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Tên không gian làm việc không được để trống')
    .max(100, 'Tên không gian làm việc tối đa 100 ký tự')
    .optional(),
  description: z
    .string()
    .trim()
    .max(500, 'Mô tả tối đa 500 ký tự')
    .optional(),
  expectedVersion: z.number().int().min(1).optional(),
});

export type UpdateWorkspaceDto = z.infer<typeof UpdateWorkspaceSchema>;

@ApiTags('Workspaces')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('workspaces')
export class WorkspacesController {
  constructor(private readonly workspacesService: WorkspacesService) {}

  @Post()
  @ApiOperation({ summary: 'WS-01: Tạo không gian làm việc mới' })
  @ApiZodBody(CreateWorkspaceSchema)
  @CheckPolicies((ability) => ability.can(Action.Create, 'Workspace'))
  async createWorkspace(
    @CurrentUser() user: CurrentUserPayload,
    @Body(new ZodValidationPipe(CreateWorkspaceSchema)) dto: CreateWorkspaceDto,
  ): Promise<{ message: string; workspace: WorkspaceResponse; }> {
    const workspace = await this.workspacesService.createWorkspace(user.userId, dto);
    return {
      message: 'Tạo không gian làm việc thành công',
      workspace: toWorkspaceResponse(workspace),
    };
  }

  @Get()
  @ApiOperation({
    summary: 'WS-02: Lấy danh sách workspace (phân trang cursor/tìm kiếm/lọc/sắp xếp)',
    description:
      'Phân trang keyset: dùng `meta.nextCursor` làm tham số `cursor` của request kế tiếp. ' +
      'Response: `{ items, meta: { nextCursor, hasMore, limit } }` — không có `total`/`page`.',
  })
  @ApiZodQuery(ListWorkspacesQuerySchema)
  @CheckPolicies((ability) => ability.can(Action.Read, 'Workspace'))
  async listWorkspaces(
    @CurrentUser() user: CurrentUserPayload,
    @Query(new ZodValidationPipe(ListWorkspacesQuerySchema)) query: Record<string, unknown>,
  ): Promise<{ items: WorkspaceResponse[]; meta: CursorMeta; }> {
    const result = await this.workspacesService.listWorkspaces(user, query as never);
    return { items: toWorkspaceResponses(result.items), meta: result.meta };
  }

  @Get(':id')
  @ApiOperation({ summary: 'WS-03: Xem chi tiết không gian làm việc' })
  @PolicyResource('Workspace', WorkspacePolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Read, 'Workspace'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async getWorkspaceById(@Param('id') id: string): Promise<{ workspace: WorkspaceResponse; }> {
    const workspace = await this.workspacesService.getWorkspaceById(id, true);
    return { workspace: toWorkspaceResponse(workspace) };
  }

  @Patch(':id')
  @ApiOperation({ summary: 'WS-04: Cập nhật thông tin không gian làm việc' })
  @ApiZodBody(UpdateWorkspaceSchema)
  @PolicyResource('Workspace', WorkspacePolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Update, 'Workspace'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async updateWorkspace(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateWorkspaceSchema)) dto: UpdateWorkspaceDto,
  ): Promise<{ message: string; workspace: WorkspaceResponse; }> {
    const workspace = await this.workspacesService.updateWorkspace(id, dto);
    return {
      message: 'Cập nhật không gian làm việc thành công',
      workspace: toWorkspaceResponse(workspace),
    };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'WS-05: Xóa mềm không gian làm việc' })
  @PolicyResource('Workspace', WorkspacePolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Delete, 'Workspace'))
  @ApiResponse({ status: 204, description: 'Thành công, không có nội dung phản hồi' })
  async deleteWorkspace(@Param('id') id: string): Promise<void> {
    await this.workspacesService.deleteWorkspace(id);
  }

  @Get(':id/members')
  @ApiOperation({
    summary: 'WS-06: Danh sách thành viên workspace (tìm kiếm/lọc/phân trang cursor)',
    description:
      'Phân trang keyset: dùng `meta.nextCursor` làm tham số `cursor` của request kế tiếp. ' +
      'Response: `{ items, meta: { nextCursor, hasMore, limit } }` — không có `total`/`page`.',
  })
  @ApiZodQuery(ListWorkspaceMembersQuerySchema)
  @PolicyResource('Workspace', WorkspacePolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Read, 'Workspace'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async listMembers(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(ListWorkspaceMembersQuerySchema)) query: Record<string, unknown>,
  ): Promise<{ items: WorkspaceMemberView[]; meta: CursorMeta; }> {
    const result = await this.workspacesService.listMembers(id, query as never);
    return { ...result };
  }

  @Post(':id/members')
  @ApiOperation({
    summary: 'WS-07: Thêm thành viên vào không gian làm việc',
    description:
      'Email đã có tài khoản → thêm thành viên ngay. ' +
      'Email chưa có tài khoản → gửi lời mời qua email (trả `invited: true`).',
  })
  @ApiZodBody(AddMemberSchema)
  @PolicyResource('Workspace', WorkspacePolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Update, 'Workspace'))
  @ApiResponse({ status: 201, description: 'Tạo mới thành công' })
  async addMember(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AddMemberSchema)) dto: AddMemberDto,
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<{ message: string; workspace: WorkspaceResponse; invited: boolean; }> {
    const result = await this.workspacesService.addMember(id, dto, user.userId);
    return {
      message: result.invited
        ? 'Đã gửi lời mời tham gia không gian làm việc qua email'
        : 'Thêm thành viên vào không gian làm việc thành công',
      workspace: toWorkspaceResponse(result.workspace),
      invited: result.invited,
    };
  }

  @Delete(':id/members/:userId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xóa thành viên khỏi không gian làm việc' })
  @PolicyResource('Workspace', WorkspacePolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Update, 'Workspace'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async removeMember(@Param('id') id: string, @Param('userId') userId: string): Promise<{ message: string; workspace: WorkspaceResponse; }> {
    const workspace = await this.workspacesService.removeMember(id, userId);
    return {
      message: 'Xóa thành viên khỏi không gian làm việc thành công',
      workspace: toWorkspaceResponse(workspace),
    };
  }

  @Post(':id/transfer-owner')
  @ApiOperation({ summary: 'WS-09: Nhượng quyền Workspace Owner' })
  @ApiZodBody(TransferOwnerSchema)
  @PolicyResource('Workspace', WorkspacePolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Update, 'Workspace'))
  @ApiResponse({ status: 201, description: 'Tạo mới thành công' })
  async transferOwner(
    @Param('id') id: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body(new ZodValidationPipe(TransferOwnerSchema)) dto: TransferOwnerDto,
  ): Promise<{ message: string; workspace: WorkspaceResponse; }> {
    const workspace = await this.workspacesService.transferOwner(id, user.userId, dto);
    return { message: 'Nhượng quyền Owner thành công', workspace: toWorkspaceResponse(workspace) };
  }

  @Post(':id/leave')
  @ApiOperation({ summary: 'WS-10: Rời workspace' })
  // WS-10: phải là thành viên của workspace mới rời được → instance check.
  @PolicyResource('Workspace', WorkspacePolicyLoader)
  @CheckPolicies((ability) => ability.can(Action.Read, 'Workspace'))
  @ApiResponse({ status: 201, description: 'Tạo mới thành công' })
  async leave(@Param('id') id: string, @CurrentUser() user: CurrentUserPayload): Promise<{ left: boolean; message: string; }> {
    const r = await this.workspacesService.leaveWorkspace(id, user.userId);
    return { message: 'Rời workspace thành công', ...r };
  }
}
