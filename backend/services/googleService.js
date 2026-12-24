const { OAuth2Client } = require('google-auth-library');

const client = new OAuth2Client();

const isConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID);

/** Checks a "Sign in with Google" token (signature, audience, expiry) and returns who it is. */
async function verify(credential) {
  const ticket = await client.verifyIdToken({ idToken: credential, audience: process.env.GOOGLE_CLIENT_ID });
  const { sub, email, email_verified: emailVerified, name } = ticket.getPayload();
  return { googleId: sub, email, emailVerified, name };
}

module.exports = { isConfigured, verify };
