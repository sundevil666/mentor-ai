import { requestMovieChatReply } from './api-client.js';
import { mentorDb } from './indexed-db.js';
import { defaultMovieCoachPrompt, maximumMovieChatUserMemoryCharacters, maximumMovieCoachPromptCharacters } from './movie-chat-memory.js';

export interface LocalMovieChatMessage {
  id: string;
  chatId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface LocalMovieChat {
  id: string;
  createdAt: string;
  title?: string;
}

const maximumLocalMessages = 300;
const legacyChatId = 'movie-chat:legacy';
const userMemoryStorageKey = 'mentor-ai:movie-chat-user-memory:v1';
const coachPromptStorageKey = 'mentor-ai:movie-chat-coach-prompt:v1';

export function loadMovieCoachPrompt() {
  return localStorage.getItem(coachPromptStorageKey)?.trim() || defaultMovieCoachPrompt;
}

export function saveMovieCoachPrompt(prompt: string) {
  const normalizedPrompt = prompt.trim().slice(0, maximumMovieCoachPromptCharacters);
  localStorage.setItem(coachPromptStorageKey, normalizedPrompt || defaultMovieCoachPrompt);
}

export function loadMovieChatUserMemory() {
  return localStorage.getItem(userMemoryStorageKey) ?? '';
}

export function saveMovieChatUserMemory(memory: string) {
  localStorage.setItem(userMemoryStorageKey, memory.trim().slice(0, maximumMovieChatUserMemoryCharacters));
}

export async function loadMovieChats(): Promise<LocalMovieChat[]> {
  const db = await mentorDb;
  const transaction = db.transaction(['movie-chats', 'movie-chat-messages'], 'readwrite');
  const chats = await transaction.objectStore('movie-chats').getAll() as LocalMovieChat[];
  if (!chats.length) {
    const messages = await transaction.objectStore('movie-chat-messages').getAll() as LocalMovieChatMessage[];
    const firstMessage = [...messages].sort((left, right) => left.createdAt.localeCompare(right.createdAt))[0];
    const chat: LocalMovieChat = {
      id: firstMessage ? legacyChatId : `movie-chat:${crypto.randomUUID()}`,
      createdAt: firstMessage?.createdAt ?? new Date().toISOString(),
      title: [...messages].sort((left, right) => left.createdAt.localeCompare(right.createdAt)).find((message) => message.role === 'user')?.content.slice(0, 48),
    };
    await transaction.objectStore('movie-chats').put(chat);
    for (const message of messages) {
      await transaction.objectStore('movie-chat-messages').put({ ...message, chatId: chat.id });
    }
    chats.push(chat);
  }
  await transaction.done;
  return chats.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function createMovieChat(): Promise<LocalMovieChat> {
  const chat = { id: `movie-chat:${crypto.randomUUID()}`, createdAt: new Date().toISOString() };
  await (await mentorDb).put('movie-chats', chat);
  return chat;
}

export async function loadMovieChatMessages(chatId: string) {
  const messages = await (await mentorDb).getAll('movie-chat-messages') as LocalMovieChatMessage[];
  return messages.filter((message) => message.chatId === chatId).sort((left, right) => left.createdAt.localeCompare(right.createdAt));
}

export async function appendMovieChatMessage(chatId: string, role: LocalMovieChatMessage['role'], content: string) {
  const message: LocalMovieChatMessage = {
    id: `movie-chat:${crypto.randomUUID()}`,
    chatId,
    role,
    content: content.trim().slice(0, 4_000),
    createdAt: new Date().toISOString(),
  };
  await (await mentorDb).put('movie-chat-messages', message);
  if (role === 'user') {
    const db = await mentorDb;
    const chat = await db.get('movie-chats', chatId) as LocalMovieChat | undefined;
    if (chat && !chat.title) await db.put('movie-chats', { ...chat, title: message.content.slice(0, 48) });
  }
  await pruneMovieChatMessages(chatId);
  return message;
}

export async function sendMovieChatMessage(messages: LocalMovieChatMessage[], prompt: string, memory: string, model: string) {
  return requestMovieChatReply(messages.map(({ role, content }) => ({ role, content })), prompt, memory, model);
}

async function pruneMovieChatMessages(chatId: string) {
  const messages = await loadMovieChatMessages(chatId);
  for (const message of messages.slice(0, Math.max(0, messages.length - maximumLocalMessages))) {
    await (await mentorDb).delete('movie-chat-messages', message.id);
  }
}
