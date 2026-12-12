/** The memory feature's composition root (PRD F6). */
import { HttpClient } from '@/shared/data/HttpClient';

import { MemoryService } from './application/MemoryService';
import { MemoryGatewayImpl } from './data/MemoryGatewayImpl';
import { MemoryGateway } from './domain/ports';

export interface MemoryModule {
  service: MemoryService;
}

export interface MemoryModuleDeps {
  gateway: MemoryGateway;
}

export function createMemoryModule({ gateway }: MemoryModuleDeps): MemoryModule {
  return { service: new MemoryService(gateway) };
}

export function createMemoryAdapters(infra: { http: HttpClient; deviceId: () => string }): MemoryModuleDeps {
  return { gateway: new MemoryGatewayImpl(infra.http, infra.deviceId) };
}
