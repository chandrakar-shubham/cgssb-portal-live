import { auth } from '../firebase/config';
import {
  createTrustedScoringClient,
  type TrustedScoringClientOptions,
} from '../services/trustedScoringClient';
import {
  isTrustedScoringFeatureEnabled,
  type TrustedScoringIdentity,
  type TrustedScoringRuntimeConfig,
} from './trustedScoringFeatureGate';

/**
 * Creates the browser transport for the trusted-scoring Worker.
 *
 * A Firebase token is fetched at request time (not cached at construction),
 * and the Firebase principal must still match the student identity that
 * opened the exam. This prevents a stale client from submitting after logout
 * or an account switch in another tab.
 */
export function createAuthenticatedTrustedScoringClient(
  config: TrustedScoringRuntimeConfig,
  identity: TrustedScoringIdentity | null | undefined,
  options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {},
) {
  if (!isTrustedScoringFeatureEnabled(config, identity)) {
    throw new Error('Trusted scoring is not enabled for an eligible authenticated student.');
  }

  const expectedUid = identity!.uid!;
  const clientOptions: TrustedScoringClientOptions = {
    baseUrl: config.workerUrl!,
    getIdToken: async () => {
      const currentUser = auth.currentUser;
      if (!currentUser || currentUser.isAnonymous || currentUser.uid !== expectedUid) {
        throw new Error('The authenticated student changed. Sign in again before continuing.');
      }
      return currentUser.getIdToken();
    },
    ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}),
  };

  return createTrustedScoringClient(clientOptions);
}
