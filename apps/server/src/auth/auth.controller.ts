import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ctxOf } from '../common/client.js';
import { AuthService } from './auth.service.js';
import { Authed, Me, type AuthInfo } from './auth.guard.js';
import { Passkeys } from './passkeys.service.js';
import { Sessions } from './sessions.service.js';
import { z } from 'zod';
import { parse } from '../common/validate.js';

@Controller('auth')
export class AuthController {
  constructor(
    private auth: AuthService,
    private passkeys: Passkeys,
    private sessions: Sessions,
  ) {}

  @Post('register') @HttpCode(200)
  register(@Body() body: unknown, @Req() req: Request) {
    return this.auth.registerStart(body, ctxOf(req));
  }

  @Post('register/verify') @HttpCode(200)
  registerVerify(@Body() body: unknown, @Req() req: Request) {
    return this.auth.registerVerify(body, ctxOf(req));
  }

  @Post('code/resend') @HttpCode(200)
  resend(@Body() body: unknown) {
    return this.auth.resend(body);
  }

  @Post('login') @HttpCode(200)
  login(@Body() body: unknown, @Req() req: Request) {
    return this.auth.login(body, ctxOf(req));
  }

  @Post('login/mfa') @HttpCode(200)
  loginMfa(@Body() body: unknown, @Req() req: Request) {
    return this.auth.loginMfa(body, ctxOf(req));
  }

  @Post('login/device') @HttpCode(200)
  loginDevice(@Body() body: unknown, @Req() req: Request) {
    return this.auth.loginDevice(body, ctxOf(req));
  }

  @Post('passkey/options') @HttpCode(200)
  passkeyOptions(@Req() req: Request) {
    return this.passkeys.loginOptions(ctxOf(req));
  }

  @Post('passkey/verify') @HttpCode(200)
  async passkeyVerify(@Body() body: unknown, @Req() req: Request) {
    const ctx = ctxOf(req);
    const userId = await this.passkeys.login(body);
    const device = parse(z.object({ deviceToken: z.string().max(100).optional() }).loose(), body).deviceToken;
    // Ключ доступа сам по себе — сильный вход: второй фактор и код устройства не нужны
    return this.auth.finish(userId, ctx, await this.sessions.trustedDevice(userId, device), { passkey: true });
  }

  @Post('reset') @HttpCode(200)
  reset(@Body() body: unknown, @Req() req: Request) {
    return this.auth.resetStart(body, ctxOf(req));
  }

  @Post('reset/verify') @HttpCode(200)
  resetVerify(@Body() body: unknown, @Req() req: Request) {
    return this.auth.resetVerify(body, ctxOf(req));
  }

  @Post('logout') @HttpCode(200) @Authed()
  logout(@Me() me: AuthInfo, @Req() req: Request) {
    return this.auth.logout(me.sessionId, me.userId, ctxOf(req));
  }
}
