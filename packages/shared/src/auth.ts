import { z } from 'zod';

const email = z.email('Enter a valid email address').trim().toLowerCase().max(254);

export const signupSchema = z.object({
  email,
  password: z.string().min(8, 'Use at least 8 characters').max(128),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const refreshSchema = z.object({
  refreshToken: z.string().min(20),
});
export type RefreshInput = z.infer<typeof refreshSchema>;

export type AuthTokens = {
  accessToken: string;
  accessTokenExpiresIn: number; // seconds
  refreshToken: string;
};

export type PublicUser = {
  id: string;
  email: string;
  createdAt: string;
};

export type AuthResponse = { user: PublicUser; tokens: AuthTokens };
