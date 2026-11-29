import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IssueReportSchema } from './issue-report.schema';
import { IssuesRepository } from './issues.repository';
import { ISSUE_REPORT_REPOSITORY_PORT } from './issues.types';
import { IssuesController } from './issues.controller';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { IssuesService } from './issues.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: 'IssueReport', schema: IssueReportSchema }]),
    NotificationsModule,
    UsersModule,
  ],
  controllers: [IssuesController],
  providers: [
    IssuesRepository,
    { provide: ISSUE_REPORT_REPOSITORY_PORT, useExisting: IssuesRepository },
    IssuesService,
  ],
  exports: [IssuesRepository, ISSUE_REPORT_REPOSITORY_PORT],
})
export class IssuesModule {}
