export type LinkRow = {
  code: string;
  state: "waiting" | "joined" | "expired";
  expires_at: string;
  redeemed_at?: string | null | undefined;
};

export function joinToken(hash: string): string | undefined {
  const token = hash.startsWith("#") ? hash.slice(1) : hash;
  return /^[A-Za-z0-9_-]{20,100}$/.test(token) ? token : undefined;
}
