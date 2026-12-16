import { type CanActivate, createParamDecorator, type ExecutionContext, Injectable, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { unauthorized } from '../common/errors.js';
import { Sessions } from './sessions.service.js';

export type AuthInfo = { userId: number; sessionId: number };
type AuthedRequest = Request & { auth?: AuthInfo };

/** Пускает только с живым токеном сеанса: «Authorization: Bearer shd_…». */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private sessions: Sessions) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const m = /^Bearer (\S+)$/.exec(String(req.headers.authorization ?? ''));
    const found = m ? await this.sessions.lookup(m[1]!) : null;
    if (!found) unauthorized();
    req.auth = found;
    return true;
  }
}

export const Authed = () => UseGuards(AuthGuard);
export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().auth!);
