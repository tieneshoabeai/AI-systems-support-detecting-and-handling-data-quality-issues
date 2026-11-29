/** ANALYSIS — Controller + DTO (Template Simple). */
import { z } from 'zod';
import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
import { ProjectScopePolicyLoader } from '../projects';
import { AnalysisJobPolicyLoader } from './analysis-job-policy.loader';
import { AnalysisRunPolicyLoader } from './analysis-run-policy.loader';
import { AnalysisService, type EvidenceSamplesPage } from './analysis.service';
import { NotFoundError } from '../../shared/domain/errors';

/**
 * OPEN-06 — Cấu hình phân tích **tự suy luận**.
 *
 * Không còn "cấu hình cột phân tích" thủ công: hệ thống tự suy ra cột đo /
 * cột phân loại / cột thời gian / cột nhãn từ schema + tên cột.
 *
 * Body chỉ còn **tham số phương pháp** (điều chỉnh được an toàn, không phụ
 * thuộc dữ liệu) → có thể gửi `{}`.
 */
export const RunAnalysisSchema = z.object({
  correlation_method: z.enum(['pearson', 'spearman']).default('pearson'),
  outlier_method: z.enum(['iqr', 'modified_zscore', 'both']).default('iqr'),
  top_n: z.coerce.number().int().min(1).max(100).default(10),
  chart_top_n: z.coerce.number().int().min(1).max(20).default(5),
});

export type RunAnalysisDto = z.infer<typeof RunAnalysisSchema>;

export const ListEvidenceSamplesQuerySchema = z.object({
  findingId: z.string().trim().min(1).max(256).optional(),
  kind: z.enum(['missing', 'duplicate', 'invalid_type', 'outlier']).optional(),
  column: z.string().trim().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().regex(/^[a-f\d]{24}$/i, 'Cursor không hợp lệ').optional(),
});

export type ListEvidenceSamplesQueryDto = z.infer<typeof ListEvidenceSamplesQuerySchema>;

@ApiTags('Analysis')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller()
export class AnalysisController {
  constructor(
    private readonly analysisService: AnalysisService,
    // @Optional: test module tự khai provider (vd e2e analysis-report-summary) không cần ConfigService.
    @Optional() private readonly config?: ConfigService,
  
  ) {}

  @Post('projects/:projectId/analysis')
  @ApiOperation({
    summary: 'ANALYSIS-02: Chạy phân tích hệ thống (đồng bộ) + tạo AI job corr-v1 (bất đồng bộ)',
    operationId: 'runAnalysis',
  })
  @ApiZodBody(RunAnalysisSchema)
  // UC-20 (chạy phân tích): PROJ-MEMBER trở lên.
  @PolicyResource('Analysis', ProjectScopePolicyLoader, 'projectId')
  @CheckPolicies((ability) => ability.can(Action.Execute, 'Analysis'))
  @ApiResponse({ status: 201, description: 'Tạo mới thành công' })
  async runAnalysis(
    @Param('projectId') projectId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body(new ZodValidationPipe(RunAnalysisSchema)) dto: RunAnalysisDto,
  ): Promise<Record<string, unknown>> {
    const data = await this.analysisService.runAnalysis(projectId, dto, user.userId);
    return data;
  }

  @Get('projects/:projectId/analysis/result')
  @ApiOperation({
    summary:
      'ANALYSIS-03: Kết quả phân tích (DQ-05 có điều kiện + ma trận tương quan + VIF + nhận xét AI)',
    operationId: 'getAnalysisResult',
  })
  @PolicyResource('Analysis', ProjectScopePolicyLoader, 'projectId')
  @CheckPolicies((ability) => ability.can(Action.Read, 'Analysis'))
  @ApiResponse({
    status: 200,
    description: 'Kết quả phân tích mới nhất kèm mã job AI hiện hành nếu đã tạo.',
    schema: {
      type: 'object',
      properties: {
        analysisId: { type: 'string' },
        analysisRunId: { type: 'string' },
        inputFingerprint: { type: 'string' },
        jobId: { type: 'string', description: 'Mã AI job mới nhất để đọc trạng thái hoặc retry.' },
        pollUrl: { type: 'string', description: 'Đường dẫn hiện có để polling AI job.' },
      },
      additionalProperties: true,
    },
  })
  async getResult(@Param('projectId') projectId: string): Promise<Record<string, unknown>> {
    return this.analysisService.getResult(projectId);
  }

  @Get('analyses/:analysisRunId/evidence-samples')
  @ApiOperation({
    summary: 'ANALYSIS-04: Xem evidence samples đã che PII của một finding',
    operationId: 'listAnalysisEvidenceSamples',
  })
  @ApiZodQuery(ListEvidenceSamplesQuerySchema)
  @PolicyResource('Analysis', AnalysisRunPolicyLoader, 'analysisRunId')
  @CheckPolicies((ability) => ability.can(Action.Read, 'Analysis'))
  @ApiResponse({
    status: 200,
    description: 'Samples đã lưu; rowIndex bắt đầu từ 0 và không tính hàng tiêu đề.',
    schema: {
      type: 'object',
      required: ['items', 'meta'],
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['findingId', 'kind', 'column', 'rowIndex', 'reason', 'valueMasked'],
            properties: {
              findingId: { type: 'string' },
              kind: { type: 'string', enum: ['missing', 'duplicate', 'invalid_type', 'outlier'] },
              column: { type: 'string' },
              rowIndex: { type: 'integer', minimum: 0, description: 'Zero-based index của bản ghi dữ liệu, không tính hàng tiêu đề.' },
              reason: { type: 'string', nullable: true },
              valueMasked: { type: 'string', nullable: true, description: 'Giá trị đã che PII hoặc chuyển thành dạng mẫu; không bao giờ trả raw value.' },
            },
          },
        },
        meta: {
          type: 'object',
          required: ['limit', 'hasMore', 'nextCursor'],
          properties: {
            limit: { type: 'integer' },
            hasMore: { type: 'boolean' },
            nextCursor: { type: 'string', nullable: true, description: 'Cursor dùng để lấy trang tiếp theo.' },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Query hoặc findingId không hợp lệ' })
  @ApiResponse({ status: 403, description: 'Không có quyền đọc Analysis' })
  @ApiResponse({ status: 404, description: 'Không tìm thấy Analysis run' })
  async listEvidenceSamples(
    @Param('analysisRunId') analysisRunId: string,
    @Query(new ZodValidationPipe(ListEvidenceSamplesQuerySchema)) query: ListEvidenceSamplesQueryDto,
  ): Promise<EvidenceSamplesPage> {
    return this.analysisService.listEvidenceSamples(analysisRunId, query);
  }

  @Get('analysis/jobs/:jobId')
  @ApiOperation({ summary: 'AI-01: Trạng thái AI job corr-v1', operationId: 'getAiJob' })
  // UC-21 (xem trạng thái job AI): mọi vai trò đọc được project đều xem được.
  @PolicyResource('Analysis', AnalysisJobPolicyLoader, 'jobId')
  @CheckPolicies((ability) => ability.can(Action.Read, 'Analysis'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  async getJob(@Param('jobId') jobId: string): Promise<Record<string, unknown>> {
    return this.analysisService.getJob(jobId);
  }

  @Post('analysis/jobs/:jobId/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'AI-01: Thử lại AI job (không giới hạn — job cũ thành skipped)', operationId: 'retryAiJob' })
  // UC-22 (thử lại AI): PROJ-MEMBER trở lên.
  @PolicyResource('Analysis', AnalysisJobPolicyLoader, 'jobId')
  @CheckPolicies((ability) => ability.can(Action.Execute, 'Analysis'))
  @ApiResponse({ status: 202, description: 'Đã tiếp nhận yêu cầu (xử lý bất đồng bộ)' })
  async retryJob(
    @Param('jobId') jobId: string,
    @CurrentUser() user: CurrentUserPayload,
  ): Promise<Record<string, unknown>> {
    return this.analysisService.retryJob(jobId, { userId: user.userId, role: user.role ?? null });
  }

  @Post('analysis/jobs/:jobId/result')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'AI nội bộ: Gắn kết quả AI corr-v1 đã grounding vào analysis_result (chỉ SYS-ADMIN, tắt ở production)',
    operationId: 'ingestAiResult',
  })
  // Phần 6 v9 §3.22 / Phần 7 v15 §3.25 VA-1: chỉ SYS-ADMIN (rule `manage all` chỉ admin có);
  // worker AI gọi thẳng AnalysisService.ingestAiResult, không qua route này.
  @PolicyResource('Analysis', AnalysisJobPolicyLoader, 'jobId')
  @CheckPolicies((ability) => ability.can(Action.Manage, 'all'))
  @ApiResponse({ status: 200, description: 'Thành công' })
  @ApiResponse({ status: 404, description: 'Tắt khi NODE_ENV=production' })
  async ingestAiResult(
    @Param('jobId') jobId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() body: { result: unknown; modelId?: string },
  ): Promise<Record<string, unknown>> {
    // Thiếu ConfigService vẫn đọc NODE_ENV để không vô tình mở route ở production.
    const nodeEnv = this.config?.get<string>('NODE_ENV') ?? process.env.NODE_ENV;
    if (nodeEnv === 'production') {
      throw new NotFoundError('Không tìm thấy tài nguyên');
    }
    const raw = (body?.result ?? {}) as unknown;
    const modelId = typeof body?.modelId === 'string' ? body.modelId : undefined;
    return this.analysisService.ingestAiResult(jobId, raw, modelId, {
      userId: user.userId,
      role: user.role ?? null,
    });
  }
}
