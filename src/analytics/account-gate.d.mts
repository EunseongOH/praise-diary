export function createAccountGate<T>(send: (event: T) => void, limit?: number): { push(event: T): void; decide(allowed: unknown): void };
