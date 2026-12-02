// HTTP handlers for "Share my result" links (JWT, see services/share.service.ts).
import type { Request, Response } from 'express';
import type { Env } from '../config/env.ts';
import { currentUserId } from '../middleware/auth.ts';
import { createShareLink, readShareLink } from '../services/share.service.ts';
import { requireObjectId } from '../utils/validate.ts';

export function shareController(env: Env) {
  return {
    /** POST /api/campaigns/:id/share (signed in): a link for a finished journey. */
    async create(req: Request, res: Response) {
      const { token, expiresAt } = await createShareLink(requireObjectId(req.params.id), currentUserId(res), env.shareTokenSecret);
      res.status(201).json({ token, path: `/share/${token}`, expiresAt });
    },

    /** GET /api/share/:token (public): checks the signature and expiry; no database lookup. */
    read(req: Request, res: Response) {
      res.set('Cache-Control', 'no-store');
      res.json({ share: readShareLink(req.params.token, env.shareTokenSecret) });
    },
  };
}
