import bcrypt from 'bcryptjs';

// cost 10 ≈ 170 ms on a mid-range phone (pure JS, works inside nodejs-mobile)
const COST = 10;

// compared against when the email doesn't exist, so login timing doesn't reveal registered emails
const DUMMY_HASH = bcrypt.hashSync('jobbuddy-timing-equalizer', COST);

export const hashPassword = (plain: string) => bcrypt.hash(plain, COST);

export async function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  const ok = await bcrypt.compare(plain, hash ?? DUMMY_HASH);
  return ok && !!hash;
}
