import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as jwt from 'jsonwebtoken';
import { AuditService } from '../audit/audit.service';
import { CLOUD_IDENTITY_PROVIDER } from '../cloud/cloud.constants';
import type { CloudIdentityProvider } from '../cloud/interfaces/cloud-identity.interface';
import type { AppConfig } from '../config/env.config';
import { PrismaService } from '../prisma/prisma.service';
import type { LoginDto } from './auth.dto';
import { verifyPassword } from './password.util';

export interface AuthTokenPayload {
  sub: string;
  username: string;
  email: string;
  role: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService<AppConfig, true>,
    private readonly auditService: AuditService,
    @Inject(CLOUD_IDENTITY_PROVIDER)
    private readonly identityProvider: CloudIdentityProvider,
  ) {}

  private async resolveActorArn(): Promise<string> {
    try {
      const id = await this.identityProvider.getCallerIdentity();
      return id.arnOrResourceId;
    } catch {
      return 'unresolved-identity';
    }
  }

  signToken(payload: AuthTokenPayload): string {
    const secret = this.configService.get('jwtSecret', { infer: true });
    return jwt.sign(payload, secret, { expiresIn: '12h' });
  }

  verifyToken(token: string): AuthTokenPayload {
    const secret = this.configService.get('jwtSecret', { infer: true });
    try {
      return jwt.verify(token, secret) as AuthTokenPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired auth token');
    }
  }

  async login(dto: LoginDto) {
    const normalizedUsername = dto.username.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { username: normalizedUsername },
    });

    if (!user || !verifyPassword(dto.password, user.passwordHash)) {
      throw new UnauthorizedException('Invalid username or password');
    }

    const actor = await this.resolveActorArn();
    await this.auditService.record({
      action: 'USER_LOGGED_IN',
      resourceType: 'User',
      resourceId: user.id,
      actorIdentity: actor,
      metadata: { username: user.username, role: user.role },
    });

    const payload: AuthTokenPayload = {
      sub: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
    };

    return {
      accessToken: this.signToken(payload),
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
      },
    };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, email: true, role: true, createdAt: true },
    });
    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }
    return user;
  }
}
