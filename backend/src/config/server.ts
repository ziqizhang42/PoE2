import { BlockList, isIPv4, isIPv6 } from "node:net";

import { z } from "zod";

/**
 * Supports zero or one positional proxy hop. With one hop, direct callers from
 * a loopback or private address can forge `request.ip`, so the backend port
 * must remain private or loopback-only.
 * See `docs/dev.md#development-proxy-and-ports`.
 */
const MAX_TRUST_PROXY_HOPS = 1;

/** Where Vite and Caddy connect from: loopback and the private ranges Docker networks use. */
const PROXY_ADDRESSES = new BlockList();
PROXY_ADDRESSES.addSubnet("127.0.0.0", 8, "ipv4");
PROXY_ADDRESSES.addSubnet("10.0.0.0", 8, "ipv4");
PROXY_ADDRESSES.addSubnet("172.16.0.0", 12, "ipv4");
PROXY_ADDRESSES.addSubnet("192.168.0.0", 16, "ipv4");
PROXY_ADDRESSES.addAddress("::1", "ipv6");
PROXY_ADDRESSES.addSubnet("fc00::", 7, "ipv6");

/**
 * Fastify's `trustProxy` for one hop: trusts only the connecting address, and
 * only from a proxy address. Fastify 5.12.1 dropped numeric hop counts because
 * they trusted whoever opened the socket (GHSA-3m5p-2c4r-xxw2).
 */
export function trustProxyHop(address: string, hop: number): boolean {
  if (hop !== 0) return false;

  const ipv4 = address.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/iu, "");
  if (isIPv4(ipv4)) return PROXY_ADDRESSES.check(ipv4, "ipv4");
  return isIPv6(address) && PROXY_ADDRESSES.check(address, "ipv6");
}

const serverEnvironmentSchema = z.object({
  HOST: z.string().trim().min(1).default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  // Not `z.coerce.number()`: that turns an empty or whitespace-only value into
  // 0, which would silently look like a deliberate "trust nothing" setting.
  TRUST_PROXY_HOPS: z
    .string()
    .trim()
    .regex(/^\d+$/u, "TRUST_PROXY_HOPS must be a whole number of proxy hops")
    .transform(Number)
    .pipe(z.number().int().min(0).max(MAX_TRUST_PROXY_HOPS))
    .default(0),
});

export interface ServerListenConfig {
  readonly host: string;
  readonly port: number;
}

/** Fastify construction options, kept separate from socket binding settings. */
export interface ServerInstanceConfig {
  /** `false` trusts no proxy; `trustProxyHop` trusts one hop from a proxy address. */
  readonly trustProxy: false | typeof trustProxyHop;
}

export interface ServerConfig {
  readonly listen: ServerListenConfig;
  readonly instance: ServerInstanceConfig;
}

export function readServerConfig(
  environment: Readonly<Record<string, string | undefined>>,
): ServerConfig {
  const parsed = serverEnvironmentSchema.parse(environment);

  return {
    listen: {
      host: parsed.HOST,
      port: parsed.PORT,
    },
    instance: {
      trustProxy: parsed.TRUST_PROXY_HOPS === 0 ? false : trustProxyHop,
    },
  };
}
