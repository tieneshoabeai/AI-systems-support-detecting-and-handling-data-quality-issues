/** USERS — Controller + DTO (Template Simple). */
import { z } from 'zod';
import { Controller, Get, Patch, Delete, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { ZodValidationPipe } from '../../shared/interfaces/pipes/zod-validation.pipe';
import { JwtAuthGuard } from '../../shared/interfaces/guards/jwt-auth.guard';
import {
  CurrentUser,
  CurrentUserPayload,
} from '../../shared/interfaces/decorators/current-user.decorator';
import { ApiZodBody } from '../../shared/interfaces/swagger/api-zod.decorator';
import { UsersService } from './users.service';
import { toUserResponse, type UserResponse } from './user.response';
import { NotFoundError } from '../../shared/domain/errors';

/**
 * G1 — Số điện thoại (E.164-ish): `+` hoặc không, 8–15 chữ số.
 * Ví dụ hợp lệ: `+84901234567`, `0901234567`.
 */
export const PHONE_REGEX = /^\+?[0-9]{8,15}$/;

export const UpdateUserSchema = z.object({
  first_name: z.string().min(1).max(50).trim().optional(),
  last_name: z.string().min(1).max(50).trim().optional(),
  avatar_url: z.string().url('Avatar URL không hợp lệ').optional(),
  phone: z
    .string()
    .trim()
    .max(20)
    .optional()
    .nullable()
    .refine(
      (v) : boolean => v === null || v === undefined || v === '' || PHONE_REGEX.test(v),
      'Số điện thoại không hợp lệ (8-15 chữ số, có thể bắt đầu bằng +)',
    ),
  bio: z
    .string()
    .trim()
    .max(500, 'Giới thiệu tối đa 500 ký tự')
    .optional()
    .nullable(),
});

export type UpdateUserDto = z.infer<typeof UpdateUserSchema>;

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Lấy thông tin tài khoản hiện tại' })
  @ApiResponse({ status: 200, description: 'Thông tin hồ sơ người dùng thành công' })
  async getProfile(@CurrentUser() user: CurrentUserPayload): Promise<UserResponse> {
    const profile = await this.usersService.findById(user.userId);
    if (!profile) {
      throw new NotFoundError('Không tìm thấy tài khoản người dùng');
    }
    return toUserResponse(profile);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Cập nhật thông tin hồ sơ cá nhân' })
  @ApiZodBody(UpdateUserSchema, 'Thông tin cập nhật hồ sơ cá nhân')
  @ApiResponse({ status: 200, description: 'Hồ sơ đã được cập nhật' })
  async updateProfile(
    @CurrentUser() user: CurrentUserPayload,
    @Body(new ZodValidationPipe(UpdateUserSchema)) dto: UpdateUserDto,
  ): Promise<UserResponse> {
    const updated = await this.usersService.updateProfile(user.userId, dto);
    return toUserResponse(updated);
  }

  @Delete('me')
  @ApiOperation({ summary: 'Xóa mềm tài khoản người dùng (Soft Delete)' })
  @ApiResponse({ status: 200, description: 'Tài khoản đã được xóa mềm thành công' })
  async deleteAccount(@CurrentUser() user: CurrentUserPayload): Promise<{ message: string; }> {
    await this.usersService.softDeleteUser(user.userId);
    return { message: 'Tài khoản đã được xóa mềm thành công' };
  }
}
