import { MongoClient, MongoServerError } from 'mongodb';
import type { Credentials } from './config.ts';

export interface ClientOptions {
  port: number;
  credentials?: Credentials;
  /** true: talk to this one node even before the replica set exists (provisioning). */
  direct?: boolean;
  serverSelectionTimeoutMS?: number;
}

/** Loopback only (TB-3). Credentials go in options, never in a URI that could be logged. */
export function createMongoClient(o: ClientOptions): MongoClient {
  return new MongoClient(`mongodb://127.0.0.1:${String(o.port)}/`, {
    appName: 'cafe-erp-store-node',
    serverSelectionTimeoutMS: o.serverSelectionTimeoutMS ?? 2000,
    ...(o.direct === true ? { directConnection: true } : { replicaSet: 'rs0' }),
    ...(o.credentials === undefined
      ? {}
      : {
          auth: { username: o.credentials.username, password: o.credentials.password },
          authSource: 'admin',
        }),
  });
}

/** Authentication or authorization failure: a configuration problem, not an outage. */
export function isAuthError(e: unknown): boolean {
  return e instanceof MongoServerError && (e.code === 18 || e.code === 13);
}
