import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedAsset {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

class ModelCache {
  private loader = new GLTFLoader();
  private cache = new Map<string, Promise<GLTF>>();

  public preloadAll(): Promise<void[]> {
    const paths = [
      '/models/vinish_soldier.glb',
      '/models/vinish_man.glb',
      '/models/vinish_woman.glb',
      '/models/scary_monster.glb'
    ];
    return Promise.all(paths.map((p) => this.loadRaw(p).then(() => undefined).catch(() => undefined)));
  }

  private loadRaw(url: string): Promise<GLTF> {
    let p = this.cache.get(url);
    if (!p) {
      p = new Promise<GLTF>((resolve, reject) => {
        this.loader.load(url, resolve, undefined, reject);
      });
      this.cache.set(url, p);
    }
    return p;
  }

  public async instantiate(url: string): Promise<LoadedAsset> {
    const gltf = await this.loadRaw(url);
    const cloned = SkeletonUtils.clone(gltf.scene);
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
      }
    });
    return {
      scene: cloned,
      animations: gltf.animations
    };
  }
}

export const modelCache = new ModelCache();
