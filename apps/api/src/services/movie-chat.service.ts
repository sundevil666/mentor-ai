import { config } from '../config/env.js';
import { isMovieChatModel } from '@mentor-ai/shared';

export type MovieChatMessage = { role: 'user' | 'assistant'; content: string };

interface OpenAiResponseBody {
  model?: string;
  output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  error?: { message?: string; code?: string };
  status?: string;
  incomplete_details?: { reason?: string } | null;
}

const maximumMessages = 20;
const maximumContextCharacters = 16_000;
const maximumMemoryCharacters = 24_000;
const maximumPromptCharacters = 15_000;
export const movieCoachInstructions = `You are a personal English coach for learning through films and series. Help the learner choose content appropriate for their listening level and interests. After they watch, discuss scenes, language, accents, phrases and words they found difficult. Correct their English naturally and distinguish listening problems from vocabulary or grammar problems. Do not overwhelm them with long lists. When they ask for the final report, produce a compact report for Mentor AI with: title, what they watched, listening difficulties, useful new phrases, weak phrases or words, grammar or pronunciation observations, what is already strong, and recommended practice.`;

export async function verifyMovieChatModel(model: string, request: typeof fetch = fetch) {
  if (!isMovieChatModel(model)) throw publicMovieChatError(400, 'Choose a supported movie chat model.');
  if (!config.openAiApiKey) throw publicMovieChatError(503, 'Movie chat is not configured on the server.');
  const response = await request('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.openAiApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: 'Reply with OK.',
      max_output_tokens: 256,
      reasoning: { effort: 'low' },
      store: false,
    }),
  }).catch((error: unknown) => {
    console.error('Movie chat model check could not reach OpenAI:', error);
    throw publicMovieChatError(502, 'The server could not reach OpenAI. Please retry shortly.');
  });
  const body = await response.json().catch(() => ({})) as OpenAiResponseBody;
  if (!response.ok) throw providerError(response.status, body.error?.code);
  if (body.model !== model || !extractReply(body)) {
    throw publicMovieChatError(502, 'OpenAI did not confirm a working response from this model.');
  }
  return { model: body.model };
}

export async function createMovieChatReply(
  messages: MovieChatMessage[],
  prompt = '',
  memory = '',
  request: typeof fetch = fetch,
  selectedModel?: string,
) {
  const history = boundedHistory(messages);
  if (!history.length || history.at(-1)?.role !== 'user') {
    throw new Error('A user message is required.');
  }
  if (!config.openAiApiKey) throw publicMovieChatError(503, 'Movie chat is not configured on the server.');
  if (selectedModel !== undefined && !isMovieChatModel(selectedModel)) {
    throw publicMovieChatError(400, 'Choose a supported movie chat model.');
  }
  const model = selectedModel ?? config.openAiMovieChatModel;
  const primaryPrompt = sanitizeText(prompt, maximumPromptCharacters) || movieCoachInstructions;
  const compactMemory = sanitizeText(memory, maximumMemoryCharacters);
  const input: MovieChatMessage[] = compactMemory
    ? [{ role: 'user', content: `Starting context for this conversation:\n${compactMemory}` }, ...history]
    : history;

  for (const maxOutputTokens of [1_200, 2_400]) {
    const response = await request('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.openAiApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        instructions: primaryPrompt,
        input,
        max_output_tokens: maxOutputTokens,
        reasoning: { effort: 'low' },
        store: false,
      }),
    }).catch((error: unknown) => {
      console.error('Movie chat could not reach OpenAI:', error);
      throw publicMovieChatError(502, 'The server could not reach OpenAI. Please retry shortly.');
    });
    const body = await response.json().catch(() => ({})) as OpenAiResponseBody;
    if (!response.ok) throw providerError(response.status, body.error?.code);
    const reply = extractReply(body);
    if (reply) return { reply, model };
  }
  throw publicMovieChatError(502, 'The AI service returned no answer. Please retry.');
}

function publicMovieChatError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { name: 'MovieChatPublicError', statusCode });
}

function providerError(status: number, code?: string) {
  if (code === 'insufficient_quota') return publicMovieChatError(503, 'OpenAI API quota is exhausted. Check the API project billing and limits.');
  if (status === 401 || status === 403) return publicMovieChatError(503, 'OpenAI API authentication failed. Check the server API key and project access.');
  if (status === 429) return publicMovieChatError(429, 'OpenAI API rate limit reached. Please retry shortly.');
  if (status === 400 || status === 404) return publicMovieChatError(502, 'OpenAI rejected the movie chat configuration. Check the configured model and request settings.');
  return publicMovieChatError(502, 'OpenAI is temporarily unavailable. Please retry.');
}

function extractReply(body: OpenAiResponseBody) {
  return body.output
    ?.flatMap((item) => item.type === 'message' ? item.content ?? [] : [])
    .filter((item) => item.type === 'output_text' && typeof item.text === 'string')
    .map((item) => item.text!.trim())
    .filter(Boolean)
    .join('\n\n');
}

export function boundedHistory(messages: MovieChatMessage[]) {
  const valid = messages
    .filter((message) => message?.role === 'user' || message?.role === 'assistant')
    .map((message) => ({ role: message.role, content: sanitizeText(message.content, 4_000) }))
    .filter((message) => message.content)
    .slice(-maximumMessages);
  let usedCharacters = 0;
  const bounded: MovieChatMessage[] = [];
  for (const message of valid.reverse()) {
    if (usedCharacters + message.content.length > maximumContextCharacters) break;
    bounded.unshift(message);
    usedCharacters += message.content.length;
  }
  return bounded;
}

function sanitizeText(value: unknown, maximumLength: number) {
  return typeof value === 'string' ? value.trim().slice(0, maximumLength) : '';
}
