import type { RequestHandler, Response } from 'express';

import { getUserId } from '../../middleware/authenticate.js';
import { inviteCodeSchema } from './pairing.schema.js';
import type { PairingService } from './pairing.service.js';

export function createPairingController(service: PairingService) {
  /** Every change answers with the new state, so the app needs no second request. */
  async function sendState(res: Response) {
    res.json({ data: await service.getState(getUserId(res)) });
  }

  const getState: RequestHandler = (_req, res) => sendState(res);

  const createInvite: RequestHandler = async (_req, res) => {
    await service.createInvite(getUserId(res));
    await sendState(res);
  };

  const cancelInvite: RequestHandler = async (_req, res) => {
    await service.cancelInvite(getUserId(res));
    await sendState(res);
  };

  const previewInvite: RequestHandler = async (req, res) => {
    const { code } = inviteCodeSchema.parse(req.body);
    res.json({ data: await service.previewInvite(getUserId(res), code) });
  };

  const joinInvite: RequestHandler = async (req, res) => {
    const { code } = inviteCodeSchema.parse(req.body);
    await service.joinInvite(getUserId(res), code);
    await sendState(res);
  };

  const confirmInvite: RequestHandler = async (req, res) => {
    const { code } = inviteCodeSchema.parse(req.body);
    await service.confirmInvite(getUserId(res), code);
    await sendState(res);
  };

  const leave: RequestHandler = async (_req, res) => {
    await service.leave(getUserId(res));
    await sendState(res);
  };

  return { getState, createInvite, cancelInvite, previewInvite, joinInvite, confirmInvite, leave };
}
