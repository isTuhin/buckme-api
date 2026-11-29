import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { serializeUser } from '../auth/auth.service';
import { CurrentUser } from '../auth/current-user.decorator';
import { UpdateProfileDto } from '../auth/dto/auth.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../auth/auth-user';

const AVATAR_MAX_BYTES = 512 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

@Controller()
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return serializeUser(user);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me')
  async updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { displayName: dto.displayName },
    });
    return serializeUser(updated);
  }

  @UseGuards(JwtAuthGuard)
  @Post('me/avatar')
  @UseInterceptors(
    FileInterceptor('avatar', {
      storage: memoryStorage(),
      limits: { fileSize: AVATAR_MAX_BYTES },
    }),
  )
  async uploadAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('avatar file required');
    }
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new BadRequestException('avatar must be jpeg, png, or webp');
    }
    if (file.size > AVATAR_MAX_BYTES) {
      throw new BadRequestException('avatar must be 512KB or smaller');
    }

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        avatarBytes: new Uint8Array(file.buffer),
        avatarMime: file.mimetype,
      },
    });
    return serializeUser(updated);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('me/avatar')
  async deleteAvatar(@CurrentUser() user: AuthUser) {
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { avatarBytes: null, avatarMime: null },
    });
    return serializeUser(updated);
  }

  @Get('avatars/:userId')
  async getAvatar(@Param('userId') userId: string, @Res() res: Response) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { avatarBytes: true, avatarMime: true },
    });
    if (!user?.avatarBytes || !user.avatarMime) {
      res.status(404).json({ message: 'Avatar not found' });
      return;
    }
    res.setHeader('Content-Type', user.avatarMime);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(Buffer.from(user.avatarBytes));
  }
}
