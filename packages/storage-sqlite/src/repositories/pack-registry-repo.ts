import { eq } from 'drizzle-orm';
import { Database } from '../db';
import { packRegistry } from '../schema';
import { IPackRegistryStore } from '@project-babel/core';
import { PackManifest } from '@project-babel/core';

export class PackRegistryRepository implements IPackRegistryStore {
  constructor(private db: Database) {}

  async save(manifest: PackManifest): Promise<void> {
    // Upsert so re-registration and version upgrades work
    this.db.insert(packRegistry).values({
      packId: manifest.packId,
      name: manifest.name,
      version: manifest.version,
      manifestJson: JSON.stringify(manifest),
      enabled: 1,
      registeredAt: new Date().toISOString(),
    }).onConflictDoUpdate({
      target: packRegistry.packId,
      set: {
        name: manifest.name,
        version: manifest.version,
        manifestJson: JSON.stringify(manifest),
        registeredAt: new Date().toISOString(),
      },
    }).run();
  }

  async findByPackId(packId: string): Promise<PackManifest | null> {
    const result = this.db.select()
      .from(packRegistry)
      .where(eq(packRegistry.packId, packId))
      .get();
    
    if (!result) return null;
    
    return JSON.parse(result.manifestJson);
  }

  async setEnabled(packId: string, enabled: boolean): Promise<void> {
    this.db.update(packRegistry)
      .set({ enabled: enabled ? 1 : 0 })
      .where(eq(packRegistry.packId, packId))
      .run();
  }

  async listEnabled(): Promise<PackManifest[]> {
    const results = this.db.select()
      .from(packRegistry)
      .all();
    
    return results
      .filter(row => row.enabled === 1)
      .map(row => JSON.parse(row.manifestJson));
  }

  async delete(packId: string): Promise<void> {
    this.db.delete(packRegistry)
      .where(eq(packRegistry.packId, packId))
      .run();
  }
}