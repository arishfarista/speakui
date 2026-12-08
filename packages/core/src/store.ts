import {
  getAtPointer,
  normalizeJsonPointer,
  pathsOverlap,
  setAtPointer,
  type DataObject,
} from './jsonPointer.js';
import {
  DEFAULT_CATALOG_ID,
  type A2UIError,
  type AgentToRendererMessage,
  type ComponentNode,
} from './schemas.js';

export type StoreListener = () => void;

export interface SurfaceState {
  readonly surfaceId: string;
  readonly catalogId: string;
  readonly sendDataModel: boolean;
  readonly components: ReadonlyMap<string, ComponentNode>;
  readonly dataModel: DataObject;
  readonly errors: readonly A2UIError[];
}

export interface StoreSnapshot {
  readonly surfaces: ReadonlyMap<string, SurfaceState>;
  readonly globalErrors: readonly A2UIError[];
}

interface PathSubscription {
  readonly path: string;
  readonly listener: StoreListener;
}

/**
 * Reactive multi-surface store supporting granular JSON Pointer path subscriptions
 * compatible with React's `useSyncExternalStore`.
 */
export class SurfaceStore {
  private surfaces: Map<string, SurfaceState> = new Map();
  private globalErrors: readonly A2UIError[] = [];
  private snapshot: StoreSnapshot = {
    surfaces: this.surfaces,
    globalErrors: this.globalErrors,
  };

  private readonly globalListeners = new Set<StoreListener>();
  private readonly surfaceListeners = new Map<string, Set<StoreListener>>();
  private readonly pathListeners = new Map<string, Set<PathSubscription>>();

  /**
   * Returns a stable snapshot of all surfaces and global errors.
   */
  public getSnapshot(): StoreSnapshot {
    return this.snapshot;
  }

  /**
   * Returns the state of a specific surface, or undefined if absent.
   */
  public getSurface(surfaceId: string): SurfaceState | undefined {
    return this.surfaces.get(surfaceId);
  }

  /**
   * Returns all active surfaces keyed by `surfaceId`.
   */
  public getSurfaces(): ReadonlyMap<string, SurfaceState> {
    return this.surfaces;
  }

  /**
   * Reads a data value at a JSON Pointer path on a surface (used as `useSyncExternalStore` snapshot).
   */
  public getDataAtPath(surfaceId: string, path: string): unknown {
    const surface = this.surfaces.get(surfaceId);
    if (!surface) {
      return undefined;
    }
    return getAtPointer(surface.dataModel, path);
  }

  /**
   * Performs a local two-way data update on a surface and notifies only overlapping path subscribers.
   */
  public setDataAtPath(surfaceId: string, path: string, value: unknown): boolean {
    const surface = this.surfaces.get(surfaceId);
    if (!surface) {
      return false;
    }

    const result = setAtPointer(surface.dataModel, path, value, {
      deleteOnNull: false,
    });
    if (!result.ok) {
      this.recordSurfaceError(surfaceId, {
        code: 'VALIDATION_FAILED',
        surfaceId,
        path,
        message: result.error,
      });
      return false;
    }
    if (!result.changed) {
      return true;
    }

    const nextSurface: SurfaceState = {
      ...surface,
      dataModel: result.nextRoot,
    };
    this.commitSurfaceUpdate(surfaceId, nextSurface);
    this.notifyPathListeners(surfaceId, normalizeJsonPointer(path));
    this.notifySurfaceListeners(surfaceId);
    this.notifyGlobalListeners();
    return true;
  }

  /**
   * Subscribes to any store-level change (surfaces created, updated, or deleted).
   */
  public subscribe(listener: StoreListener): () => void {
    this.globalListeners.add(listener);
    return () => {
      this.globalListeners.delete(listener);
    };
  }

  /**
   * Subscribes to changes on a specific `surfaceId`.
   */
  public subscribeSurface(surfaceId: string, listener: StoreListener): () => void {
    let listeners = this.surfaceListeners.get(surfaceId);
    if (!listeners) {
      listeners = new Set();
      this.surfaceListeners.set(surfaceId, listeners);
    }
    listeners.add(listener);
    return () => {
      const current = this.surfaceListeners.get(surfaceId);
      if (!current) {
        return;
      }
      current.delete(listener);
      if (current.size === 0) {
        this.surfaceListeners.delete(surfaceId);
      }
    };
  }

  /**
   * Subscribes to changes overlapping a specific JSON Pointer path on a surface.
   */
  public subscribePath(surfaceId: string, path: string, listener: StoreListener): () => void {
    const normalized = normalizeJsonPointer(path);
    const entry: PathSubscription = { path: normalized, listener };
    let subs = this.pathListeners.get(surfaceId);
    if (!subs) {
      subs = new Set();
      this.pathListeners.set(surfaceId, subs);
    }
    subs.add(entry);
    return () => {
      const current = this.pathListeners.get(surfaceId);
      if (!current) {
        return;
      }
      current.delete(entry);
      if (current.size === 0) {
        this.pathListeners.delete(surfaceId);
      }
    };
  }

  /**
   * Applies a validated A2UI v1.0 `agent_to_renderer` message to the store without throwing.
   */
  public applyAgentMessage(message: AgentToRendererMessage): readonly A2UIError[] {
    if ('createSurface' in message) {
      return this.applyCreateSurface(message.createSurface);
    }
    if ('updateComponents' in message) {
      return this.applyUpdateComponents(message.updateComponents);
    }
    if ('updateDataModel' in message) {
      return this.applyUpdateDataModel(message.updateDataModel);
    }
    return this.applyDeleteSurface(message.deleteSurface);
  }

  /**
   * Records an error on a surface (or globally if surfaceId is absent/unknown).
   */
  public recordError(error: A2UIError): void {
    if (error.surfaceId !== undefined && this.surfaces.has(error.surfaceId)) {
      this.recordSurfaceError(error.surfaceId, error);
      this.notifySurfaceListeners(error.surfaceId);
      this.notifyGlobalListeners();
      return;
    }
    this.globalErrors = [...this.globalErrors, error];
    this.snapshot = {
      surfaces: this.surfaces,
      globalErrors: this.globalErrors,
    };
    this.notifyGlobalListeners();
  }

  /**
   * Restores a previously captured StoreSnapshot (for deterministic timeline scrubbing),
   * notifying only affected surface and path subscribers.
   */
  public restoreSnapshot(nextSnapshot: StoreSnapshot): void {
    const prevSurfaces = this.surfaces;
    const nextSurfaces = new Map(nextSnapshot.surfaces);
    this.surfaces = nextSurfaces;
    this.globalErrors = [...nextSnapshot.globalErrors];
    this.snapshot = {
      surfaces: this.surfaces,
      globalErrors: this.globalErrors,
    };

    const touchedSurfaces = new Set<string>([...prevSurfaces.keys(), ...nextSurfaces.keys()]);

    for (const surfaceId of touchedSurfaces) {
      const prev = prevSurfaces.get(surfaceId);
      const next = nextSurfaces.get(surfaceId);
      if (prev === next) {
        continue;
      }

      const subs = this.pathListeners.get(surfaceId);
      if (subs) {
        for (const sub of Array.from(subs)) {
          const prevVal = prev ? getAtPointer(prev.dataModel, sub.path) : undefined;
          const nextVal = next ? getAtPointer(next.dataModel, sub.path) : undefined;
          if (!Object.is(prevVal, nextVal)) {
            sub.listener();
          }
        }
      }
      this.notifySurfaceListeners(surfaceId);
    }

    this.notifyGlobalListeners();
  }

  private applyCreateSurface(
    payload: Extract<AgentToRendererMessage, { createSurface: unknown }>['createSurface'],
  ): readonly A2UIError[] {
    const { surfaceId } = payload;
    if (this.surfaces.has(surfaceId)) {
      const err: A2UIError = {
        code: 'SURFACE_ALREADY_EXISTS',
        surfaceId,
        path: '/createSurface/surfaceId',
        message: `Surface "${surfaceId}" already exists`,
      };
      this.recordError(err);
      return [err];
    }

    const components = new Map<string, ComponentNode>();
    if (payload.components) {
      for (const node of payload.components) {
        components.set(node.id, node);
      }
    }

    const nextSurface: SurfaceState = {
      surfaceId,
      catalogId: payload.catalogId ?? DEFAULT_CATALOG_ID,
      sendDataModel: payload.sendDataModel ?? false,
      components,
      dataModel: payload.dataModel ? { ...payload.dataModel } : {},
      errors: [],
    };

    this.commitSurfaceUpdate(surfaceId, nextSurface);
    if (payload.dataModel !== undefined) {
      this.notifyPathListeners(surfaceId, '/');
    }
    this.notifySurfaceListeners(surfaceId);
    this.notifyGlobalListeners();
    return [];
  }

  private applyUpdateComponents(
    payload: Extract<AgentToRendererMessage, { updateComponents: unknown }>['updateComponents'],
  ): readonly A2UIError[] {
    const { surfaceId, components } = payload;
    const existing = this.surfaces.get(surfaceId);
    if (!existing) {
      const err: A2UIError = {
        code: 'SURFACE_NOT_FOUND',
        surfaceId,
        path: '/updateComponents/surfaceId',
        message: `Cannot update components on unknown surface "${surfaceId}"`,
      };
      this.recordError(err);
      return [err];
    }

    const nextComponents = new Map(existing.components);
    for (const node of components) {
      nextComponents.set(node.id, node);
    }

    this.commitSurfaceUpdate(surfaceId, {
      ...existing,
      components: nextComponents,
    });
    this.notifySurfaceListeners(surfaceId);
    this.notifyGlobalListeners();
    return [];
  }

  private applyUpdateDataModel(
    payload: Extract<AgentToRendererMessage, { updateDataModel: unknown }>['updateDataModel'],
  ): readonly A2UIError[] {
    const { surfaceId, value } = payload;
    const targetPath = normalizeJsonPointer(payload.path ?? '/');
    const existing = this.surfaces.get(surfaceId);
    if (!existing) {
      const err: A2UIError = {
        code: 'SURFACE_NOT_FOUND',
        surfaceId,
        path: '/updateDataModel/surfaceId',
        message: `Cannot update data model on unknown surface "${surfaceId}"`,
      };
      this.recordError(err);
      return [err];
    }

    const result = setAtPointer(existing.dataModel, targetPath, value, {
      deleteOnNull: true,
    });
    if (!result.ok) {
      const err: A2UIError = {
        code: 'VALIDATION_FAILED',
        surfaceId,
        path: targetPath,
        message: result.error,
      };
      this.recordError(err);
      return [err];
    }

    if (result.changed) {
      this.commitSurfaceUpdate(surfaceId, {
        ...existing,
        dataModel: result.nextRoot,
      });
      this.notifyPathListeners(surfaceId, targetPath);
      this.notifySurfaceListeners(surfaceId);
      this.notifyGlobalListeners();
    }
    return [];
  }

  private applyDeleteSurface(
    payload: Extract<AgentToRendererMessage, { deleteSurface: unknown }>['deleteSurface'],
  ): readonly A2UIError[] {
    const { surfaceId } = payload;
    if (!this.surfaces.has(surfaceId)) {
      const err: A2UIError = {
        code: 'SURFACE_NOT_FOUND',
        surfaceId,
        path: '/deleteSurface/surfaceId',
        message: `Cannot delete unknown surface "${surfaceId}"`,
      };
      this.recordError(err);
      return [err];
    }

    const nextSurfaces = new Map(this.surfaces);
    nextSurfaces.delete(surfaceId);
    this.surfaces = nextSurfaces;
    this.snapshot = {
      surfaces: this.surfaces,
      globalErrors: this.globalErrors,
    };
    this.notifyPathListeners(surfaceId, '/');
    this.notifySurfaceListeners(surfaceId);
    this.notifyGlobalListeners();
    return [];
  }

  private commitSurfaceUpdate(surfaceId: string, nextSurface: SurfaceState): void {
    const nextSurfaces = new Map(this.surfaces);
    nextSurfaces.set(surfaceId, nextSurface);
    this.surfaces = nextSurfaces;
    this.snapshot = {
      surfaces: this.surfaces,
      globalErrors: this.globalErrors,
    };
  }

  private recordSurfaceError(surfaceId: string, error: A2UIError): void {
    const surface = this.surfaces.get(surfaceId);
    if (!surface) {
      return;
    }
    this.commitSurfaceUpdate(surfaceId, {
      ...surface,
      errors: [...surface.errors, error],
    });
  }

  private notifyPathListeners(surfaceId: string, changedPath: string): void {
    const subs = this.pathListeners.get(surfaceId);
    if (!subs) {
      return;
    }
    for (const sub of Array.from(subs)) {
      if (pathsOverlap(changedPath, sub.path)) {
        sub.listener();
      }
    }
  }

  private notifySurfaceListeners(surfaceId: string): void {
    const listeners = this.surfaceListeners.get(surfaceId);
    if (!listeners) {
      return;
    }
    for (const listener of Array.from(listeners)) {
      listener();
    }
  }

  private notifyGlobalListeners(): void {
    for (const listener of Array.from(this.globalListeners)) {
      listener();
    }
  }
}
