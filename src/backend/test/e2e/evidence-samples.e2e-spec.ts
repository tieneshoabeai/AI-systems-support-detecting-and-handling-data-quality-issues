import { Test } from '@nestjs/testing';
import type { ExecutionContext, INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AllExceptionsFilter } from '../../src/shared/interfaces/filters/all-exceptions.filter';
import { TransformInterceptor } from '../../src/shared/interfaces/interceptors/transform.interceptor';
import { JwtAuthGuard } from '../../src/shared/interfaces/guards/jwt-auth.guard';
import { CaslAbilityFactory } from '../../src/shared/interfaces/casl/casl-ability.factory';
import { AnalysisController } from '../../src/modules/analysis/analysis.controller';
import { AnalysisService } from '../../src/modules/analysis/analysis.service';
import { AnalysisRunPolicyLoader } from '../../src/modules/analysis/analysis-run-policy.loader';
import { makeService } from '../helpers/make-service';

/** GET /analyses/:analysisRunId/evidence-samples — PoliciesGuard + CASL + Zod + service THẬT, chỉ repository giả. */
describe('E2E — xem chi tiết ô lỗi (evidence samples)', () => {
  const RUN = '123456789012345678901234';
  const PROJECT = '507f1f77bcf86cd799439013';
  const WS = '507f1f77bcf86cd799439014';
  const repo = {
    findById: jest.fn(async (id: string) => (id === RUN ? { id, projectId: PROJECT, workspaceId: WS } : null)),
    findEvidenceSamples: jest.fn(async () => [
      { id: 'a'.repeat(24), kind: 'invalid_type', column: 'Email', rowIndex: 3, reason: 'dq03', valueMasked: 'abc@x.vn' },
    ]),
  };
  let user: Record<string, unknown> | null;
  let app: INestApplication;
  const viewer = (projectRoles: Record<string, string>): Record<string, unknown> => ({
    userId: 'u1', email: 'a@test.local', role: 'analyst',
    workspaceIds: [], workspaceRoles: {}, ownedWorkspaceIds: [], projectRoles,
  });

  beforeAll(async () => {
    const m = await Test.createTestingModule({
      controllers: [AnalysisController],
      providers: [
        CaslAbilityFactory,
        { provide: AnalysisService, useValue: makeService(AnalysisService, { analysisRepository: repo }) },
        { provide: AnalysisRunPolicyLoader, useValue: new AnalysisRunPolicyLoader(repo as never) },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (ctx: ExecutionContext) => {
          ctx.switchToHttp().getRequest().user = user;
          return true;
        },
      })
      .compile();
    app = m.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    await app.init();
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => jest.clearAllMocks());
  const get = (q = '', id = RUN): request.Test => request(app.getHttpServer()).get(`/analyses/${id}/evidence-samples${q}`);

  it('PROJ-VIEWER xem được, giá trị đã che, bọc {success,data}', async () => {
    user = viewer({ [PROJECT]: 'viewer' });
    const res = await get('?findingId=DQ-03:Email');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        items: [{ findingId: 'DQ-03:Email', kind: 'invalid_type', column: 'Email', rowIndex: 3, reason: 'dq03', valueMasked: 'Mẫu: aaa*a*aa' }],
        meta: { limit: 20, hasMore: false, nextCursor: null },
      },
    });
  });

  it('người ngoài project → 403, không đọc bằng chứng', async () => {
    user = viewer({ '507f1f77bcf86cd799439099': 'owner' });
    expect((await get()).status).toBe(403);
    expect(repo.findEvidenceSamples).not.toHaveBeenCalled();
  });

  it('lần phân tích không tồn tại → 404', async () => {
    user = viewer({ [PROJECT]: 'viewer' });
    expect((await get('', 'f'.repeat(24))).status).toBe(404);
  });

  it.each(['?limit=0', '?limit=101', '?kind=abc', '?cursor=xyz', '?findingId=DQ-05:A'])('tham số sai %s → 400', async (q) => {
    user = viewer({ [PROJECT]: 'viewer' });
    const res = await get(q);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
