import { OAuth2Client } from 'google-auth-library'
import { random } from './database.js'

export function googleProvider({ clientId, clientSecret, origin }) {
  if (!clientId || !clientSecret) return null
  const client = new OAuth2Client({
    clientId,
    clientSecret,
    redirectUri: origin + '/auth/google/callback',
  })
  return {
    async start() {
      const { codeVerifier, codeChallenge } =
        await client.generateCodeVerifierAsync()
      const state = random(),
        nonce = random()
      const url = client.generateAuthUrl({
        scope: ['openid', 'profile'],
        prompt: 'select_account',
        access_type: 'online',
        state,
        nonce,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
      })
      return { url, state, nonce, verifier: codeVerifier }
    },
    async finish(code, pending) {
      const { tokens } = await client.getToken({
        code,
        codeVerifier: pending.verifier,
      })
      if (!tokens.id_token) throw Error('Missing ID token')
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: clientId,
      })
      const payload = ticket.getPayload()
      if (!payload?.sub || payload.nonce !== pending.nonce)
        throw Error('Invalid sign-in response')
      return { subject: payload.sub, name: payload.name || 'Atlas' }
    },
  }
}
