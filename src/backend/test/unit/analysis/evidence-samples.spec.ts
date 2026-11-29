import { ValidationError } from '../../../src/shared/domain/errors';
import { AnalysisService } from '../../../src/modules/analysis/analysis.service';
import { makeService } from '../../helpers/make-service';

const RUN_ID = '123456789012345678901234';

function setup(rows: Array<Record<string, unknown>> = []): {
  service: AnalysisService;
  findEvidenceSamples: jest.Mock;
} {
  const findEvidenceSamples = jest.fn().mockResolvedValue(rows);
  const service = makeService(AnalysisService, { analysisRepository: { findEvidenceSamples } });
  return { service, findEvidenceSamples };
}

describe('AnalysisService.listEvidenceSamples — xem chi tiết ô lỗi', () => {
  it('lọc theo findingId (loại + cột), trả rowIndex đếm từ 0', async () => {
    const { service, findEvidenceSamples } = setup([
      { id: 'a'.repeat(24), kind: 'missing', column: 'Email', rowIndex: 0, reason: 'DQ01_MISSING', valueMasked: null },
    ]);
    const page = await service.listEvidenceSamples(RUN_ID, { findingId: 'DQ-01:Email', limit: 20 });
    expect(findEvidenceSamples).toHaveBeenCalledWith({ runId: RUN_ID, kind: 'missing', column: 'Email', limit: 21 });
    expect(page).toEqual({
      items: [{ findingId: 'DQ-01:Email', kind: 'missing', column: 'Email', rowIndex: 0, reason: 'DQ01_MISSING', valueMasked: null }],
      meta: { limit: 20, hasMore: false, nextCursor: null },
    });
  });

  it.each([
    ['DQ-02', 'duplicate', '__row__'],
    ['DQ-02:__row__', 'duplicate', '__row__'],
    ['DQ-03:Tuổi', 'invalid_type', 'Tuổi'],
    ['dq-04:a:b', 'outlier', 'a:b'],
  ])('%s → kind=%s, column=%s', async (findingId, kind, column) => {
    const { service, findEvidenceSamples } = setup();
    await service.listEvidenceSamples(RUN_ID, { findingId, limit: 5 });
    expect(findEvidenceSamples).toHaveBeenCalledWith({ runId: RUN_ID, kind, column, limit: 6 });
  });

  it('phân trang: lấy dư 1 dòng để biết còn trang sau, con trỏ là id cuối trang', async () => {
    const rows = ['a', 'b', 'c'].map((c, i) => ({ id: c.repeat(24), kind: 'missing', column: 'Email', rowIndex: i, valueMasked: null }));
    const { service, findEvidenceSamples } = setup(rows);
    const page = await service.listEvidenceSamples(RUN_ID, { limit: 2, cursor: '9'.repeat(24) });
    expect(findEvidenceSamples).toHaveBeenCalledWith({ runId: RUN_ID, afterId: '9'.repeat(24), limit: 3 });
    expect(page.items.map((i) => i.rowIndex)).toEqual([0, 1]);
    expect(page.meta).toEqual({ limit: 2, hasMore: true, nextCursor: 'b'.repeat(24) });
  });

  it('không bao giờ trả giá trị gốc, kể cả bằng chứng cũ chưa che', async () => {
    const raw = 'alice@example.com';
    const { service } = setup([{ id: 'a'.repeat(24), kind: 'invalid_type', column: 'Email', rowIndex: 7, valueMasked: raw }]);
    const page = await service.listEvidenceSamples(RUN_ID, { findingId: 'DQ-03:Email', limit: 20 });
    expect(page.items[0]?.valueMasked).toBe('Mẫu: aaaaa*aaaaaaa*aaa');
    expect(JSON.stringify(page)).not.toContain(raw);
  });

  it.each([
    [RUN_ID, { findingId: 'DQ-01:Email', kind: 'outlier' as const, limit: 20 }],
    [RUN_ID, { findingId: 'DQ-01:Email', column: 'Khác', limit: 20 }],
    [RUN_ID, { findingId: 'DQ-01', limit: 20 }],
    [RUN_ID, { findingId: 'DQ-02:Email', limit: 20 }],
    [RUN_ID, { findingId: 'DQ-05:Email', limit: 20 }],
    ['bad-run-id', { limit: 20 }],
  ])('từ chối tham số sai trước khi đọc DB (%s, %j)', async (runId, query) => {
    const { service, findEvidenceSamples } = setup();
    await expect(service.listEvidenceSamples(runId, query)).rejects.toBeInstanceOf(ValidationError);
    expect(findEvidenceSamples).not.toHaveBeenCalled();
  });
});

describe('AnalysisService.getResult — kèm job AI mới nhất', () => {
  const build = (job: { id: string } | null): AnalysisService =>
    makeService(AnalysisService, {
      projects: { getProjectById: jest.fn().mockResolvedValue({}) },
      analysisRepository: {
        findLatestRunByProject: jest.fn().mockResolvedValue({ id: RUN_ID }),
        findResultByRun: jest.fn().mockResolvedValue({ id: 'r1', inputFingerprint: 'fp' }),
        findLatestJobByRun: jest.fn().mockResolvedValue(job),
      },
    });

  it('có job ⇒ trả jobId + pollUrl', async () => {
    const id = 'c'.repeat(24);
    const res = await build({ id }).getResult(RUN_ID);
    expect(res).toMatchObject({ analysisRunId: RUN_ID, jobId: id, pollUrl: `/api/v1/analysis/jobs/${id}` });
  });

  it('chưa có job ⇒ không có jobId, pollUrl', async () => {
    const res = await build(null).getResult(RUN_ID);
    expect(res.jobId).toBeUndefined();
    expect(res.pollUrl).toBeUndefined();
  });
});
