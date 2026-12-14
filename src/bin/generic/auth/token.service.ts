import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrincipalType } from './enum/principal-type.enum';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  userType?: string;
  principalType: PrincipalType;
  employeeId?: string;
  adminUserId?: string;
  organizationId?: string;
  /** The sign-in on a device this token belongs to. */
  sessionId?: string;
}

export interface RefreshTokenPayload {
  sub: string;
  email: string;
  principalType: PrincipalType;
  sessionId?: string;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * @Responsibility: dedicated service for generating an access token
   *
   * @param payload
   * @returns {Promise<string>}
   */
  async generateAccessToken(payload: AccessTokenPayload): Promise<string> {
    const expiresIn = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m';
    return this.jwtService.signAsync(payload, {
      secret: this.configService.get<string>('JWT_ACCESS_SECRET'),
      expiresIn,
    } as object);
  }

  /**
   * @Responsibility: dedicated service for generating a token pair (access + refresh)
   *
   * @param payload
   * @returns {Promise<TokenPair>}
   */
  async generateTokenPair(payload: AccessTokenPayload): Promise<TokenPair> {
    const [accessToken, refreshToken] = await Promise.all([
      this.generateAccessToken(payload),
      this.generateRefreshToken(
        payload?.sub,
        payload?.principalType,
        payload?.email,
        payload?.sessionId,
      ),
    ]);

    return { accessToken, refreshToken };
  }

  /**
   * @Responsibility: dedicated service for generating a refresh token
   *
   * @param userId
   * @param principalType
   * @returns {Promise<string>}
   */
  async generateRefreshToken(
    userId: string,
    principalType: PrincipalType,
    email: string,
    sessionId?: string,
  ): Promise<string> {
    const expiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d';
    return this.jwtService.signAsync(
      { sub: userId, principalType, email, sessionId },
      {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
        expiresIn,
      } as object,
    );
  }

  /**
   * @Responsibility: dedicated service for verifying a refresh token
   *
   * @param token
   * @returns {Promise<RefreshTokenPayload>}
   */
  async verifyRefreshToken(token: string): Promise<RefreshTokenPayload> {
    return this.jwtService.verifyAsync<RefreshTokenPayload>(token, {
      secret: this.configService.get<string>('JWT_REFRESH_SECRET'),
    });
  }
}
