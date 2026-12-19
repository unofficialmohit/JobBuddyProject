import { z } from 'zod';

const email = z.email('Enter a valid email address').trim().toLowerCase().max(254);

const newPassword = z.string().min(8, 'Use at least 8 characters').max(128);

export const signupSchema = z.object({
  email,
  password: newPassword,
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password').max(128),
    newPassword,
  })
  .refine(v => v.newPassword !== v.currentPassword, {
    path: ['newPassword'],
    message: 'Choose a password different from the current one',
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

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
