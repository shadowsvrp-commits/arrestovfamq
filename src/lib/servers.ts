export const SERVERS = [
  'New York', 'Detroit', 'Chicago', 'San Francisco', 'Atlanta', 'San Diego',
  'Los Angeles', 'Miami', 'Las Vegas', 'Washington', 'Dallas', 'Boston',
  'Houston', 'Seattle', 'Phoenix', 'Denver', 'Portland', 'Orlando', 'Memphis', 'Другой',
] as const;
export type Server = (typeof SERVERS)[number];

export function isServer(x: unknown): x is Server {
  return typeof x === 'string' && (SERVERS as readonly string[]).includes(x);
}
