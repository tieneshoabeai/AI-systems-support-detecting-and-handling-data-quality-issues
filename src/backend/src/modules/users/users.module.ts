import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UserSchema } from './user.schema';
import { UserSessionSchema } from './user-session.schema';
import { UsersController } from './users.controller';
import { AdminUsersController } from './admin-users.controller';
import { UsersRepository } from './users.repository';
import { USER_REPOSITORY_PORT } from './users.types';
import { UsersService } from './users.service';
import { UserAccessRevocationService } from './user-access-revocation.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: 'User', schema: UserSchema },
      { name: 'UserSession', schema: UserSessionSchema },
    ]),
  ],
  controllers: [UsersController, AdminUsersController],
  providers: [
    UsersService,
    UserAccessRevocationService,
    UsersRepository,
    { provide: USER_REPOSITORY_PORT, useExisting: UsersRepository },
  ],
  exports: [UsersRepository, USER_REPOSITORY_PORT, MongooseModule],
})
export class UsersModule {}
