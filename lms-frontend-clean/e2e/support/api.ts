import { request, type APIRequestContext } from '@playwright/test';

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8081';
export const PASSWORD = 'password';

/** Demo accounts from the backend seeder (DataSeeder). */
export const USERS = {
  admin: 'admin@company.com',
  hrAcme: 'hr@acme.com',
  sarah: 'sarah.johnson@acme.com',
  ravindu: 'ravindu.jayasinghe@acme.com',
  priya: 'priya.karunarathna@acme.com',
  mike: 'mike.perera@acme.com',
  lisa: 'lisa.fernando@globex.com',
} as const;

export interface Session {
  api: APIRequestContext;
  token: string;
  userId: string;
}

/** Signs in straight against the backend. Note: signing an employee in here signs out their browser session. */
export async function apiLogin(email: string, deviceId = `e2e-api-${email}`): Promise<Session> {
  const anon = await request.newContext({ baseURL: API_URL });
  const res = await anon.post('/auth/login', { data: { email, password: PASSWORD, deviceId } });
  if (!res.ok()) throw new Error(`login ${email} failed: ${res.status()} ${await res.text()}`);
  const body = await res.json();
  await anon.dispose();
  const api = await request.newContext({
    baseURL: API_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${body.accessToken}` },
  });
  return { api, token: body.accessToken, userId: body.user.id };
}

export async function anonymous(): Promise<APIRequestContext> {
  return request.newContext({ baseURL: API_URL });
}

export interface QuizOption { id: string; text: string; correct?: boolean }
export interface QuizQuestion { id: string; text: string; type: string; options: QuizOption[] }
export interface Quiz { id: string; title: string; sectionId: number; passingScorePct: number; questions: QuizQuestion[] }

/** The right answers for a quiz, read as an admin. */
export function correctAnswers(quiz: Quiz): Record<string, string[]> {
  return Object.fromEntries(quiz.questions.map((q) => [q.id, q.options.filter((o) => o.correct).map((o) => o.id)]));
}

/** A wrong answer for every question. */
export function wrongAnswers(quiz: Quiz): Record<string, string[]> {
  return Object.fromEntries(quiz.questions.map((q) => [q.id, [q.options.find((o) => !o.correct)!.id]]));
}
