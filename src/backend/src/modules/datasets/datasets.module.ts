import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatasetSchema } from './dataset.schema';
import { DatasetRecordSchema } from './dataset-record.schema';
import { DatasetsRepository } from './datasets.repository';
import { DATASET_REPOSITORY_PORT, RECORD_QUERY_PORT } from './datasets.types';
import { RecordQueryRepository } from './record-query.repository';
import { DatasetsController } from './datasets.controller';
import { SchemaInferenceService } from './schema-inference.service';
import { DatasetFindingService } from './dataset-finding.service';
import { ProjectsModule } from '../projects/projects.module';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { StorageModule } from '../../shared/infrastructure/storage/storage.module';
import { OutboxModule } from '../../shared/infrastructure/outbox/outbox.module';
import { DatasetsService } from './datasets.service';
import { DatasetPolicyLoader } from './dataset-policy.loader';
import { CascadeDatasetEventSubscriber } from './cascade-dataset-event.subscriber';

/**
 * DATASETS — Module sở hữu collection `datasets` + `dataset_records`.
 *
 * L2 (R3/CA6): schema Mongoose `DatasetRecordSchema` chỉ được khai báo ở đây.
 * Module khác (data-view, analysis) đọc bản ghi qua `RECORD_QUERY_PORT`.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'Dataset', schema: DatasetSchema },
      { name: 'DatasetRecord', schema: DatasetRecordSchema },
    ]),
    ProjectsModule,
    WorkspacesModule,
    StorageModule,
    OutboxModule,
  ],
  controllers: [DatasetsController],
  providers: [
    DatasetsRepository,
    { provide: DATASET_REPOSITORY_PORT, useExisting: DatasetsRepository },
    RecordQueryRepository,
    { provide: RECORD_QUERY_PORT, useExisting: RecordQueryRepository },
    DatasetsService,
    SchemaInferenceService,
    DatasetFindingService,
    DatasetPolicyLoader,
    CascadeDatasetEventSubscriber,
  ],
  exports: [
    DatasetsRepository,
    DATASET_REPOSITORY_PORT,
    RECORD_QUERY_PORT,
    SchemaInferenceService,
    DatasetPolicyLoader,
  ],
})
export class DatasetsModule {}
