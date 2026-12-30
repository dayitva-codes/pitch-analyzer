// Sends one request, written in py/pitch/judge.py, to Anthropic with the user's own key.
import Anthropic from '@anthropic-ai/sdk';

let client, used;
export async function send(request, apiKey) {
  if (used !== apiKey) { client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true }); used = apiKey; }
  try { const r = await client.beta.messages.create(JSON.parse(request)); return JSON.stringify({ stop: r.stop_reason, text: r.content.find((b) => b.type === 'text')?.text ?? '' }); } catch (e) { throw new Error(explain(e)); }
}
function explain(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'That key was not accepted. Check it and try again.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'This key does not have access to the scoring model.';
  if (e instanceof Anthropic.RateLimitError) return 'Rate limit reached. Wait a minute and try again.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach Anthropic. Check that you are online.';
  return e.message;
}
