// Standard API text prices in USD per 1 million tokens, checked 2026-12-12.
// https://developers.openai.com/api/docs/pricing
export const movieChatModels = [
  { id: 'gpt-6-luna', inputPrice: 0.10, outputPrice: 0.50 },
  { id: 'gpt-5.4-mini', inputPrice: 0.75, outputPrice: 4.50 },
  { id: 'gpt-5.4', inputPrice: 2.50, outputPrice: 15.00 },
  { id: 'gpt-5.5', inputPrice: 5.00, outputPrice: 30.00 },
] as const;

export const defaultMovieChatModel = 'gpt-5.4-mini';

export function isMovieChatModel(value: unknown): value is (typeof movieChatModels)[number]['id'] {
  return typeof value === 'string' && movieChatModels.some((model) => model.id === value);
}
