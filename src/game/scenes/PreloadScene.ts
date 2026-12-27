import Phaser from 'phaser';
import {goServer} from '../goLink';
import { ASSET_ROOT, FRAME_KEYS } from '../assets';
import { PACK_ANIMS } from '../enemyPack';
import { fetchLocationMap, loadPlayableMap } from '../maps';
import { getPlayerSession } from '../session';
import { setLoadingProgress, showError } from '../hud';
import { fetchCharacter } from '../character';
import { fetchStash } from '../stash';
import { ARENA_MAP_ID, FOREST_MAP_ID, TEST_ARENA_MAP_ID } from '../mapFormat';
import { fetchWorldStatus, SHARED_MAP_ID, type WorldStatus } from '../world';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super('preload');
  }

  preload(): void {
    this.load.on('progress', (value: number) => setLoadingProgress(value));
    this.load.on('loaderror', () => {
      showError('Не получилось загрузить спрайты локации. Обновите страницу.');
    });

    for (const key of FRAME_KEYS) {
      this.load.image(key, `${ASSET_ROOT}/${key}.png`);
    }
  }

  create(): void {
    if (this.load.totalFailed > 0) {
      showError('Часть спрайтов не загрузилась. Обновите страницу.');
      return;
    }

    void this.startHall();
  }

  private async startHall(): Promise<void> {
    try {
      const status: WorldStatus = await fetchWorldStatus().catch(() => ({ present: false, dead: false, sleeping: false }));
      const character = await fetchCharacter();
      await fetchStash().catch(() => undefined);
      const saved = character.location;
      const tutorialDone = Boolean(character.tutorialDone);
      const tutorialMaps = new Set(['first-hall', 'training-arena']);
      const resumeMaps = new Set([SHARED_MAP_ID, FOREST_MAP_ID, ARENA_MAP_ID, TEST_ARENA_MAP_ID]);
      const savedDead = Boolean(saved && (saved.hp ?? 1) <= 0);
      const deadInTutorial = Boolean(!tutorialDone && saved && tutorialMaps.has(saved.map) && savedDead);
      const resumeTutorial = Boolean(!tutorialDone && saved && tutorialMaps.has(saved.map) && !savedDead);
      const resumeSaved = Boolean(tutorialDone && saved && resumeMaps.has(saved.map) && !status.dead);
      const hallBody = Boolean(status.present || status.dead || status.sleeping);
      const mapId = goServer && saved ? saved.map : resumeTutorial || deadInTutorial
        ? saved!.map
        : status.dead
          ? SHARED_MAP_ID
          : resumeSaved
            ? saved!.map
            : tutorialDone || hallBody
              ? SHARED_MAP_ID
              : 'first-hall';
      // The map editor sets preview=1 to explicitly request a local map draft.
      // Ordinary game URLs keep their existing character/world resume behavior.
      const params = new URLSearchParams(window.location.search);
      const isEditorPreview = params.get('preview') === '1' && Boolean(params.get('map'));
      const map = isEditorPreview ? await loadPlayableMap() : await fetchLocationMap(mapId);
      const wakeFromSave = !isEditorPreview && (goServer || resumeTutorial || (resumeSaved && !(map.id === SHARED_MAP_ID && hallBody)));
      const url = new URL(window.location.href);
      url.searchParams.set('map', map.id);
      url.searchParams.delete('preview');
      window.history.replaceState(null, '', url);
      this.registry.set('editorPreview', isEditorPreview);
      this.registry.set('map', map);
      this.registry.set('session', getPlayerSession());
      this.registry.set('character', character);
      this.registry.set('characterDead', !isEditorPreview && (Boolean(status.dead) || deadInTutorial || (resumeSaved && savedDead)));
      this.registry.set('wakeX', isEditorPreview ? undefined : wakeFromSave ? saved?.x : status.x);
      this.registry.set('wakeY', isEditorPreview ? undefined : wakeFromSave ? saved?.y : status.y);
      this.registry.set('wakeFacing', isEditorPreview ? undefined : wakeFromSave ? saved?.facing : status.facing);
      this.registry.set('playerHp', isEditorPreview ? 100 : wakeFromSave || (resumeSaved && savedDead) ? saved?.hp : status.hp ?? (tutorialDone ? 100 : undefined));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Не получилось открыть локацию.';
      showError(message);
      return;
    }

    this.anims.create({
      key: 'knight-idle',
      frames: [0, 1, 2, 3].map((i) => ({ key: `knight_m_idle_anim_f${i}` })),
      frameRate: 6,
      repeat: -1,
    });
    this.anims.create({
      key: 'knight-run',
      frames: [0, 1, 2, 3].map((i) => ({ key: `knight_m_run_anim_f${i}` })),
      frameRate: 10,
      repeat: -1,
    });
    this.anims.create({
      key: 'goblin-idle',
      frames: [0, 1, 2, 3].map((i) => ({ key: `goblin_idle_anim_f${i}` })),
      frameRate: 6,
      repeat: -1,
    });
    this.anims.create({
      key: 'goblin-run',
      frames: [0, 1, 2, 3].map((i) => ({ key: `goblin_run_anim_f${i}` })),
      frameRate: 9,
      repeat: -1,
    });
    this.anims.create({
      key: 'orc-warrior-idle',
      frames: [0, 1, 2, 3].map((i) => ({ key: `orc_warrior_idle_anim_f${i}` })),
      frameRate: 6,
      repeat: -1,
    });
    this.anims.create({
      key: 'orc-warrior-run',
      frames: [0, 1, 2, 3].map((i) => ({ key: `orc_warrior_run_anim_f${i}` })),
      frameRate: 9,
      repeat: -1,
    });
    this.anims.create({
      key: 'orc-shaman-idle',
      frames: [0, 1, 2, 3].map((i) => ({ key: `orc_shaman_idle_anim_f${i}` })),
      frameRate: 6,
      repeat: -1,
    });
    this.anims.create({
      key: 'orc-shaman-run',
      frames: [0, 1, 2, 3].map((i) => ({ key: `orc_shaman_run_anim_f${i}` })),
      frameRate: 9,
      repeat: -1,
    });
    this.anims.create({
      key: 'swampy-idle',
      frames: [0, 1, 2, 3].map((i) => ({ key: `swampy_anim_f${i}` })),
      frameRate: 7,
      repeat: -1,
    });
    for (const anim of PACK_ANIMS) {
      this.anims.create({
        key: anim.key,
        frames: anim.frames.map((key) => ({ key })),
        frameRate: anim.frameRate,
        repeat: -1,
      });
    }
    this.anims.create({
      key: 'coin-spin',
      frames: [0, 1, 2, 3].map((i) => ({ key: `coin_anim_f${i}` })),
      frameRate: 8,
      repeat: -1,
    });
    for (const npc of ['niece', 'aunt', 'zatupkovich', 'visser'] as const) {
      this.anims.create({
        key: `npc-${npc}-idle`,
        frames: [0, 1, 2, 3].map((i) => ({ key: `npc_${npc}_idle_anim_f${i}` })),
        frameRate: 4,
        repeat: -1,
      });
    }

    this.scene.start('hall');
  }
}
