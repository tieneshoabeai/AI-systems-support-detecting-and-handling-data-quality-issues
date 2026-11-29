import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { WorkspaceSchema } from './workspace.schema';
import { WorkspacesRepository } from './workspaces.repository';
import { WORKSPACE_REPOSITORY_PORT, WORKSPACE_ACCESS_PORT } from './workspaces.types';
import { WorkspacesController } from './workspaces.controller';
import { UsersModule } from '../users/users.module';
import { WorkspaceAccessAdapter } from './workspace-access.adapter';
import { WorkspacesService } from './workspaces.service';
import { WorkspaceContextAdapter } from './workspace-context.adapter';
import { WorkspacePolicyLoader } from './workspace-policy.loader';
import { WORKSPACE_CONTEXT_PORT } from '../../shared/application/ports/workspace-context.port';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: 'Workspace', schema: WorkspaceSchema }]),
    UsersModule,
  ],
  controllers: [WorkspacesController],
  providers: [
    WorkspacesRepository,
    { provide: WORKSPACE_REPOSITORY_PORT, useExisting: WorkspacesRepository },
    WorkspacesService,
    WorkspaceAccessAdapter,
    { provide: WORKSPACE_ACCESS_PORT, useExisting: WorkspaceAccessAdapter },
    WorkspaceContextAdapter,
    { provide: WORKSPACE_CONTEXT_PORT, useExisting: WorkspaceContextAdapter },
    WorkspacePolicyLoader,
  ],
  exports: [
    WorkspacesRepository,
    WORKSPACE_REPOSITORY_PORT,
    WORKSPACE_ACCESS_PORT,
    WORKSPACE_CONTEXT_PORT,
    WorkspacePolicyLoader,
  ],
})
export class WorkspacesModule {}
