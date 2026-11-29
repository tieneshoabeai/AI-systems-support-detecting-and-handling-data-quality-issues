import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AnalysisRunSchema } from './analysis-run.schema';
import { AnalysisResultSchema } from './analysis-result.schema';
import { AiJobSchema } from './ai-job.schema';
import { FewShotExampleSchema } from './few-shot-example.schema';
import { CellEvidenceSchema } from './cell-evidence.schema';
import { ProjectSaveSchema } from './project-save.schema';
import { ReportJobSchema } from './report-job.schema';
import { ReportWorkerService } from './report-worker.service';
import { SummaryController } from './summary.controller';
import { ReportController } from './report.controller';
import { AnalysisRepository } from './analysis.repository';
import {
  ANALYSIS_REPOSITORY_PORT,
  RAG_FEW_SHOT_PORT,
  AiInferencePort,
  RESOURCE_GUARD_PORT,
} from './analysis.types';
import { LocalInferenceAdapter } from './local-inference.adapter';
import { SystemResourceGuardAdapter } from './system-resource-guard.adapter';
import { AnalysisJobPolicyLoader } from './analysis-job-policy.loader';
import { AnalysisRunPolicyLoader } from './analysis-run-policy.loader';
import { AiWorkerService } from './ai-worker.service';
import { RagFewShotService } from './rag-few-shot.service';
import { AnalysisController } from './analysis.controller';
import { ProjectsModule } from '../projects/projects.module';
import { StorageModule } from '../../shared/infrastructure/storage/storage.module';
import { DatasetsModule } from '../datasets/datasets.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { AnalysisNotifierService } from './analysis-notifier.service';
import { AnalysisService } from './analysis.service';
import { AnalysisReportService } from './analysis-report.service';

/**
 * ANALYSIS — Module phân tích chất lượng dữ liệu + AI.
 *
 * L2 (R3/CA6): KHÔNG khai báo schema Mongoose `DatasetRecord` (thuộc `datasets`).
 * Việc đọc bản ghi đi qua `RECORD_QUERY_PORT` do module `datasets` export.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'AnalysisRun', schema: AnalysisRunSchema },
      { name: 'AnalysisResult', schema: AnalysisResultSchema },
      { name: 'AiJob', schema: AiJobSchema },
      { name: 'FewShotExample', schema: FewShotExampleSchema },
      { name: 'CellEvidence', schema: CellEvidenceSchema },
      { name: 'ProjectSave', schema: ProjectSaveSchema },
      { name: 'ReportJob', schema: ReportJobSchema },
    ]),
    ProjectsModule,
    DatasetsModule,
    StorageModule,
    // K6 — thông báo phân tích (Phần 9 v7 mục 3.14), cùng cách module `issues`.
    NotificationsModule,
    UsersModule,
  ],
  controllers: [AnalysisController, SummaryController, ReportController],
  providers: [
    AnalysisRepository,
    { provide: ANALYSIS_REPOSITORY_PORT, useExisting: AnalysisRepository },
    AnalysisService,
    AnalysisReportService,
    ReportWorkerService,
    { provide: AiInferencePort, useClass: LocalInferenceAdapter },
    SystemResourceGuardAdapter,
    { provide: RESOURCE_GUARD_PORT, useExisting: SystemResourceGuardAdapter },
    AnalysisJobPolicyLoader,
    AnalysisRunPolicyLoader,
    AiWorkerService,
    AnalysisNotifierService,
    RagFewShotService,
    { provide: RAG_FEW_SHOT_PORT, useExisting: RagFewShotService },
  ],
  exports: [AnalysisRepository, ANALYSIS_REPOSITORY_PORT, RAG_FEW_SHOT_PORT, RagFewShotService],
})
export class AnalysisModule {}
