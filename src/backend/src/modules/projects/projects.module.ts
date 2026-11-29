import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ProjectSchema } from './project.schema';
import { ProjectsRepository } from './projects.repository';
import { PROJECT_REPOSITORY_PORT, PROJECT_ACCESS_PORT } from './projects.types';
import { ProjectsController } from './projects.controller';
import { WorkspacesModule } from '../workspaces/workspaces.module';
import { UsersModule } from '../users/users.module';
import { ProjectAccessAdapter } from './project-access.adapter';
import { ProjectsService } from './projects.service';
import { ProjectContextAdapter } from './project-context.adapter';
import { ProjectPolicyLoader } from './project-policy.loader';
import { ProjectScopePolicyLoader } from './project-scope-policy.loader';
import { WorkspaceScopePolicyLoader } from './workspace-scope-policy.loader';
import { PROJECT_CONTEXT_PORT } from '../../shared/application/ports/project-context.port';
import { CascadeProjectEventSubscriber } from './cascade-project-event.subscriber';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: 'Project', schema: ProjectSchema }]),
    WorkspacesModule,
    UsersModule,
  ],
  controllers: [ProjectsController],
  providers: [
    ProjectsRepository,
    { provide: PROJECT_REPOSITORY_PORT, useExisting: ProjectsRepository },
    ProjectsService,
    ProjectAccessAdapter,
    { provide: PROJECT_ACCESS_PORT, useExisting: ProjectAccessAdapter },
    ProjectContextAdapter,
    { provide: PROJECT_CONTEXT_PORT, useExisting: ProjectContextAdapter },
    ProjectPolicyLoader,
    ProjectScopePolicyLoader,
    WorkspaceScopePolicyLoader,
    CascadeProjectEventSubscriber,
  ],
  exports: [
    ProjectsRepository,
    PROJECT_REPOSITORY_PORT,
    PROJECT_ACCESS_PORT,
    PROJECT_CONTEXT_PORT,
    ProjectPolicyLoader,
    ProjectScopePolicyLoader,
    WorkspaceScopePolicyLoader,
  ],
})
export class ProjectsModule {}
