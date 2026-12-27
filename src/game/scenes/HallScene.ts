import { RAID, RaidView } from '../raid';
import { goServer, GoLink, command, type Entity } from '../goLink';
import { enemySwing } from '../enemySwing';
import {Reconciler} from '../reconcile';
import {stats} from '../diagnostics';
import {projectileVisual} from '../weapons';
import { fetchCharacter } from '../character';
import Phaser from 'phaser';
import { ForestEnemy, trailHits, type EnemyPackWorld, type ForestEnemyKind, type MudPuddle, type SlimeTrail } from '../ForestEnemy';
import { TEST_ARENA_KINDS, TROPHIES, packDef, trophyFromKind, type TrophyId } from '../enemyPack';
import { fetchForestMobs, saveForestMobs, type ForestMobState } from '../forestMobs';
import { ForestLink } from '../forestLink';
import { ForestWorld, IRON_DROP, WOOD_DROP } from '../forest';
import { VillageWorld } from '../village';
import { Goblin } from '../Goblin';
import { CHARACTER_CENTER_Y, Player } from '../Player';
import { hideDeathScreen, refreshProgressHud, setBootsAbilityHud, setCombatHud, setLocationName, setWeaponLabel, setZoneLabel, showDeathScreen, showHud, showOutcome } from '../hud';
import { consumeAttack, consumeBootsAbility, consumePierce, queueAttack, readMoveIntent } from '../input';
import { applyTestLoadout, bootsEquipped, bowCooldownScale, canStoreLongsword, canStorePickaxe, countClumps, countEars, countLogs, countOres, exportInventory, getActiveItem, getActiveWeapon, hasWeapon, listAllItems, onInventoryChange, OGRE_EAR_QUEST_COUNT, removeClumps, removeLogs, removeOres, restoreInventory, selectWeaponSlot, SLIME_QUEST_COUNT, SMITH_LOG_COUNT, SMITH_ORE_COUNT, tryStoreArmor, tryStoreBoots, tryStoreClump, tryStoreEar, tryStoreOre, tryStorePickaxe, tryStoreRing, tryStoreTrophy, tryStoreWeapon, tryStoreWood, type InventoryState } from '../inventory';
import { applyCharacter, bindCharacterLocation, characterIsReady, flushCharacterSave, isTutorialDone, markTutorialDone, queueCharacterSave, resetCharacter, setInventorySaveSnapshot, type CharacterState } from '../character';
import { armorInfo, bootsInfo, clumpInfo, earInfo, oreInfo, ringInfo, trophyInfo, weaponInfo, woodInfo } from '../itemInfo';
import { hideDialogue, showDialogue } from '../dialogueUi';
import { acceptHusbandQuest, acceptSlimeQuest, acceptSmithQuest, alchemyUnlocked, completeSlimeQuest, completeSmithQuest, getQuest, husbandShowsExclaim, husbandShowsQuestion, markNieceMet, nieceShowsMark, smithShowsExclaim, smithShowsQuestion, unlockAlchemy } from '../quest';
import { isAlchemyOpen, toggleAlchemy } from '../alchemyUi';
import { isAnvilOpen, toggleAnvil } from '../anvilUi';
import { buildDeathInventory, deathLootItem } from '../craft';
import { createGrave, fetchGraves, type GraveState } from '../graves';
import { closeGrave, currentGraveId, isGraveOpen, openGrave, replaceGrave } from '../graveUi';
import { closeStash, isStashOpen, openStash } from '../stashUi';
import { PACK_KINDS, isPackKind } from '../enemyPack';
import { zoneAtWorld, zoneBlocksSpawns, zoneIsSafe } from '../zones';
import { hideItemTooltip, showItemTooltip } from '../itemTooltip';
import { isInventoryOpen, toggleInventory } from '../inventoryUi';
import { isQuestJournalOpen } from '../questJournalUi';
import { clearMapUi, updateMapUi } from '../mapUi';
import { addXp, getProgress, onProgressChange, restoreProgress, XP_PER_GOBLIN } from '../progress';
import { skillMeleeRange, skillWeaponDamage } from '../skillBonuses';
import { isSkillTreeOpen, toggleSkillTree } from '../skillTreeUi';
import { fetchLocationMap } from '../maps';
import { ARENA_MAP_ID, FOREST_MAP_ID, TEST_ARENA_MAP_ID, floorKey, isForestMap, isWall, wallKey, type LocationMap } from '../mapFormat';
import { ARENA_WAVE_COUNT, ARENA_WAVE_MS, arenaSpawnPoints, isArenaMap, isFightArenaMap, isTestArenaMap, pickArenaWave } from '../arena';
import { PROPS, TILE, tileCenter } from '../props';
import { RemotePlayer } from '../RemotePlayer';
import type { PlayerSession } from '../auth';
import { getPlayerSession } from '../session';
import {
  forgetWorld,
  leaveWorld,
  SHARED_MAP_ID,
  syncWorld,
  type LocalWorldState,
} from '../world';
import { WorldClock } from '../worldClock';
import { WorldSocket } from '../worldSocket';
import {
  FIRE_STAFF_CAST_MS,
  FIREBALL_SPEED,
  GOBLIN_CONTACT_COOLDOWN_MS,
  GOBLIN_CONTACT_DAMAGE,
  MUD_STAFF_PUDDLE_MS,
  MUD_STAFF_RADIUS,
  MUD_STAFF_RANGE,
  POISON_PUDDLE_DELAY_MS,
  POISON_PUDDLE_MS,
  POISON_PUDDLE_RADIUS,
  POISON_PUDDLE_STACKS,
  POISON_STAFF_RANGE,
  WEAPONS,
  type WeaponId,
  WEAPON_ORDER,
} from '../weapons';

const VIEW_TILES_WIDE = 28;
const PIERCE_WIDTH = 18;
const PIERCE_RANGE = TILE * 4 + 20;
const PICKUP_RANGE = 56;
const PICKUP_CLICK_RADIUS = 18;
const DOOR_RANGE = 42;
const DOOR_CLICK_RADIUS = 22;
const PORTAL_RANGE = 56;
const PORTAL_CLICK_RADIUS = 28;
const CHEST_RANGE = 42;
const CHEST_CLICK_RADIUS = 22;
const NPC_RANGE = 56;
const NPC_CLICK_RADIUS = 28;
const NEXT_ROOM: Record<string, string> = {
  'first-hall': 'training-arena',
  'common-hall': FOREST_MAP_ID,
  [FOREST_MAP_ID]: 'common-hall',
};
const FOREST_RESPAWN_MS = 180000;
const POISON_DPS = 10;
const XP_PER_FOREST_KILL = 5;
const WOOD_HINT = 'Для добычи древесины сруби любое дерево в лесу топором.';

interface GroundItem {
  serverID?:string;
  kind: 'weapon' | 'ring' | 'armor' | 'boots' | 'clump' | 'ear' | 'wood' | 'ore' | 'trophy';
  weapon: WeaponId | null;
  unique: boolean;
  quality?: 'common' | 'rare' | 'epic' | 'legendary';
  trophy?: TrophyId;
  count: number;
  x: number;
  y: number;
  label: Phaser.GameObjects.Container;
}

interface HallNpc {
  id: 'niece' | 'aunt' | 'husband' | 'smith';
  name: string;
  sprite: Phaser.GameObjects.Sprite;
  mark: Phaser.GameObjects.Text | null;
  idleKey: string;
  x: number;
  y: number;
}

interface HallChest {
  sprite: Phaser.Physics.Arcade.Sprite;
  glow: Phaser.GameObjects.Arc;
  x: number;
  y: number;
  glowing: boolean;
  opened: boolean;
}

interface HallDoor {
  sprite: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Arc;
  x: number;
  y: number;
  active: boolean;
}

export class HallScene extends Phaser.Scene {
  private player!: Player;
  private goblins: Goblin[] = [];
  private forest: ForestWorld | null = null;
  private village: VillageWorld | null = null;
  private forestEnemies: ForestEnemy[] = [];
  private forestSpawns: { id: string; x: number; y: number; readyAt: number; enemies: ForestEnemy[] }[] = [];
  private arenaWave = 0;
  private nextArenaWaveAt = 0;
  private arenaCleared = false;
  private nextArenaHudAt = 0;
  private pierceUntil = 0;
  private pierceReadyAt = 0;
  private pierceAngle = 0;
  private pierceShadow: Phaser.GameObjects.Rectangle | null = null;
  private testSnapshot: { inventory: InventoryState; hp: number } | null = null;
  private potions: { x: number; y: number; sprite: Phaser.GameObjects.Image }[] = [];
  private alchemyTable: { x: number; y: number; sprite: Phaser.GameObjects.Image } | null = null;
  private anvil: { x: number; y: number; sprite: Phaser.GameObjects.Image } | null = null;
  private graves: Array<GraveState & { sprite: Phaser.GameObjects.Container }> = [];
  private nextGravePollAt = 0;
  private graveDropped = false;
  private portals: { id: string; x: number; y: number; sprite: Phaser.GameObjects.Image }[] = [];
  private slimeTrails: SlimeTrail[] = [];
  private mudPuddles: MudPuddle[] = [];
  private bones: Phaser.Physics.Arcade.Image[] = [];
  private spits: Phaser.Physics.Arcade.Image[] = [];
  private fireballs: Phaser.Physics.Arcade.Image[] = [];
  private playerFireballs: Phaser.Physics.Arcade.Image[] = [];
  private playerShots: Phaser.Physics.Arcade.Image[] = [];
  private mudStaffMarks: Array<{ x: number; y: number; until: number; nextTickAt: number; circle: Phaser.GameObjects.Arc }> = [];
  private staffCastWeapon: WeaponId | null = null;
  private poisonMarks: Array<{
    x: number;
    y: number;
    readyAt: number;
    until: number;
    nextTickAt: number;
    suffix?: 'burn' | 'poison' | 'bleed' | 'shock';
    suffixValue?: number;
    circle: Phaser.GameObjects.Arc;
    local: boolean;
  }> = [];
  private remotePuddles = new Map<string, Phaser.GameObjects.Arc>();
  private staffCastUntil = 0;
  private nextPoisonAt = 0;
  private nextPlaceSaveAt = 0;
  private nextForestSaveAt = 0;
  private forestMobsReady = false;
  private forestLink: ForestLink | null = null;
  private go?:GoLink;
  private prediction=new Reconciler();
  private portalArrival?:{x:number;y:number;until:number};
  private rewardVersion=0;
  private actors=new Map<string,ForestEnemy>();
  private visuals=new Map<string,Phaser.GameObjects.Image|Phaser.GameObjects.Arc>();
  private forestGone: string[] = [];
  private solidProps: { x: number; y: number }[] = [];
  private enemyMarkers!: Phaser.GameObjects.Graphics;
  private oreMarker!: Phaser.GameObjects.Graphics;
  private walls!: Phaser.Physics.Arcade.StaticGroup;
  private groundItems: GroundItem[] = [];
  private arrows!: Phaser.Physics.Arcade.Group;
  private nextContactHitAt = 0;
  private finished = false;
  private ringBearer: Goblin | null = null;
  private ringDropped = false;
  private doors: HallDoor[] = [];
  private chest: HallChest | null = null;
  private stashChest: { sprite: Phaser.Physics.Arcade.Sprite; x: number; y: number } | null = null;
  private npcs: HallNpc[] = [];
  private nextRoomId: string | null = null;
  private enteringDoor = false;
  private editorPreview = false;
  private mapId = '';
  private locationMap: LocationMap | null = null;
  private worldWidth = 0;
  private worldHeight = 0;
  private raid: RaidView | null = null;
  private shared = false;
  private remotes = new Map<string, RemotePlayer>();
  private worldTimer = 0;
  private worldSeq = 0;
  private worldBusy = false;
  private pendingAttack: LocalWorldState['attack'] | null = null;
  private pendingPierce: LocalWorldState['pierce'];
  private raidQueue: NonNullable<LocalWorldState['attack']>[] = [];
  private pendingHits: NonNullable<LocalWorldState['hits']> = [];
  private seenShots = new Set<string>();
  private seenSwings = new Set<string>();
  private worldJoined = false;
  private worldSocket: WorldSocket | null = null;
  private worldClock = new WorldClock();
  private raidTime = 0;

  constructor() {
    super('hall');
  }

  private get usesGoServer(): boolean {
    return goServer && !this.editorPreview;
  }

  create(): void {
    this.editorPreview = this.registry.get('editorPreview') === true;
    this.walls = this.physics.add.staticGroup();
    this.forest?.destroy();
    this.forest = null;
    this.village?.destroy();
    this.village = null;
    for (const enemy of this.forestEnemies) enemy.destroy();
    this.forestEnemies = [];
    this.forestSpawns = [];
    this.arenaWave = 0;
    this.nextArenaWaveAt = 0;
    this.arenaCleared = false;
    this.nextArenaHudAt = 0;
    this.pierceUntil = 0;
    this.pierceShadow?.destroy();
    this.pierceShadow = null;
    for (const potion of this.potions) potion.sprite.destroy();
    this.potions = [];
    this.portals = [];
    for (const trail of this.slimeTrails) trail.sprite.destroy();
    this.slimeTrails = [];
    for (const puddle of this.mudPuddles) puddle.sprite.destroy();
    this.mudPuddles = [];
    for (const bone of this.bones) bone.destroy();
    this.bones = [];
    for (const spit of this.spits) spit.destroy();
    this.spits = [];
    for (const ball of this.fireballs) ball.destroy();
    this.fireballs = [];
    this.player?.setMudSlow(false);
    this.clearStaffEffects();
    this.nextPoisonAt = 0;
    this.nextPlaceSaveAt = 0;
    this.nextForestSaveAt = 0;
    this.forestMobsReady = false;
    this.forestLink?.close();
    this.forestLink = null;
    this.forestGone = [];
    this.solidProps = [];
    this.groundItems = [];
    this.arrows = this.physics.add.group();
    this.enemyMarkers = this.add.graphics().setDepth(1000);
    this.oreMarker=this.add.graphics().setName('ore-marker').setDepth(10000);
    this.nextContactHitAt = 0;
    this.finished = false;
    this.ringBearer = null;
    this.ringDropped = false;
    this.doors = [];
    this.chest = null;
    this.stashChest = null;
    this.npcs = [];
    this.alchemyTable = null;
    this.anvil = null;
    this.clearGraves();
    this.nextGravePollAt = 0;
    this.graveDropped = false;
    this.enteringDoor = false;
    hideDialogue();
    toggleAlchemy(false);
    toggleAnvil(false);
    closeGrave();
    closeStash();
    setZoneLabel(null);
    this.remotes = new Map();
    this.worldTimer = 0;
    this.worldSeq = 0;
    this.raidQueue = [];
    this.pendingPierce = undefined;
    this.worldBusy = false;
    this.pendingAttack = null;
    this.pendingHits = [];
    this.seenShots = new Set();
    this.seenSwings = new Set();
    this.worldJoined = false;
    this.worldClock = new WorldClock();
    this.raidTime = 0;
    this.worldSocket?.close();
    this.worldSocket = null;
    showOutcome(null);
    hideDeathScreen();
    const keepProgress = Boolean(this.registry.get('keepProgress'));
    this.registry.set('keepProgress', false);
    if (!keepProgress && !characterIsReady()) {
      applyCharacter(this.registry.get('character') as CharacterState | undefined);
    } else if (keepProgress) {
      restoreProgress(this.registry.get('progress') as ReturnType<typeof getProgress> | undefined);
    }
    toggleInventory(false);
    toggleSkillTree(false);

    const map = this.registry.get('map') as LocationMap;
    this.locationMap = map;
    this.replayObstacles=new Set(map.objects.filter(o=>['crate','column','chest'].includes(o.type)).map(o=>o.y*map.width+o.x));
    this.mapId = map.id;
    this.shared = map.id === SHARED_MAP_ID || map.id === RAID;
    this.raid = map.id === RAID ? new RaidView(this) : null;
    if (!this.registry.get('characterDead') && (this.shared || this.mapId === FOREST_MAP_ID || isFightArenaMap(this.mapId))) markTutorialDone();
    if (this.shared && !this.usesGoServer) {
      this.worldSocket = new WorldSocket((snapshot) => {
        if (!this.scene.isActive() || this.enteringDoor || (!!this.raid !== !!snapshot.raid)) return;
        this.worldJoined = true;
        this.applyWorldSnapshot(snapshot, this.time.now);
      }, !!this.raid);
      this.worldSocket.connect();
    }
    this.nextRoomId = NEXT_ROOM[map.id] ?? null;
    setLocationName(map.name);

    const worldWidth = map.width * TILE;
    const worldHeight = map.height * TILE;
    this.worldWidth = worldWidth;
    this.worldHeight = worldHeight;
    this.physics.world.setBounds(TILE, TILE, worldWidth - TILE * 2, worldHeight - TILE * 2);
    this.cameras.main.setBackgroundColor(isForestMap(map) ? '#1a2c14' : '#120e0b');
    this.cameras.main.roundPixels = !this.usesGoServer&&!this.raid;
    this.fitCamera();
    this.scale.on('resize', this.fitCamera, this);

    let playerSpawn = { x: tileCenter(1), y: tileCenter(1) };
    const goblinSpawns: { x: number; y: number }[] = [];
    const forest = isForestMap(map);
    if (forest) {
      this.forest = new ForestWorld(this, map,this.usesGoServer);
      this.village = new VillageWorld(this);
    }

    for (let y = 0; y < map.height; y += 1) {
      for (let x = 0; x < map.width; x += 1) {
        if (isWall(map, x, y)) {
          this.placeWall(map, x, y, forest);
          continue;
        }
        if (!forest) this.add.image(tileCenter(x), tileCenter(y), floorKey(x, y)).setDepth(0);
      }
    }

    for (const object of map.objects) {
      const px = tileCenter(object.x);
      const py = tileCenter(object.y);
      if (object.type === 'player') {
        playerSpawn = { x: px, y: py };
        continue;
      }
      if (object.type === 'goblin') {
        if (!this.shared&&!this.usesGoServer) goblinSpawns.push({ x: px, y: py });
        continue;
      }
      if (object.type === 'spawn') {
        if (forest) this.forestSpawns.push({ id: object.id, x: px, y: py, readyAt: 0, enemies: [] });
        continue;
      }
      if (object.type === 'portal') {
        if (forest || this.raid || isFightArenaMap(map.id)) this.placePortal(object.id, px, py);
        continue;
      }
      if (object.type === 'house') continue;
      if (object.type === 'axe' || object.type === 'bow') {
        if(!this.usesGoServer)this.placePickup(px, py, object.type);
        continue;
      }
      if (object.type === 'door') {
        this.placeDoor(px, py);
        continue;
      }
      if (object.type === 'chest') {
        if (forest) this.placeStashChest(px, py);
        else if (map.id !== 'first-hall') this.placeChest(px, py);
        continue;
      }
      this.placeProp(object.type, px, py);
    }

    if (this.shared) {
      const session = this.registry.get('session') as PlayerSession | null;
      const login = session?.login ?? 'player';
      let hash = 0;
      for (const char of login) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
      playerSpawn = {
        x: playerSpawn.x + (hash % 5) * 16 - 32,
        y: playerSpawn.y + (Math.floor(hash / 5) % 3) * 16 - 16,
      };
    }
    const wakeX = Number(this.registry.get('wakeX'));
    const wakeY = Number(this.registry.get('wakeY'));
    if (Number.isFinite(wakeX) && Number.isFinite(wakeY)) {
      playerSpawn = { x: wakeX, y: wakeY };
    }
    this.player = new Player(this, playerSpawn.x, playerSpawn.y);
    this.player.applySkillStats();
    const wakeFacing = Number(this.registry.get('wakeFacing'));
    if (Number.isFinite(wakeFacing)) this.player.facing = wakeFacing < 0 ? -1 : 1;
    if (keepProgress) {
      const savedHp = Number(this.registry.get('playerHp'));
      if (Number.isFinite(savedHp) && savedHp > 0) this.player.hp = Math.min(this.player.maxHp, savedHp);
    } else {
      const savedHp = Number(this.registry.get('playerHp'));
      if (Number.isFinite(savedHp) && savedHp > 0) this.player.hp = Math.min(this.player.maxHp, savedHp);
    }
    if (this.registry.get('characterDead')) {
      this.player.hp = 0;
      this.player.sprite.setTint(0x666666);
      this.player.weaponSprite.setVisible(false);
      this.finished = true;
    }
    this.goblins = goblinSpawns.map((spawn) => new Goblin(this, spawn.x, spawn.y));
    this.ringBearer = map.id === 'first-hall' ? this.goblins[0] ?? null : null;
    if (forest) {
      if(!this.usesGoServer)void this.loadForestMobs();
      this.activateDoors();
    }
    if (!this.usesGoServer&&isArenaMap(map.id)) this.startArena();
    if (isTestArenaMap(map.id)) this.startTestArena();
    if (this.shared) this.activateDoors();
    this.syncActiveWeapon();
    if (!this.raid) this.placeNpcs();

    this.physics.add.collider(this.player.sprite, this.walls);
    for (const goblin of this.goblins) this.physics.add.collider(goblin.sprite, this.walls);
    for (const enemy of this.forestEnemies) this.physics.add.collider(enemy.sprite, this.walls);
    if (this.goblins.length > 0) {
      this.physics.add.overlap(this.arrows, this.goblins.map((goblin) => goblin.sprite), (first, second) => {
        const goblin = this.goblinFromPair(first, second);
        const arrow = this.arrowFromPair(first, second);
        if (!goblin?.alive || !arrow?.active) return;
        this.hurtGoblin(goblin, Number(arrow.getData('damage') ?? WEAPONS.bow.damage), this.time.now);
        const arrowAngle = arrow.rotation - Math.PI / 2;
        this.showHitMark(goblin.sprite.x, goblin.sprite.y, arrowAngle);
        arrow.destroy();
        this.refreshCombatHud();
        this.checkOutcome();
      });
    }
    this.physics.add.collider(this.arrows, this.walls, (first, second) => {
      this.arrowFromPair(first, second)?.destroy();
    });

    this.cameras.main.startFollow(this.player.sprite, !this.usesGoServer&&!this.raid, 1, 1);
    this.cameras.main.centerOn(this.player.sprite.x, this.player.sprite.y);
    const onPointerDown = (pointer: Phaser.Input.Pointer) => {
      if (pointer.button !== 0 || isQuestJournalOpen() || isAlchemyOpen() || isAnvilOpen() || isGraveOpen() || isStashOpen()) return;
      const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      if (this.tryPickupAt(world.x, world.y)) return;
      if (this.tryOpenGrave(world.x, world.y)) return;
      if (this.tryTalkNpc(world.x, world.y)) return;
      if (this.tryUseAlchemyTable(world.x, world.y)) return;
      if (this.tryUseAnvil(world.x, world.y)) return;
      if (this.tryOpenChest(world.x, world.y)) return;
      if (this.tryUseDoor(world.x, world.y)) return;
      if (this.tryUsePortal(world.x, world.y)) return;
      hideDialogue();
      queueAttack();
    };
    this.input.on('pointerdown', onPointerDown);
    const onPointerMove = (pointer: Phaser.Input.Pointer) => {
      this.updateGroundTooltip(pointer);
    };
    const onPointerOut = () => hideItemTooltip();
    this.input.on('pointermove', onPointerMove);
    this.input.on('pointerout', onPointerOut);
    showHud();
    this.syncActiveWeapon();
    this.refreshCombatHud();
    bindCharacterLocation(() => this.raid ? {
      map: FOREST_MAP_ID, x: tileCenter(48), y: tileCenter(200), facing: 1, hp: Math.max(1,this.player.hp),
    } : ({
      map: this.mapId,
      x: this.player.sprite.x,
      y: this.player.sprite.y,
      facing: this.player.facing,
      hp: this.player.hp,
    }));
    queueCharacterSave();
    if (this.player.alive) sessionStorage.removeItem(this.graveFlagKey());
    if(this.usesGoServer){
      this.rewardVersion=0;
      this.prediction=new Reconciler();
      this.portalArrival=undefined;
      this.go=new GoLink(this.mapId,(snapshot,frame)=>{
        if(!this.scene.isActive()||this.enteringDoor)return;
        const arrival=this.portalArrival;
        if(arrival){
          if(!snapshot.wake&&performance.now()<arrival.until&&Math.hypot(snapshot.x-arrival.x,snapshot.y-arrival.y)>64)return;
          this.portalArrival=undefined;
        }
        const rewards=frame.players.find(p=>p.id===frame.self)?.rewards??0;
        if(rewards!==this.rewardVersion){
          this.rewardVersion=rewards;
          void fetchCharacter().then(s=>import('../progress').then(m=>m.restoreProgress(s.progress))).catch(()=>undefined);
        }
        this.applyWorldSnapshot(snapshot,this.time.now);
        const actor=this.player.sprite;
        if(this.prediction.observe(snapshot,frame.moveSeq,frame.age,!!snapshot.wake,actor,this.canReplayMove,this.worldClock.jitterMs)&&!snapshot.wake)
          actor.body?.reset(snapshot.x,snapshot.y);
        stats.correction(this.prediction.correction,this.prediction.replayed);
        this.syncEntities(frame.objects,frame.t);
        if(this.mapId!=='thunderfang'&&!isTestArenaMap(this.mapId))this.refreshGraves(this.time.now);
        if(frame.wave&&this.time.now>=this.nextArenaHudAt){
          this.nextArenaHudAt=this.time.now+500;
          const left=Math.ceil(Math.max(0,(frame.nextWave??0)-frame.t)/1000);
          showOutcome(frame.cleared&&frame.wave===5?'Арена пройдена!':('Волна '+frame.wave+' / 5 · врагов '+this.actors.size+(frame.wave<5?' · следующая через '+left+' с':'')),true);
        }
        if(frame.cleared&&this.mapId==='first-hall')this.activateDoors();
        if(frame.cleared&&this.mapId==='training-arena'){
          if(!frame.chest)this.activateChest();
          else if(this.chest){this.chest.opened=true;this.chest.glow.setAlpha(0);this.chest.sprite.setTexture('chest_full_open_anim_f0')}
          if(frame.armor){this.nextRoomId=SHARED_MAP_ID;this.activateDoors()}
        }
      });
    }else if (this.registry.get('characterDead')) void this.buryPlayer();
    const onGameKey = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === 'KeyR' && !event.ctrlKey && !event.metaKey && !this.raid && this.player.alive) this.scene.restart();
      if (event.code === 'Digit1' || event.code === 'Numpad1') selectWeaponSlot('weapon1');
      if (event.code === 'Digit2' || event.code === 'Numpad2') selectWeaponSlot('weapon2');
    };
    window.addEventListener('keydown', onGameKey);
    const onNewCharacter = () => {
      void this.startNewCharacter();
    };
    window.addEventListener('broarena-new-character', onNewCharacter);

    const stopInventory = onInventoryChange(() => {
      if(this.usesGoServer&&isTestArenaMap(this.mapId)&&this.go&&!this.enteringDoor){
        void command('world/action',{kind:'practice-gear',map:this.mapId,weapon:getActiveWeapon()??'',boots:bootsEquipped(),ring:bowCooldownScale()<1}).catch(()=>undefined);
      }
      this.syncActiveWeapon();
      this.refreshNpcMarks(this.time.now);
    });
    const stopProgress = onProgressChange(() => {
      refreshProgressHud();
      this.player.applySkillStats();
      this.syncActiveWeapon();
    });
    const onPageLeave = () => {
      if(this.usesGoServer){this.go?.close();return}
      this.forestLink?.close();
      if (this.shared) void leaveWorld(!!this.raid);
      void flushCharacterSave(true);
      void this.saveForestMobs(true);
    };
    window.addEventListener('pagehide', onPageLeave);
    window.addEventListener('beforeunload', onPageLeave);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.resolveWorldCollisions, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.go?.close();this.go=undefined;
      this.visuals.clear();this.actors.clear();
      this.forestLink?.close();
      void flushCharacterSave(true);
      void this.saveForestMobs(true);
      bindCharacterLocation(null);
      this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.resolveWorldCollisions, this);
      window.removeEventListener('keydown', onGameKey);
      window.removeEventListener('broarena-new-character', onNewCharacter);
      window.removeEventListener('pagehide', onPageLeave);
      window.removeEventListener('beforeunload', onPageLeave);
      stopInventory();
      stopProgress();
      this.scale.off('resize', this.fitCamera, this);
      this.input.off('pointerdown', onPointerDown);
      this.input.off('pointermove', onPointerMove);
      this.input.off('pointerout', onPointerOut);
      hideItemTooltip();
      hideDialogue();
      toggleAlchemy(false);
      toggleAnvil(false);
      closeGrave();
      closeStash();
      setZoneLabel(null);
      this.worldSocket?.close();
      this.worldSocket = null;
      for (const remote of this.remotes.values()) remote.destroy();
      this.remotes.clear();
      this.forest?.destroy();
      this.forest = null;
      clearMapUi();
    });
  }

  private async goAction(kind:string,id?:string){
    try{
      await flushCharacterSave(false);
      await command('world/action',{kind,id,map:this.mapId});
      applyCharacter(await fetchCharacter());
      this.syncActiveWeapon();
    }catch{showOutcome('Не удалось выполнить действие. Проверьте расстояние и место в рюкзаке.')}
  }
  private async goTravel(to:string){
    if(this.enteringDoor)return;
    this.enteringDoor=true;
    this.go?.move(this.time.now,0,0);
    this.player.sprite.setVelocity(0,0);
    this.prediction=new Reconciler();
    try{
      await flushCharacterSave(false);
      const pos=await command<{x:number;y:number;map:string}>('world/action',{kind:'travel',map:this.mapId,to});
      if(pos.map===this.mapId){
        this.portalArrival={x:pos.x,y:pos.y,until:performance.now()+2000};
        this.player.sprite.body?.reset(pos.x,pos.y);
        this.enteringDoor=false;
        return;
      }
      this.go?.close();
      const [map,state]=await Promise.all([fetchLocationMap(pos.map),fetchCharacter()]);
      applyCharacter(state);
      this.registry.set('map',map);
      this.registry.set('wakeX',pos.x);
      this.registry.set('wakeY',pos.y);
      this.registry.set('playerHp',state.location?.hp);
      this.registry.set('characterDead',false);
      this.registry.set('keepProgress',false);
      const url=new URL(location.href);url.searchParams.set('map',pos.map);
      history.replaceState(null,'',url);
      this.scene.restart();
    }catch{
      this.enteringDoor=false;
      showOutcome('Переход недоступен. Подойдите ближе или проверьте условия входа.');
    }
  }

  private syncEntities(objects:Entity[],stamp:number){
    const seen=new Set(objects.map(o=>o.id));
    for(const [id,m] of this.actors)if(!seen.has(id)){m.destroy();this.actors.delete(id)}
    for(const [id,v] of this.visuals)if(!seen.has(id)){v.destroy();this.visuals.delete(id)}
    this.groundItems=this.groundItems.filter(i=>{
      if(i.serverID&&seen.has(i.serverID))return true;
      i.label.destroy();return false;
    });
    for(const o of objects){
      if(o.category==='mob'){
        let m=this.actors.get(o.id);
        if(!m){
          const kind=o.kind as ForestEnemyKind;
          m=new ForestEnemy(this,kind,o.x,o.y,o.id,o.x,o.y,0,this.spawnElite(o.x,o.y,kind));
          this.actors.set(o.id,m);
        }
        m.syncReturn(o.returned??0,o.x,o.y);
        enemySwing(m.sprite,o,stamp);
        m.receive({owned:false,hp:o.hp??0,x:o.x,y:o.y,vx:o.vx??0,vy:o.vy??0,age:0},this.time.now);
      }else if(o.category==='pickup'){
        if(o.kind==='heal'){
          if(!this.visuals.has(o.id))this.visuals.set(o.id,this.add.image(o.x,o.y,'potion_heal').setDepth(o.y));
          continue;
        }
        if(this.groundItems.some(i=>i.serverID===o.id))continue;
        const weapon=Object.hasOwn(WEAPONS,o.kind)?o.kind as WeaponId:null;
        const kind=weapon?'weapon':o.kind as GroundItem['kind'];
        const item={serverID:o.id,trophy:o.trophy as TrophyId|undefined,kind,x:o.x,y:o.y,weapon,unique:false,count:o.count??1};
        const text=weapon?WEAPONS[weapon].name:this.itemLabelText(item as GroundItem);
        this.groundItems.push({...item,label:this.makeItemLabel(o.x,o.y,text,false)});
      }else if(o.category==='shot'||o.category==='area'){
        let v=this.visuals.get(o.id);
        if(!v){
          if(o.category==='area')v=this.add.circle(o.x,o.y,o.kind==='trail'?8:20,o.kind==='mud'?0x805130:0x63d54a,.48).setDepth(2);
          else{
            const {texture,scale,rotation}=projectileVisual(o.kind,o.angle??0);
            v=this.add.image(o.x,o.y,texture).setDepth(1000).setScale(scale).setRotation(rotation);
          }
          this.visuals.set(o.id,v);
        }
        v.setAlpha(o.windup&&o.windup>stamp?.45:1);
        if(o.category==='shot')v.setData('velocity',{vx:o.vx??0,vy:o.vy??0,t:this.time.now,ex:o.x-v.x,ey:o.y-v.y});
      }else if(o.kind!=='vein')this.forest?.receive(o);
    }
    this.forest?.syncOre(objects);
  }

  // Same axis order and footprint as Zone.walk. The server still owns hits
  // and final positions, including movement imposed by combat.
  private canReplayMove=(x:number,y:number)=>{
    const map=this.locationMap;
    if(!map)return false;
    for(const a of [x-5,x+5])for(const b of [y,y+8]){
      const tx=Math.floor(a/TILE),ty=Math.floor(b/TILE);
      if(isWall(map,tx,ty)||this.forest?.blocks(a,b)||this.village?.blocks(a,b))return false;
      if(this.replayObstacles.has(ty*map.width+tx))return false;
    }
    return true;
  }
  private replayObstacles=new Set<number>();
  private updateGo(time:number,delta:number){
    stats.frame(this.worldClock.delayMs);
    if(!this.go?.ready||this.enteringDoor||this.portalArrival){
      this.player.sprite.setVelocity(0,0);
      return;
    }
    const move=this.player.alive?readMoveIntent():{x:0,y:0};
    const pointer=this.input.activePointer;
    const cursor=this.cameras.main.getWorldPoint(pointer.x,pointer.y);
    const sent=this.go.move(time,move.x,move.y);
    this.prediction.sample(time,sent??0,move,this.player.isRooted(time)?0:this.player.moveSpeed(time));
    if(this.player.alive&&consumeBootsAbility()&&this.player.tryHaste(time))this.go.haste();
    this.player.update(move.x,move.y,time,cursor.x,cursor.y);
    const body=this.player.sprite.body;
    if(body&&this.player.alive&&(move.x||move.y)){
      const adjust=this.prediction.velocity(delta);
      this.player.sprite.setVelocity(body.velocity.x+adjust.x,body.velocity.y+adjust.y);
    }else if(body&&this.player.alive){
      const stop=this.prediction.settle(delta);
      if(stop)body.reset(stop.x,stop.y);
    }
    if(this.player.alive){
      const x=Phaser.Math.Clamp(pointer.wasTouch?this.player.sprite.x+this.player.lastDirX*40:cursor.x,0,this.worldWidth);
      const y=Phaser.Math.Clamp(pointer.wasTouch?this.player.sprite.y+this.player.lastDirY*40:cursor.y,0,this.worldHeight);
      if(consumeAttack()&&this.player.canAttack(time)&&this.go.attack(x,y)){
        const result=this.player.attack(this,x,y);
        result.arrow?.destroy();
        if(!result.fired)this.player.startCooldown(time);
        const w=WEAPONS[this.player.weapon];
        if(w.meleeRange)this.showSlash(Math.atan2(y-this.player.sprite.y,x-this.player.sprite.x),skillMeleeRange(w.meleeRange),w.style==='circle'||w.style==='shout'?Math.PI*2:w.slashArc);
      }
      if(consumePierce()&&this.player.weapon==='longsword')this.go.attack(x,y,true);
    }
    for(const m of this.actors.values())m.predict(time,delta);
    if(this.mapId==='dense-forest')this.drawEnemyMarkers();
    for(const v of this.visuals.values()){
      const d=v.getData('velocity');
      if(d&&time-d.t<120){
        const k=1-Math.exp(-delta/55);
        v.setPosition(v.x+d.vx*delta/1000+d.ex*k,v.y+d.vy*delta/1000+d.ey*k);
        d.ex*=1-k;d.ey*=1-k;
      }
    }
    const renderAt=this.worldClock.raidTime();
    this.raid?.render(renderAt);
    for(const remote of this.remotes.values())remote.update(this,renderAt,delta);
    this.refreshMapUi();this.refreshNpcMarks(time);this.refreshZoneLabel();
    this.village?.updateRoofs(this.player.sprite.x,this.player.sprite.y);
    this.forest?.updateVisible(this.cameras.main);
    this.refreshChest(time);this.refreshDoors(time);this.refreshCombatHud();
  }
  private refreshMapUi(): void {
    if (!this.locationMap || !this.player) return;
    const view = this.cameras.main.worldView;
    updateMapUi({
      map: this.locationMap,
      playerX: this.player.sprite.x,
      playerY: this.player.sprite.y,
      playerFacing: this.player.facing,
      viewX: view.x,
      viewY: view.y,
      viewW: view.width,
      viewH: view.height,
      trunks: this.forest?.trunks,
      houses: this.village?.houses,
      remotes: [...this.remotes.values()].map((remote) => ({
        x: remote.sprite.x,
        y: remote.sprite.y,
      })),
      questMarks: this.npcs.flatMap((npc) => {
        const mark = this.npcQuestMark(npc);
        return mark ? [{ x: npc.x, y: npc.y, symbol: mark.symbol, color: mark.color, blink: mark.blink }] : [];
      }),
    });
  }

  private resolveWorldCollisions(): void {
    if (!this.player) return;
    this.forest?.resolve(this.player.sprite);
    this.village?.resolve(this.player.sprite);
    for (const enemy of this.forestEnemies) {
      if (!enemy.alive) continue;
      this.forest?.resolve(enemy.sprite);
      this.village?.resolveEnemy(enemy.sprite);
    }
  }

  private fitCamera(): void {
    const target = this.raid ? Math.min(this.scale.width / 448, this.scale.height / 334) : this.scale.width / (VIEW_TILES_WIDE * TILE);
    const zoom = this.raid ? Math.max(.6,target) : Math.max(1, Math.round(target));
    this.cameras.main.setZoom(zoom);
    const viewW = this.scale.width / zoom;
    const viewH = this.scale.height / zoom;
    const padX = Math.max(0, (viewW - this.worldWidth) / 2);
    const padY = Math.max(0, (viewH - this.worldHeight) / 2);
    this.cameras.main.setBounds(-padX, -padY, this.worldWidth + padX * 2, this.worldHeight + padY * 2);
    this.refreshItemLabels();
  }

  update(time: number, delta: number): void {
    if(this.usesGoServer){this.updateGo(time,delta);return}
    const castingStaff = this.staffCastUntil > time;
    const move = this.player.alive && !this.player.isRooted(time) && !castingStaff ? readMoveIntent() : { x: 0, y: 0 };
    const pointer = this.input.activePointer;
    const cursor = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    if (this.player.alive && consumeBootsAbility()) this.player.tryHaste(time);
    if (this.player.alive && consumePierce()) this.tryPierce(time, cursor.x, cursor.y);
    this.updatePierce(time);
    this.player.update(move.x, move.y, time, cursor.x, cursor.y);
    this.refreshNpcMarks(time);
    this.refreshMapUi();
    this.village?.updateRoofs(this.player.sprite.x, this.player.sprite.y);
    this.forest?.updateVisible(this.cameras.main);
    this.forest?.updateRespawns(time);
    this.refreshZoneLabel();
    this.collectPotions();
    for (const goblin of this.goblins) goblin.update(this.player.sprite, delta, time, this.player.alive);
    this.updateForestEnemies(time, delta);
    this.updateArena(time);
    this.separateGoblins();
    this.drawEnemyMarkers();
    this.refreshDoors(time);
    this.refreshChest(time);
    this.applyContactDamage(time);
    this.applyForestHazards(time);
    this.tickCombatDots(time);
    this.refreshGraves(time);
    if (time >= this.nextPlaceSaveAt) {
      this.nextPlaceSaveAt = time + 1000;
      queueCharacterSave();
    }
    if (this.mapId === FOREST_MAP_ID && this.forestMobsReady && time >= this.nextForestSaveAt) {
      this.nextForestSaveAt = time + 4000;
      void this.saveForestMobs(false);
    }
    const renderAt = this.raid || this.forestLink ? this.worldClock.raidTime() : this.worldClock.renderTime();
    this.raid?.render(renderAt);
    for (const remote of this.remotes.values()) remote.update(this, renderAt, delta);

    if (this.player.alive && consumeAttack() && !this.player.isRooted(time)) {
      const world = cursor;
      const usePointer = !pointer.wasTouch;
      const aimX = usePointer ? world.x : this.player.sprite.x + this.player.lastDirX * 40;
      const aimY = usePointer ? world.y : this.player.sprite.y + CHARACTER_CENTER_Y + this.player.lastDirY * 40;
      const style = WEAPONS[this.player.weapon].style;
      if (this.player.armed && (this.player.weapon === 'firestaff' || this.player.weapon === 'poisonstaff' || style === 'cast' || style === 'puddle')) {
        this.tryStaffAttack(time, aimX, aimY);
      } else {
        const result = this.player.attack(this, aimX, aimY);
        if (result.fired && this.shared) {
          this.worldSeq += 1;
          this.pendingAttack = {
            seq: this.worldSeq,
            kind: result.arrow ? 'bow' : 'melee',
            aimX,
            aimY,
          };
        }
        if (result.arrow && this.raid) {
          result.arrow.destroy();
        } else if (result.arrow) {
          const def = WEAPONS[this.player.weapon];
          if (this.player.weapon === 'bow') {
            if (this.shared) result.arrow.setData('seq', this.worldSeq);
            this.arrows.add(result.arrow);
            const angle = Number(result.arrow.getData('angle'));
            const body = result.arrow.body as Phaser.Physics.Arcade.Body;
            body.setVelocity(Math.cos(angle) * 220, Math.sin(angle) * 220);
          } else {
            if (this.shared) result.arrow.setData('seq', this.worldSeq);
            result.arrow.setData('damage', skillWeaponDamage(this.player.weapon));
            const angle = Number(result.arrow.getData('angle'));
            const body = result.arrow.body as Phaser.Physics.Arcade.Body;
            body.setVelocity(Math.cos(angle) * (def.projSpeed ?? 200), Math.sin(angle) * (def.projSpeed ?? 200));
            this.playerShots.push(result.arrow);
          }
        } else if (result.fired) {
          this.tryMeleeHit(time, aimX, aimY);
        }
      }
      this.checkOutcome();
    }

    this.updateStaffCast(time);
    this.applyPlayerFireballHits(time);
    this.applyPlayerShotHits(time);
    this.updatePoisonMarks(time);
    this.updateMudStaffMarks(time);
    this.applyArrowHits();
    if(this.forestLink){
      const {x,y,body}=this.player.sprite;
      const vx=body?.velocity.x??0,vy=body?.velocity.y??0;
      this.forestLink.update(time,delta,{x,y,vx,vy,hp:this.player.hp,moving:Math.hypot(vx,vy)>1,
        facing:this.player.facing,weapon:getActiveWeapon(),safe:this.playerInSafeZone()},
        [...this.arrows.getChildren() as Phaser.Physics.Arcade.Image[],...this.playerShots,...this.playerFireballs,...this.fireballs,...this.spits]);
    }
    this.pushWorld(time);
    this.refreshCombatHud();
  }

  private tryMeleeHit(time: number, aimX: number, aimY: number): void {
    const def = WEAPONS[this.player.weapon];
    if (def.meleeRange <= 0) return;
    const meleeRange = skillMeleeRange(def.meleeRange);
    const aimAngle = Math.atan2(aimY - this.player.sprite.y, aimX - this.player.sprite.x);
    if (this.player.weapon === 'horncleaver') this.stepToward(aimX, aimY);
    this.showSlash(aimAngle, meleeRange, def.style === 'circle' || def.style === 'shout' ? Math.PI * 2 : def.slashArc);

    const circle = def.style === 'circle' || def.style === 'shout';
    const spear = this.player.weapon === 'spear';
    type MeleeTarget = { kind: 'goblin'; goblin: Goblin } | { kind: 'enemy'; enemy: ForestEnemy } | { kind: 'remote'; login: string; x: number; y: number };
    const hits: Array<MeleeTarget & { distance: number }> = [];

    for (const goblin of this.goblins) {
      if (!goblin.alive) continue;
      const dx = goblin.sprite.x - this.player.sprite.x;
      const dy = goblin.sprite.y - this.player.sprite.y;
      const distance = Math.hypot(dx, dy);
      const angleDelta = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - aimAngle));
      const inReach = circle ? distance <= meleeRange : distance <= meleeRange && (distance <= 12 || angleDelta <= def.slashArc / 2);
      if (!inReach) continue;
      hits.push({ kind: 'goblin', goblin, distance });
    }
    for (const enemy of this.forestEnemies) {
      if (!enemy.alive || enemy.pacified) continue;
      const dx = enemy.sprite.x - this.player.sprite.x;
      const dy = enemy.sprite.y - this.player.sprite.y;
      const distance = Math.hypot(dx, dy);
      const angleDelta = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - aimAngle));
      const inReach = circle ? distance <= meleeRange : distance <= meleeRange && (distance <= 12 || angleDelta <= def.slashArc / 2);
      if (!inReach) continue;
      hits.push({ kind: 'enemy', enemy, distance });
    }
    if (this.shared && !this.raid && !this.playerInSafeZone()) {
      for (const remote of this.remotes.values()) {
        if (remote.hp <= 0) continue;
        if (this.pointInSafeZone(remote.sprite.x, remote.sprite.y)) continue;
        const dx = remote.sprite.x - this.player.sprite.x;
        const dy = remote.sprite.y - this.player.sprite.y;
        const distance = Math.hypot(dx, dy);
        const angleDelta = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - aimAngle));
        const inReach = circle ? distance <= meleeRange : distance <= meleeRange && (distance <= 12 || angleDelta <= def.slashArc / 2);
        if (!inReach) continue;
        hits.push({ kind: 'remote', login: remote.login, x: remote.sprite.x, y: remote.sprite.y, distance });
      }
    }

    const chosen = spear ? hits.sort((a, b) => a.distance - b.distance).slice(0, 1) : hits;
    for (const hit of chosen) {
      if (hit.kind === 'goblin') {
        this.strikeGoblin(hit.goblin, time, aimAngle);
      } else if (hit.kind === 'enemy') {
        this.strikeForestEnemy(hit.enemy, time, aimAngle);
      } else {
        this.reportHit(hit.login, skillWeaponDamage(this.player.weapon), this.worldSeq);
        this.showHitMark(hit.x, hit.y, aimAngle);
      }
    }

    if (!circle) this.tryHarvest(aimX, aimY, meleeRange, aimAngle);
  }

  private stepToward(aimX: number, aimY: number): void {
    const angle = Math.atan2(aimY - this.player.sprite.y, aimX - this.player.sprite.x);
    const nextX = this.player.sprite.x + Math.cos(angle) * TILE;
    const nextY = this.player.sprite.y + Math.sin(angle) * TILE;
    if (this.forest?.hitsWall(nextX, nextY) || this.arenaBlocked(nextX, nextY) || this.locationHitsWall(nextX, nextY)) return;
    this.player.sprite.setPosition(nextX, nextY);
  }

  private strikeForestEnemy(enemy: ForestEnemy, time: number, aimAngle: number): void {
    const damage = this.meleeDamageAgainst(enemy.hp, enemy.maxHp);
    const ignore = this.player.weapon === 'ogrefang' ? 2 : 0;
    this.hurtForestEnemy(enemy, damage, time, ignore);
    this.applyWeaponSuffix(enemy, time);
    this.applyNewWeaponEffects(enemy, time);
    this.showHitMark(enemy.sprite.x, enemy.sprite.y, aimAngle);
  }

  private strikeGoblin(goblin: Goblin, time: number, aimAngle: number): void {
    const damage = this.meleeDamageAgainst(goblin.hp, goblin.maxHp);
    const ignore = this.player.weapon === 'ogrefang' ? 2 : 0;
    this.hurtGoblin(goblin, damage, time, ignore);
    this.applyWeaponSuffix(goblin, time);
    this.applyNewWeaponEffects(goblin, time);
    this.showHitMark(goblin.sprite.x, goblin.sprite.y, aimAngle);
  }

  private meleeDamageAgainst(hp: number, maxHp: number): number {
    let damage = skillWeaponDamage(this.player.weapon);
    if (this.player.weapon === 'bonedagger' && hp / Math.max(1, maxHp) < 0.3) damage *= 2;
    return damage;
  }

  private applyNewWeaponEffects(
    target: {
      alive: boolean;
      applySuffix: (suffix: 'burn' | 'poison' | 'bleed' | 'shock', value: number, now: number) => void;
      applySlow: (now: number, factor: number, durationMs: number) => void;
      applyRoot: (now: number, durationMs: number) => void;
      interrupt: () => void;
      mark: (now: number, durationMs?: number) => void;
      fear: (now: number, durationMs?: number) => void;
    },
    time: number,
  ): void {
    if (!target.alive && this.player.weapon !== 'ashstaff') return;
    const weapon = this.player.weapon;
    const item = getActiveItem();
    if (weapon === 'impclaw' && target.alive) target.mark(time);
    if (weapon === 'maskedblade') target.interrupt();
    if (weapon === 'scalesickle') target.applySuffix('poison', item?.quality === 'rare' ? 3 : 1, time);
    if (weapon === 'mudmace') target.applySlow(time, 0.55, 1600);
    if (weapon === 'icehammer') target.applyRoot(time, 450);
    if (weapon === 'summonhorn') target.fear(time, 1000);
  }

  private showSlash(aimAngle: number, reach: number, arc: number): void {
    const slash = this.add.graphics().setDepth(this.player.sprite.y + 3);
    const start = aimAngle - arc / 2;
    slash.fillStyle(0xf4e4c4, 0.22);
    slash.slice(this.player.sprite.x, this.player.sprite.y, reach, start, start + arc, false);
    slash.fillPath();
    slash.lineStyle(3, 0xfff4d2, 0.95);
    slash.beginPath();
    slash.arc(this.player.sprite.x, this.player.sprite.y, reach, start, start + arc, false);
    slash.strokePath();
    slash.lineStyle(2, 0xffffff, 0.8);
    slash.beginPath();
    slash.arc(this.player.sprite.x, this.player.sprite.y, reach - 5, start + 0.1, start + arc - 0.1, false);
    slash.strokePath();
    this.tweens.add({
      targets: slash,
      alpha: 0,
      duration: 220,
      onComplete: () => slash.destroy(),
    });
  }

  private showHitMark(x: number, y: number, aimAngle: number): void {
    const mark = this.add.graphics().setDepth(y + 6);
    const slashAngle = aimAngle + Math.PI / 2;
    const dx = Math.cos(slashAngle) * 9;
    const dy = Math.sin(slashAngle) * 9;
    mark.lineStyle(3, 0xfff6d8, 1);
    mark.lineBetween(x - dx, y - dy, x + dx, y + dy);
    mark.lineStyle(2, 0xffffff, 0.9);
    mark.lineBetween(x - dx * 0.55, y - dy * 0.55, x + dx * 0.55, y + dy * 0.55);
    mark.lineStyle(2, 0xffe08a, 0.95);
    mark.strokeCircle(x, y, 7);
    this.tweens.add({
      targets: mark,
      alpha: 0,
      duration: 280,
      onComplete: () => mark.destroy(),
    });
  }

  private applyContactDamage(time: number): void {
    if (!this.player.alive || time < this.nextContactHitAt) return;
    const touching = this.goblins.some((goblin) => goblin.alive && this.physics.overlap(this.player.sprite, goblin.sprite) && goblin.wantsHit(time))
      || this.forestEnemies.some((enemy) => enemy.alive && enemy.kind === 'goblin' && enemy.wantsHit(time));
    if (!touching) return;
    if (!this.playerInSafeZone()) this.player.takeDamage(GOBLIN_CONTACT_DAMAGE, time);
    this.nextContactHitAt = time + GOBLIN_CONTACT_COOLDOWN_MS;
    this.checkOutcome();
  }

  private refreshCombatHud(): void {
    setCombatHud(
      this.player.hp,
      this.player.maxHp,
      this.player.cooldownLeft(this.time.now),
    );
    setBootsAbilityHud(bootsEquipped(), this.player.hasteLeft(this.time.now), this.player.hasteCooldownLeft(this.time.now));
    const weapon = getActiveWeapon();
    if (weapon) setWeaponLabel(weapon, this.player.cooldownMs(weapon), skillWeaponDamage(weapon));
  }

  private checkOutcome(): void {
    if (this.finished) return;
    if(this.usesGoServer){
      if(!this.player.alive){
        this.finished=true;
        if(this.raid||isTestArenaMap(this.mapId))void this.goTravel(FOREST_MAP_ID);
        else showDeathScreen();
      }
      return;
    }
    if (this.raid) {
      if (!this.player.alive) {
        this.finished = true;
        this.player.hp = 1;
        showOutcome('Громоклык одолел вас. Возвращение в деревню…');
        void this.travelTo(FOREST_MAP_ID, tileCenter(48), tileCenter(200));
      }
      return;
    }
    if (this.mapId === FOREST_MAP_ID || isFightArenaMap(this.mapId)) {
      if (!this.player.alive) {
        this.finished = true;
        showOutcome(null);
        if (isTestArenaMap(this.mapId)) {
          void this.leaveTestArena(true);
          return;
        }
        void this.buryPlayer();
        return;
      }
      if (isArenaMap(this.mapId) && this.arenaCleared) {
        this.finished = true;
        showOutcome('Арена пройдена. Портал вернёт в деревню.', true);
      }
      return;
    }
    if (this.goblins.length > 0 && this.goblins.every((goblin) => !goblin.alive)) {
      if (this.mapId === 'first-hall' && this.nextRoomId && this.doors.length > 0) {
        this.activateDoors();
        showOutcome('Дверь открыта. Подойдите и нажмите на неё');
        return;
      }
      this.activateChest();
      this.finished = true;
      showOutcome(this.chest ? 'Сундук светится. Подойдите и нажмите на него' : (this.goblins.length === 1 ? 'Гоблин повержен.' : 'Гоблины повержены.'));
    } else if (!this.player.alive) {
      this.finished = true;
      showOutcome(null);
      void this.buryPlayer();
    }
  }

  private async startNewCharacter(): Promise<void> {
    if (this.enteringDoor) return;
    this.enteringDoor = true;
    hideDeathScreen();
    try {
      if(!this.usesGoServer)await forgetWorld();
      const character = await resetCharacter();
      if(this.usesGoServer)this.go?.close();
      applyCharacter(character);
      const map = await fetchLocationMap(character.tutorialDone || isTutorialDone() ? SHARED_MAP_ID : 'first-hall');
      this.registry.set('map', map);
      this.registry.set('character', character);
      this.registry.set('keepProgress', false);
      this.registry.set('characterDead', false);
      sessionStorage.removeItem(this.graveFlagKey());
      this.registry.set('wakeX', undefined);
      this.registry.set('wakeY', undefined);
      this.registry.set('playerHp', 100);
      const url = new URL(window.location.href);
      url.searchParams.set('map', map.id);
      window.history.replaceState(null, '', url);
      this.scene.restart();
    } catch (error) {
      this.enteringDoor = false;
      showDeathScreen();
      showOutcome(error instanceof Error ? error.message : 'Не получилось создать персонажа.');
    }
  }

  private syncActiveWeapon(): void {
    const weapon = getActiveWeapon();
    if (!weapon) {
      this.player.unequip();
      setWeaponLabel(null);
      return;
    }
    this.player.equip(weapon);
    this.player.setBowCooldownScale(bowCooldownScale());
    setWeaponLabel(weapon, this.player.cooldownMs(weapon), skillWeaponDamage(weapon));
  }

  private hurtGoblin(goblin: Goblin, damage: number, time: number, ignoreDefense = 0): void {
    const wasAlive = goblin.alive;
    const marked = goblin.consumeMark(time);
    goblin.takeDamage(damage + (marked ? 2 : 0), time, ignoreDefense);
    if (wasAlive && !goblin.alive) {
      this.dropRing(goblin);
      this.maybeDropPotion(goblin.sprite.x, goblin.sprite.y);
      this.grantKillXp(goblin);
    }
  }

  private grantKillXp(goblin: Goblin): void {
    addXp(XP_PER_GOBLIN);
    this.showXpPopup(goblin.sprite.x, goblin.sprite.y, XP_PER_GOBLIN);
    refreshProgressHud();
  }

  private showXpPopup(x: number, y: number, amount: number): void {
    const label = this.add.text(x, y - 10, `+${amount}`, {
      fontFamily: 'Trebuchet MS, Segoe UI, sans-serif',
      fontSize: '14px',
      fontStyle: 'bold',
      color: '#d7b3ff',
      stroke: '#1a120c',
      strokeThickness: 3,
      resolution: this.labelResolution(),
    });
    label.setOrigin(0.5);
    label.setScale(1 / this.cameras.main.zoom);
    label.setDepth(40);
    this.tweens.add({
      targets: label,
      y: y - 36,
      alpha: 0,
      duration: 900,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  private dropRing(goblin: Goblin): void {
    if (this.ringDropped || goblin !== this.ringBearer) return;
    this.ringDropped = true;
    this.placeRing(goblin.sprite.x, goblin.sprite.y);
  }

  private placePickup(x: number, y: number, weapon: WeaponId, unique = false): void {
    const label = this.makeItemLabel(x, y, WEAPONS[weapon].name, unique);
    this.groundItems.push({ kind: 'weapon', weapon, unique, count: 1, x, y, label });
  }

  private placeRing(x: number, y: number): void {
    const dropX = x + 18;
    const dropY = y + 8;
    const label = this.makeItemLabel(dropX, dropY, 'Кольцо', false);
    this.groundItems.push({ kind: 'ring', weapon: null, unique: false, count: 1, x: dropX, y: dropY, label });
  }

  private labelResolution(): number {
    return Math.max(2, Math.ceil(this.cameras.main.zoom * (window.devicePixelRatio || 1)));
  }

  private itemLabelText(item: GroundItem): string {
    if (item.kind === 'ring') return 'Кольцо';
    if (item.kind === 'armor') return 'Броня';
    if (item.kind === 'boots') return 'Поношенные ботинки мужа';
    if (item.kind === 'clump') return 'Сгусток слизи';
    if (item.kind === 'ear') return 'Ухо огра';
    if (item.kind === 'trophy') return item.trophy ? TROPHIES[item.trophy].name : 'Добыча';
    if (item.kind === 'wood') return item.count > 1 ? `Брёвна x${item.count}` : 'Бревно';
    if (item.kind === 'ore') return item.count > 1 ? `Железная руда x${item.count}` : 'Железная руда';
    return WEAPONS[item.weapon ?? 'sword'].name;
  }

  private refreshItemLabels(): void {
    for (const item of this.groundItems) {
      item.label.destroy();
      item.label = this.makeItemLabel(item.x, item.y, this.itemLabelText(item), item.unique, item.quality === 'rare');
    }
  }

  private makeItemLabel(x: number, y: number, text: string, unique: boolean, rare = false): Phaser.GameObjects.Container {
    const label = this.add.text(0, 0, text, {
      fontFamily: 'Trebuchet MS, Segoe UI, sans-serif',
      fontSize: '12px',
      fontStyle: 'bold',
      color: rare ? '#6ea8ff' : unique ? '#f0c36a' : '#fff6e8',
      stroke: '#1a120c',
      strokeThickness: 2,
      resolution: this.labelResolution(),
    });
    label.setOrigin(0.5);
    label.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
    const padX = 4;
    const padY = 2;
    const frame = this.add.rectangle(0, 0, label.width + padX * 2, label.height + padY * 2, 0x1a120c, 0.94);
    frame.setStrokeStyle(1, rare ? 0x6ea8ff : unique ? 0xf0c36a : 0xc4ae90);
    const plate = this.add.container(x, y, [frame, label]);
    plate.setScale(1 / this.cameras.main.zoom);
    plate.setDepth(7);
    plate.setSize(frame.width, frame.height);
    return plate;
  }

  private placeStashChest(x: number, y: number): void {
    const def = PROPS.chest;
    const sprite = this.walls.create(x, y + def.offsetY, 'chest_closed') as Phaser.Physics.Arcade.Sprite;
    sprite.setScale(def.scale);
    sprite.setDepth(y + def.depthBias);
    sprite.refreshBody();
    this.stashChest = { sprite, x, y };
  }

  private placeChest(x: number, y: number): void {
    const def = PROPS.chest;
    const sprite = this.walls.create(x, y + def.offsetY, 'chest_closed') as Phaser.Physics.Arcade.Sprite;
    sprite.setScale(def.scale);
    sprite.setDepth(y + def.depthBias);
    sprite.refreshBody();
    const glow = this.add.circle(x, y + def.offsetY, 14, 0xf0c36a, 0).setDepth(y + def.depthBias - 1);
    this.chest = { sprite, glow, x, y, glowing: false, opened: false };
  }

  private activateChest(): void {
    if (!this.chest || this.chest.opened) return;
    this.chest.glowing = true;
  }

  private refreshChest(time: number): void {
    const chest = this.chest;
    if (!chest) return;
    if (!chest.glowing || chest.opened) {
      chest.sprite.clearTint();
      chest.sprite.setAlpha(1);
      chest.glow.setAlpha(0);
      return;
    }
    const wave = (Math.sin(time / 180) + 1) / 2;
    const tint = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0xfff1b0),
      Phaser.Display.Color.ValueToColor(0x7ad7ff),
      100,
      Math.round(wave * 100),
    );
    chest.sprite.setTint(Phaser.Display.Color.GetColor(tint.r, tint.g, tint.b));
    chest.sprite.setAlpha(0.78 + wave * 0.22);
    chest.glow.setFillStyle(0xf0c36a, 0.12 + wave * 0.22);
    chest.glow.setScale(0.9 + wave * 0.35);
  }

  private tryOpenChest(worldX: number, worldY: number): boolean {
    if (this.tryOpenStashChest(worldX, worldY)) return true;
    const chest = this.chest;
    if (!chest || !this.player.alive || !chest.glowing || chest.opened) return false;
    const clickDistance = Math.hypot(chest.x - worldX, chest.y - worldY);
    const playerDistance = Math.hypot(chest.x - this.player.sprite.x, chest.y - this.player.sprite.y);
    if (clickDistance > CHEST_CLICK_RADIUS || playerDistance > CHEST_RANGE) return false;
    if(this.usesGoServer){void this.goAction('chest');return true}
    chest.opened = true;
    chest.glowing = false;
    chest.sprite.setTexture('chest_full_open_anim_f0');
    chest.sprite.clearTint();
    chest.sprite.setAlpha(1);
    chest.glow.setAlpha(0);
    this.placeArmor(chest.x, chest.y + 18);
    showOutcome('Из сундука выпала броня');
    return true;
  }

  private tryOpenStashChest(worldX: number, worldY: number): boolean {
    const chest = this.stashChest;
    if (!chest || !this.player.alive) return false;
    const clickDistance = Math.hypot(chest.x - worldX, chest.y - worldY);
    const playerDistance = Math.hypot(chest.x - this.player.sprite.x, chest.y - this.player.sprite.y);
    if (clickDistance > CHEST_CLICK_RADIUS + 8 || playerDistance > PORTAL_RANGE) return false;
    void openStash();
    return true;
  }

  private refreshZoneLabel(): void {
    if (this.mapId !== FOREST_MAP_ID || !this.player) {
      setZoneLabel(null);
      return;
    }
    setZoneLabel(zoneAtWorld(this.player.sprite.x, this.player.sprite.y).name);
  }

  private placeArmor(x: number, y: number): void {
    const label = this.makeItemLabel(x, y, 'Броня', false);
    this.groundItems.push({ kind: 'armor', weapon: null, unique: false, count: 1, x, y, label });
  }

  private placeDoor(x: number, y: number): void {
    const def = PROPS.door;
    const sprite = this.add.image(x, y + def.offsetY, def.texture).setDepth(y + def.depthBias).setScale(def.scale);
    const glow = this.add.circle(x, y + def.offsetY, 12, 0xf0c36a, 0).setDepth(y + def.depthBias - 1);
    this.doors.push({ sprite, glow, x, y, active: false });
  }

  private activateDoors(): void {
    for (const door of this.doors) door.active = true;
  }

  private refreshDoors(time: number): void {
    for (const door of this.doors) {
      if (!door.active) {
        door.sprite.clearTint();
        door.sprite.setAlpha(1);
        door.glow.setAlpha(0);
        continue;
      }
      const wave = (Math.sin(time / 180) + 1) / 2;
      const tint = Phaser.Display.Color.Interpolate.ColorWithColor(
        Phaser.Display.Color.ValueToColor(0xfff1b0),
        Phaser.Display.Color.ValueToColor(0x7ad7ff),
        100,
        Math.round(wave * 100),
      );
      door.sprite.setTint(Phaser.Display.Color.GetColor(tint.r, tint.g, tint.b));
      door.sprite.setAlpha(0.78 + wave * 0.22);
      door.glow.setFillStyle(0xf0c36a, 0.12 + wave * 0.22);
      door.glow.setScale(0.9 + wave * 0.35);
    }
  }

  private tryUseDoor(worldX: number, worldY: number): boolean {
    if (!this.player.alive || this.enteringDoor) return false;
    if (isTestArenaMap(this.mapId)) {
      const door = this.doors.find((candidate) => {
        const clickDistance = Math.hypot(candidate.x - worldX, candidate.y - worldY);
        const playerDistance = Math.hypot(candidate.x - this.player.sprite.x, candidate.y - this.player.sprite.y);
        return clickDistance <= DOOR_CLICK_RADIUS && playerDistance <= DOOR_RANGE;
      });
      if (!door) return false;
      this.openTestArenaMenu();
      return true;
    }
    if (!this.nextRoomId) return false;
    const door = this.doors.find((candidate) => {
      if (!candidate.active) return false;
      const clickDistance = Math.hypot(candidate.x - worldX, candidate.y - worldY);
      const playerDistance = Math.hypot(candidate.x - this.player.sprite.x, candidate.y - this.player.sprite.y);
      return clickDistance <= DOOR_CLICK_RADIUS && playerDistance <= DOOR_RANGE;
    });
    if (!door) return false;
    void this.enterNextRoom();
    return true;
  }

  private async enterNextRoom(): Promise<void> {
    if (!this.nextRoomId || this.enteringDoor) return;
    if(this.usesGoServer)return this.goTravel(this.nextRoomId);
    this.enteringDoor = true;
    try {
      if (this.shared) await leaveWorld(!!this.raid);
      if (this.nextRoomId === SHARED_MAP_ID) markTutorialDone();
      const map = await fetchLocationMap(this.nextRoomId);
      this.registry.set('map', map);
      this.registry.set('keepProgress', true);
      this.registry.set('playerHp', this.player.hp);
      this.registry.set('progress', getProgress());
      this.registry.set('wakeX', undefined);
      this.registry.set('wakeY', undefined);
      this.registry.set('wakeFacing', undefined);
      const url = new URL(window.location.href);
      url.searchParams.set('map', map.id);
      window.history.replaceState(null, '', url);
      this.scene.restart();
    } catch (error) {
      this.enteringDoor = false;
      showOutcome(error instanceof Error ? error.message : 'Дверь не открылась.');
    }
  }

  private updateGroundTooltip(pointer: Phaser.Input.Pointer): void {
    const native = pointer.event as MouseEvent | undefined;
    const clientX = native?.clientX ?? pointer.x;
    const clientY = native?.clientY ?? pointer.y;
    if (isInventoryOpen() && document.elementFromPoint(clientX, clientY)?.closest('#inventory')) return;
    if (isAlchemyOpen() && document.elementFromPoint(clientX, clientY)?.closest('#alchemy')) return;
    if (isAnvilOpen() && document.elementFromPoint(clientX, clientY)?.closest('#anvil')) return;
    if (isGraveOpen() && document.elementFromPoint(clientX, clientY)?.closest('#grave-inventory')) return;
    if (isSkillTreeOpen() && document.elementFromPoint(clientX, clientY)?.closest('#skill-tree')) return;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const item = this.groundItems.find((candidate) => {
      const bounds = candidate.label.getBounds();
      return bounds.contains(world.x, world.y) || Math.hypot(candidate.x - world.x, candidate.y - world.y) <= PICKUP_CLICK_RADIUS;
    });
    if (!item) {
      hideItemTooltip();
      return;
    }
    const info = item.kind === 'armor'
      ? armorInfo()
      : item.kind === 'boots'
        ? bootsInfo()
        : item.kind === 'clump'
          ? clumpInfo()
          : item.kind === 'ear'
            ? earInfo()
            : item.kind === 'trophy'
              ? trophyInfo({ name: this.itemLabelText(item), trophy: item.trophy })
            : item.kind === 'wood'
              ? woodInfo(item.count)
              : item.kind === 'ore'
                ? oreInfo(item.count)
            : item.kind === 'ring' || !item.weapon
            ? ringInfo()
            : weaponInfo(item.weapon, item.unique);
    showItemTooltip(info, clientX, clientY);
  }

  private tryPickupAt(worldX: number, worldY: number): boolean {
    if (!this.player.alive) return false;

    const item = this.groundItems.find((candidate) => {
      const bounds = candidate.label.getBounds();
      const clickedLabel = bounds.contains(worldX, worldY);
      const clickDistance = Math.hypot(candidate.x - worldX, candidate.y - worldY);
      const playerDistance = Math.hypot(candidate.x - this.player.sprite.x, candidate.y - this.player.sprite.y);
      return (clickedLabel || clickDistance <= PICKUP_CLICK_RADIUS) && playerDistance <= PICKUP_RANGE;
    });
    if (!item) return false;
    if(this.usesGoServer){if(item.serverID)void this.goAction('pickup',item.serverID);return true}
    const stored = item.kind === 'ring'
      ? tryStoreRing()
      : item.kind === 'armor'
        ? tryStoreArmor()
        : item.kind === 'boots'
          ? tryStoreBoots()
          : item.kind === 'clump'
            ? tryStoreClump()
            : item.kind === 'ear'
              ? tryStoreEar()
              : item.kind === 'trophy' && item.trophy
                ? tryStoreTrophy(item.trophy)
              : item.kind === 'wood'
                ? this.storeGroundStack(item, tryStoreWood)
                : item.kind === 'ore'
                  ? this.storeGroundStack(item, tryStoreOre)
              : item.weapon !== null && tryStoreWeapon(item.weapon, item.unique);
    if (!stored) return false;

    if ((item.kind === 'wood' || item.kind === 'ore') && item.count > 0) {
      item.label.destroy();
      item.label = this.makeItemLabel(item.x, item.y, this.itemLabelText(item), false);
      hideItemTooltip();
      return true;
    }

    item.label.destroy();
    this.groundItems = this.groundItems.filter((candidate) => candidate !== item);
    hideItemTooltip();
    if (item.kind === 'armor' && this.mapId === 'training-arena') {
      this.nextRoomId = SHARED_MAP_ID;
      this.activateDoors();
      showOutcome('Дверь открыта. Подойдите и нажмите на неё');
    }
    return true;
  }

  private placeWall(map: LocationMap, x: number, y: number, hidden = false): void {
    const wall = this.walls.create(tileCenter(x), tileCenter(y), wallKey(map, x, y)) as Phaser.Physics.Arcade.Sprite;
    wall.setDepth(1);
    if (hidden) wall.setVisible(false);
    wall.refreshBody();
  }

  private placeProp(type: keyof typeof PROPS, x: number, y: number): void {
    const def = PROPS[type];
    if (def.solid) {
      const prop = this.walls.create(x, y + def.offsetY, def.texture) as Phaser.Physics.Arcade.Sprite;
      prop.setScale(def.scale);
      prop.setDepth(y + def.depthBias);
      prop.refreshBody();
      if (def.collision) {
        prop.body?.setSize(def.collision.width, def.collision.height);
        prop.body?.setOffset(def.collision.offsetX, def.collision.offsetY);
      }
      this.solidProps.push({ x, y });
      return;
    }

    if (def.animated) {
      const sprite = this.add.sprite(x, y + def.offsetY, def.texture).setDepth(y + def.depthBias).setScale(def.scale);
      sprite.play(def.animated);
      return;
    }

    this.add.image(x, y + def.offsetY, def.texture).setDepth(y + def.depthBias).setScale(def.scale);
  }

  private separateGoblins(): void {
    const alive = this.goblins.filter((goblin) => goblin.alive);
    for (let i = 0; i < alive.length; i += 1) {
      for (let j = i + 1; j < alive.length; j += 1) {
        const first = alive[i].sprite;
        const second = alive[j].sprite;
        const dx = second.x - first.x;
        const dy = second.y - first.y;
        const distance = Math.hypot(dx, dy);
        if (distance >= 12) continue;
        const push = (12 - distance) / 2 || 6;
        const nx = distance > 0 ? dx / distance : 1;
        const ny = distance > 0 ? dy / distance : 0;
        first.x -= nx * push;
        first.y -= ny * push;
        second.x += nx * push;
        second.y += ny * push;
      }
    }
  }

  private drawEnemyMarkers(): void {
    this.drawOreMarker();
    this.enemyMarkers.clear();
    const camera = this.cameras.main;
    const view = camera.worldView;
    const padLeft = 210 / camera.zoom;
    const padRight = 190 / camera.zoom;
    const padTop = 128 / camera.zoom;
    const padBottom = 110 / camera.zoom;
    const size = 14 / camera.zoom;

    for (const goblin of this.goblins) {
      if (!goblin.alive) continue;
      this.drawOneEnemyMarker(goblin.sprite.x, goblin.sprite.y, view, padLeft, padRight, padTop, padBottom, size, camera.zoom, 0x7dba6a);
    }
    const nearby = new Map<string,{enemy:ForestEnemy,d:number}>();
    if(this.usesGoServer){
      for(const [id,enemy] of this.actors){
        if(!enemy.alive)continue;
        const key=id.split(':',1)[0];
        const d=Math.hypot(enemy.sprite.x-this.player.sprite.x,enemy.sprite.y-this.player.sprite.y);
        if(d<=520&&d<(nearby.get(key)?.d??Infinity))nearby.set(key,{enemy,d});
      }
    }
    const enemies=this.usesGoServer?[...nearby.values()].sort((a,b)=>a.d-b.d).slice(0,4).map(p=>p.enemy):this.forestEnemies;
    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      if (Math.hypot(enemy.sprite.x - this.player.sprite.x, enemy.sprite.y - this.player.sprite.y) > 520) continue;
      const color = packDef(enemy.kind)?.markerColor ?? (enemy.kind === 'slime' ? 0x8be04a : enemy.kind === 'goblin' ? 0x7dba6a : enemy.kind === 'orc_shaman' ? 0x6ec8ff : 0xd27a4a);
      this.drawOneEnemyMarker(enemy.sprite.x, enemy.sprite.y, view, 14 / camera.zoom, 14 / camera.zoom, 14 / camera.zoom, 14 / camera.zoom, size, camera.zoom, color);
    }
  }

  private drawOreMarker():void{
    const g=this.oreMarker.clear(),player=this.player.sprite;
    if(!this.forest)return;
    let closest:typeof this.forest.veins[number]|undefined,d=30*TILE;
    for(const v of this.forest.veins){
      if(!v.alive||v.hp<=0)continue;
      const distance=Math.hypot(v.x-player.x,v.y-16-player.y);
      if(distance<=d){closest=v;d=distance}
    }
    if(!closest)return;
    const {worldView:view,zoom}=this.cameras.main;
    const dx=closest.x-view.centerX,dy=closest.y-16-view.centerY;
    const scale=Math.max(1,Math.abs(dx)/(view.width/2-28/zoom),Math.abs(dy)/(view.height/2-40/zoom));
    const x=view.centerX+dx/scale,y=view.centerY+dy/scale;
    const above=scale===1&&y-view.top>40+16/zoom;
    g.setPosition(x,above?y-30:y).setScale(1/zoom);
    const angle=above?Math.PI/2:Math.atan2(dy,dx);
    const a=Math.cos(angle),b=Math.sin(angle);
    g.fillStyle(0x09232e,.94).fillCircle(0,0,14);
    g.lineStyle(2,0x67e9ff).strokeCircle(0,0,14);
    g.fillStyle(0x67e9ff).fillTriangle(a*23,b*23,a*16-b*5,b*16+a*5,a*16+b*5,b*16-a*5);
    g.fillStyle(0xabf8ff).fillTriangle(-8,0,0,-10,0,10);
    g.fillStyle(0x32b5e6).fillTriangle(8,0,0,-10,0,10);
    g.fillStyle(0xffffff).fillTriangle(-8,0,0,-10,-3,0);
  }

  private drawOneEnemyMarker(
    spriteX: number,
    spriteY: number,
    view: Phaser.Geom.Rectangle,
    padLeft: number,
    padRight: number,
    padTop: number,
    padBottom: number,
    size: number,
    zoom: number,
    color: number,
  ): void {
    const fullyVisible = spriteX > view.x + 8
      && spriteX < view.right - 8
      && spriteY > view.y + 8
      && spriteY < view.bottom - 8;
    if (fullyVisible) return;
    const x = Phaser.Math.Clamp(spriteX, view.x + padLeft, view.right - padRight);
    const y = Phaser.Math.Clamp(spriteY, view.y + padTop, view.bottom - padBottom);
    const angle=Math.atan2(spriteY-view.centerY,spriteX-view.centerX);
    const dx=Math.cos(angle)*size,dy=Math.sin(angle)*size;
    const triangle:[number,number,number,number,number,number]=[
      x+dx,y+dy,x-dx*.65-dy*.65,y-dy*.65+dx*.65,x-dx*.65+dy*.65,y-dy*.65-dx*.65
    ];
    this.enemyMarkers.fillStyle(color, 1).fillTriangle(...triangle);
    this.enemyMarkers.lineStyle(2 / zoom, 0xfff4d2, 1).strokeTriangle(...triangle);
  }

  private applyArrowHits(): void {
    if (!this.shared || this.raid) return;
    const arrows = this.arrows.getChildren() as Phaser.Physics.Arcade.Image[];
    for (const arrow of arrows) {
      if (!arrow.active) continue;
      for (const remote of this.remotes.values()) {
        if (remote.hp <= 0) continue;
        if (this.playerInSafeZone() || this.pointInSafeZone(remote.sprite.x, remote.sprite.y)) continue;
        if (Math.hypot(arrow.x - remote.sprite.x, arrow.y - remote.sprite.y) > 12) continue;
        this.reportHit(remote.login, Number(arrow.getData('damage') ?? WEAPONS.bow.damage), Number(arrow.getData('seq') ?? 0));
        const angle = Number(arrow.getData('angle') ?? 0);
        this.showHitMark(remote.sprite.x, remote.sprite.y, angle);
        arrow.destroy();
        break;
      }
    }
  }

  private reportHit(login: string, damage: number, seq: number): void {
    if (!this.shared || this.raid || seq <= 0) return;
    if (this.pendingHits.some((hit) => hit.target === login && hit.seq === seq)) return;
    const item = getActiveItem();
    this.pendingHits.push({
      target: login,
      damage,
      seq,
      suffix: item?.suffix,
      suffixValue: item?.suffixValue,
      burn: item?.weapon === 'firestaff' ? item.damage : undefined,
    });
  }

  private pushWorld(time: number): void {
    if (!this.shared || this.enteringDoor) return;
    // Capture the item before a pending request can delay this attack past a slot change.
    const pending = this.pendingAttack;
    if (this.raid && pending && !pending.weapon) {
      const weapon = this.player.weapon;
      const def = WEAPONS[weapon];
      const item = getActiveItem();
      pending.weapon = weapon;
      pending.suffix = item?.suffix;
      pending.suffixValue = item?.suffixValue;
      pending.rare = item?.quality === 'rare';
      pending.burn = item?.damage ?? def.damage;
      pending.damage = skillWeaponDamage(weapon);
      pending.cooldown = this.player.cooldownMs(weapon);
      pending.arc = def.style === 'circle' || def.style === 'shout' ? 2*Math.PI : def.slashArc;
      pending.speed = def.projSpeed ?? (weapon === 'firestaff' ? FIREBALL_SPEED : 220);
      pending.reach = pending.kind === 'melee' ? skillMeleeRange(def.meleeRange)
        : pending.speed*(def.projLife ?? (weapon === 'firestaff' ? 1400 : 900))/1000;
      this.raidQueue.push(pending);
      this.pendingAttack = null;
    }
    if (this.worldSocket && !this.worldSocket.open) this.worldSocket.connect();
    const urgent = Boolean(this.pendingAttack || this.pendingPierce || this.raidQueue.length) || this.pendingHits.length > 0;
    if (!urgent && time < this.worldTimer) return;
    const socketOpen = Boolean(this.worldSocket?.open);
    if ((!socketOpen || this.raid) && this.worldBusy) return;
    this.worldTimer = time + (socketOpen ? 33 : 80);
    const attack = this.raid ? this.raidQueue.shift() : this.pendingAttack;
    const pierce = this.pendingPierce;
    this.pendingPierce = undefined;
    const hits = this.pendingHits.splice(0);
    this.pendingAttack = null;
    const weapon = this.player.armed ? this.player.weapon : null;
    const vx = this.player.sprite.body?.velocity.x ?? 0;
    const vy = this.player.sprite.body?.velocity.y ?? 0;
    const state: LocalWorldState = {
      map: this.mapId,
      x: this.player.sprite.x,
      y: this.player.sprite.y,
      vx,
      vy,
      hp: this.player.hp,
      facing: this.player.facing,
      weapon,
      moving: Math.hypot(vx, vy) > 1,
      skills: getProgress().unlocked,
      reset: !this.worldJoined && this.player.alive,
      attack: attack ?? undefined,
      pierce,
      hits,
    };
    const scenePlayer = this.player;
    if (this.worldSocket?.sendState(state)) return;
    this.worldBusy = true;
    void syncWorld(state)
      .then((snapshot) => {
        if (!this.scene.isActive() || scenePlayer !== this.player || this.enteringDoor) return;
        this.worldJoined = true;
        this.applyWorldSnapshot(snapshot, time);
      })
      .catch(() => {
        if (scenePlayer !== this.player || this.enteringDoor) return;
        if (this.raid) showOutcome('Нет связи с логовом. Проверьте подключение.');
        if (pierce) this.pendingPierce = pierce;
        if (attack) {
          if (this.raid) this.raidQueue.unshift(attack);
          else this.pendingAttack = attack;
        }
        this.pendingHits.unshift(...hits);
      })
      .finally(() => {
        this.worldBusy = false;
      });
  }

  private applyWorldSnapshot(snapshot: Awaited<ReturnType<typeof syncWorld>>, time: number): void {
    if (!this.player) return;
    const serverTime = Number(snapshot.t) || Date.now();
    if (this.raid && serverTime < this.raidTime) return;
    if (this.raid) this.raidTime = serverTime;
    this.worldClock.observe(serverTime);
    if (this.raid && snapshot.raid) {
      this.raid.update(snapshot.raid,serverTime);
      const {x,y}=this.player.sprite;
      this.player.setMudSlow(snapshot.raid.pools?.some(m=>m.mud && m.own && Math.hypot(m.x-x,m.y-y)<=MUD_STAFF_RADIUS) ?? false);
      showOutcome(null);
    }
    if (snapshot.wake) {
      this.player.sprite.setPosition(snapshot.x, snapshot.y);
      this.player.sprite.body?.reset(snapshot.x, snapshot.y);
      this.player.facing = snapshot.facing < 0 ? -1 : 1;
    }
    if (snapshot.hp < this.player.hp) this.player.applyAuthoritativeHp(snapshot.hp, time);
    else if (snapshot.hp > this.player.hp && this.player.alive) this.player.hp = snapshot.hp;
    if (!this.player.alive) this.checkOutcome();

    const seen = new Set<string>();
    for (const state of snapshot.players) {
      seen.add(state.login);
      const remote = this.remotes.get(state.login);
      if (remote) remote.apply(state, this, serverTime);
      else this.remotes.set(state.login, new RemotePlayer(this, state, serverTime, !!this.raid));
    }
    for (const [login, remote] of this.remotes) {
      if (seen.has(login)) continue;
      remote.destroy();
      this.remotes.delete(login);
    }

    for (const shot of snapshot.shots) {
      const key = `${shot.login}:${shot.seq}`;
      if (this.seenShots.has(key)) continue;
      this.seenShots.add(key);
      if (shot.kind === 'fire') this.spawnRemoteFireball(shot.x, shot.y + CHARACTER_CENTER_Y, shot.aimX, shot.aimY);
      else this.spawnRemoteArrow(shot.x, shot.y + CHARACTER_CENTER_Y, shot.aimX, shot.aimY);
    }
    this.syncRemotePuddles(snapshot.puddles ?? [], serverTime);
    for (const swing of snapshot.swings) {
      const key = `${swing.login}:${swing.seq}`;
      if (this.seenSwings.has(key)) continue;
      this.seenSwings.add(key);
      this.remotes.get(swing.login)?.swing(this);
    }
  }

  private tryStaffAttack(time: number, aimX: number, aimY: number): void {
    if (!this.player.canAttack(time) || this.staffCastUntil > 0) return;
    const def = WEAPONS[this.player.weapon];
    if (this.player.weapon === 'firestaff' || def.style === 'cast') {
      const castMs = this.player.weapon === 'firestaff' ? FIRE_STAFF_CAST_MS : (def.castMs ?? 1000);
      this.staffCastUntil = time + castMs;
      this.staffCastWeapon = this.player.weapon;
      this.player.root(time, castMs);
      this.player.weaponSprite.setTint(this.player.weapon === 'icestaff' ? 0x8ec8e8 : this.player.weapon === 'wogolstaff' ? 0x8a7cff : this.player.weapon === 'ashstaff' ? 0x8a7a70 : 0xff8844);
      return;
    }
    const range = this.player.weapon === 'mudstaff' ? MUD_STAFF_RANGE : POISON_STAFF_RANGE;
    const distance = Math.hypot(aimX - this.player.sprite.x, aimY - this.player.sprite.y);
    if (distance > range) {
      showOutcome(this.player.weapon === 'mudstaff' ? 'Слишком далеко для грязевого посоха.' : 'Слишком далеко для ядовитой палки.');
      return;
    }
    this.player.startCooldown(time);
    const item = getActiveItem();
    if (this.player.weapon === 'mudstaff') {
      if (this.raid) this.pendingAttack = {seq: ++this.worldSeq, kind: 'puddle', aimX, aimY};
      else this.placeMudStaffMark(aimX, aimY, time);
      return;
    }
    if (!this.raid) this.placePoisonMark(aimX, aimY, time, true, item?.suffix, item?.suffixValue);
    if (this.shared) {
      this.worldSeq += 1;
      this.pendingAttack = {
        seq: this.worldSeq,
        kind: 'puddle',
        aimX,
        aimY,
        suffix: item?.suffix,
        suffixValue: item?.suffixValue,
      };
    }
  }

  private updateStaffCast(time: number): void {
    if (this.staffCastUntil <= 0) return;
    const casting = this.staffCastWeapon ?? 'firestaff';
    if (!this.player.alive || this.player.weapon !== casting) {
      this.staffCastUntil = 0;
      this.staffCastWeapon = null;
      this.player.clearRoot();
      this.player.weaponSprite.clearTint();
      return;
    }
    if (time < this.staffCastUntil) return;
    this.staffCastUntil = 0;
    this.staffCastWeapon = null;
    this.player.clearRoot();
    this.player.weaponSprite.clearTint();
    this.player.startCooldown(time);
    const aim = this.staffCastAim();
    if (this.raid) {
      this.pendingAttack = {seq: ++this.worldSeq, kind: casting === 'firestaff' ? 'fire' : 'bow', aimX: aim.x, aimY: aim.y};
      return;
    }
    if (casting === 'firestaff') {
      const ball = this.player.shootFireball(this, aim.x, aim.y);
      const angle = Number(ball.getData('angle'));
      const body = ball.body as Phaser.Physics.Arcade.Body;
      body.setVelocity(Math.cos(angle) * FIREBALL_SPEED, Math.sin(angle) * FIREBALL_SPEED);
      if (this.shared) {
        this.worldSeq += 1;
        ball.setData('seq', this.worldSeq);
        this.pendingAttack = {
          seq: this.worldSeq,
          kind: 'fire',
          aimX: aim.x,
          aimY: aim.y,
        };
      }
      this.playerFireballs.push(ball);
      return;
    }
    const def = WEAPONS[casting];
    const shot = this.player.shootProjectile(this, aim.x, aim.y, def);
    shot.setData('damage', skillWeaponDamage(casting));
    shot.setData('weapon', casting);
    if (this.shared) {
      this.worldSeq += 1;
      shot.setData('seq', this.worldSeq);
      this.pendingAttack = { seq: this.worldSeq, kind: 'bow', aimX: aim.x, aimY: aim.y };
    }
    const angle = Number(shot.getData('angle'));
    const body = shot.body as Phaser.Physics.Arcade.Body;
    body.setVelocity(Math.cos(angle) * (def.projSpeed ?? 170), Math.sin(angle) * (def.projSpeed ?? 170));
    this.playerShots.push(shot);
  }

  private applyPlayerFireballHits(time: number): void {
    this.playerFireballs = this.playerFireballs.filter((ball) => ball.active);
    for (const ball of this.playerFireballs) {
      if (!ball.active) continue;
      if (this.forest?.hitsWall(ball.x, ball.y) || this.arenaBlocked(ball.x, ball.y) || this.locationHitsWall(ball.x, ball.y)) {
        ball.destroy();
        continue;
      }
      const angle = Number(ball.getData('angle') ?? 0);
      let hit = false;
      for (const enemy of this.forestEnemies) {
        if (!enemy.alive || enemy.pacified) continue;
        if (Math.hypot(ball.x - enemy.sprite.x, ball.y - enemy.sprite.y) > 12) continue;
        this.applyFireStaffHit(enemy, time);
        this.showHitMark(enemy.sprite.x, enemy.sprite.y, angle);
        hit = true;
        break;
      }
      if (!hit) {
        for (const goblin of this.goblins) {
          if (!goblin.alive) continue;
          if (Math.hypot(ball.x - goblin.sprite.x, ball.y - goblin.sprite.y) > 12) continue;
          this.applyFireStaffHit(goblin, time);
          this.showHitMark(goblin.sprite.x, goblin.sprite.y, angle);
          hit = true;
          break;
        }
      }
      if (!hit && this.shared && !this.raid && !this.playerInSafeZone()) {
        for (const remote of this.remotes.values()) {
          if (remote.hp <= 0) continue;
          if (this.pointInSafeZone(remote.sprite.x, remote.sprite.y)) continue;
          if (Math.hypot(ball.x - remote.sprite.x, ball.y - remote.sprite.y) > 12) continue;
          this.reportHit(remote.login, 0, Number(ball.getData('seq') ?? 0));
          this.showHitMark(remote.sprite.x, remote.sprite.y, angle);
          hit = true;
          break;
        }
      }
      if (hit) ball.destroy();
    }
  }

  private applyPlayerShotHits(time: number): void {
    this.playerShots = this.playerShots.filter((shot) => shot.active);
    for (const shot of this.playerShots) {
      if (!shot.active) continue;
      if (this.forest?.hitsWall(shot.x, shot.y) || this.arenaBlocked(shot.x, shot.y) || this.locationHitsWall(shot.x, shot.y)) {
        shot.destroy();
        continue;
      }
      const weapon = String(shot.getData('weapon') ?? this.player.weapon) as WeaponId;
      const damage = Number(shot.getData('damage') ?? skillWeaponDamage(weapon));
      const angle = Number(shot.getData('angle') ?? 0);
      const hitTargets = shot.getData('hitTargets') as Set<object>;
      const item = shot.getData('sourceItem') as ReturnType<typeof getActiveItem>;
      let hit = false;
      for (const enemy of this.forestEnemies) {
        if (!enemy.alive || enemy.pacified) continue;
        if (hitTargets.has(enemy)) continue;
        if (Math.hypot(shot.x - enemy.sprite.x, shot.y - enemy.sprite.y) > 12) continue;
        const wasAlive = enemy.alive;
        this.hurtForestEnemy(enemy, damage, time);
        this.applyShotEffects(enemy, weapon, time, wasAlive, item);
        this.applyWeaponSuffix(enemy, time, item);
        this.showHitMark(enemy.sprite.x, enemy.sprite.y, angle);
        hit = true;
        hitTargets.add(enemy);
        if (weapon === 'wogolstaff') this.chainWogol(enemy.sprite.x, enemy.sprite.y, enemy, damage, time, item);
        break;
      }
      if (!hit) {
        for (const goblin of this.goblins) {
          if (!goblin.alive) continue;
          if (hitTargets.has(goblin)) continue;
          if (Math.hypot(shot.x - goblin.sprite.x, shot.y - goblin.sprite.y) > 12) continue;
          const wasAlive = goblin.alive;
          this.hurtGoblin(goblin, damage, time);
          this.applyShotEffects(goblin, weapon, time, wasAlive, item);
          this.applyWeaponSuffix(goblin, time, item);
          this.showHitMark(goblin.sprite.x, goblin.sprite.y, angle);
          hit = true;
          hitTargets.add(goblin);
          if (weapon === 'wogolstaff') this.chainWogol(goblin.sprite.x, goblin.sprite.y, goblin, damage, time, item);
          break;
        }
      }
      if (!hit && this.shared && !this.raid && !this.playerInSafeZone()) {
        for (const remote of this.remotes.values()) {
          if (hitTargets.has(remote) || remote.hp <= 0) continue;
          if (this.pointInSafeZone(remote.sprite.x, remote.sprite.y)) continue;
          if (Math.hypot(shot.x - remote.sprite.x, shot.y - remote.sprite.y) > 12) continue;
          hitTargets.add(remote);
          this.reportHit(remote.login, damage, Number(shot.getData('seq') ?? 0));
          this.showHitMark(remote.sprite.x, remote.sprite.y, angle);
          hit = true;
          break;
        }
      }
      if (!hit) continue;
      const pierce = Number(shot.getData('pierce') ?? 0);
      if (pierce > 0) {
        shot.setData('pierce', pierce - 1);
        const body = shot.body as Phaser.Physics.Arcade.Body;
        const speed = Math.hypot(body.velocity.x, body.velocity.y) || 280;
        this.time.delayedCall(Math.round((TILE * 2) / speed * 1000), () => {
          if (shot.active) shot.destroy();
        });
      } else {
        shot.destroy();
      }
    }
  }

  private applyShotEffects(
    target: {
      alive: boolean;
      applySuffix: (suffix: 'burn' | 'poison' | 'bleed' | 'shock', value: number, now: number) => void;
      applySlow: (now: number, factor: number, durationMs: number) => void;
    },
    weapon: WeaponId,
    time: number,
    wasAlive: boolean,
    item: ReturnType<typeof getActiveItem>,
  ): void {
    if (weapon === 'blowgun') target.applySuffix('poison', item?.quality === 'rare' ? 4 : 2, time);
    if (weapon === 'icestaff') target.applySlow(time, 0.6, 1600);
    if (weapon === 'ashstaff' && wasAlive && !target.alive) this.player.heal(4);
  }

  private chainWogol(x: number, y: number, source: ForestEnemy | Goblin, damage: number, time: number, item: ReturnType<typeof getActiveItem>): void {
    let best: ForestEnemy | Goblin | null = null;
    let bestDist = 72;
    for (const enemy of [...this.forestEnemies, ...this.goblins]) {
      if (!enemy.alive || (enemy instanceof ForestEnemy && enemy.pacified) || enemy === source) continue;
      const dist = Math.hypot(enemy.sprite.x - x, enemy.sprite.y - y);
      if (dist >= bestDist) continue;
      best = enemy;
      bestDist = dist;
    }
    if (!best) return;
    const chainDamage = Math.max(1, Math.round(damage / 2));
    if (best instanceof Goblin) this.hurtGoblin(best, chainDamage, time);
    else this.hurtForestEnemy(best, chainDamage, time);
    best.applySuffix('shock', item?.quality === 'rare' ? 3 : 2, time);
    this.showHitMark(best.sprite.x, best.sprite.y, 0);
  }

  private placeMudStaffMark(x: number, y: number, time: number): void {
    const circle = this.add.circle(x, y, MUD_STAFF_RADIUS, 0x6a5340, 0.42);
    circle.setStrokeStyle(1, 0x8a6a48, 0.8);
    circle.setDepth(8);
    this.mudStaffMarks.push({ x, y, until: time + MUD_STAFF_PUDDLE_MS, nextTickAt: time, circle });
  }

  private updateMudStaffMarks(time: number): void {
    this.mudStaffMarks = this.mudStaffMarks.filter((mark) => {
      if (time >= mark.until) {
        mark.circle.destroy();
        return false;
      }
      const inside = (px: number, py: number) => Math.hypot(px - mark.x, py - mark.y) <= MUD_STAFF_RADIUS;
      if (this.player.alive && inside(this.player.sprite.x, this.player.sprite.y)) this.player.setMudSlow(true);
      for (const enemy of this.forestEnemies) {
        if (!enemy.alive || enemy.pacified || !inside(enemy.sprite.x, enemy.sprite.y)) continue;
        enemy.applySlow(time, 0.55, 250);
      }
      for (const goblin of this.goblins) {
        if (!goblin.alive || !inside(goblin.sprite.x, goblin.sprite.y)) continue;
        goblin.applySlow(time, 0.55, 250);
      }
      if (time >= mark.nextTickAt) {
        mark.nextTickAt = time + 1000;
        if (this.player.alive && inside(this.player.sprite.x, this.player.sprite.y) && (isFightArenaMap(this.mapId) || !this.playerInSafeZone())) {
          this.player.takeDamage(1, time);
        }
        for (const enemy of this.forestEnemies) {
          if (!enemy.alive || enemy.pacified || !inside(enemy.sprite.x, enemy.sprite.y)) continue;
          this.hurtForestEnemy(enemy, 1, time);
        }
        for (const goblin of this.goblins) {
          if (!goblin.alive || !inside(goblin.sprite.x, goblin.sprite.y)) continue;
          this.hurtGoblin(goblin, 1, time);
        }
        this.checkOutcome();
      }
      return true;
    });
  }

  private applyFireStaffHit(target: { alive: boolean; applySuffix: (suffix: 'burn' | 'poison' | 'bleed' | 'shock', value: number, now: number) => void }, time: number): void {
    const item = getActiveItem();
    const burn = item?.weapon === 'firestaff' ? (item.damage ?? WEAPONS.firestaff.damage) : WEAPONS.firestaff.damage;
    target.applySuffix('burn', burn, time);
    this.applyWeaponSuffix(target, time);
  }

  private placePoisonMark(
    x: number,
    y: number,
    time: number,
    local: boolean,
    suffix?: 'burn' | 'poison' | 'bleed' | 'shock',
    suffixValue?: number,
  ): void {
    const circle = this.add.circle(x, y, POISON_PUDDLE_RADIUS, 0xff3b3b, 0.28);
    circle.setStrokeStyle(1, 0xff6b6b, 0.7);
    circle.setDepth(8);
    this.poisonMarks.push({
      x,
      y,
      readyAt: time + POISON_PUDDLE_DELAY_MS,
      until: time + POISON_PUDDLE_DELAY_MS + POISON_PUDDLE_MS,
      nextTickAt: time + POISON_PUDDLE_DELAY_MS,
      suffix,
      suffixValue,
      circle,
      local,
    });
  }

  private updatePoisonMarks(time: number): void {
    this.poisonMarks = this.poisonMarks.filter((mark) => {
      if (time >= mark.until) {
        mark.circle.destroy();
        return false;
      }
      if (time >= mark.readyAt) {
        mark.circle.setFillStyle(0x3fbf4a, 0.38);
        mark.circle.setStrokeStyle(1, 0x8dff7a, 0.75);
      }
      if (!mark.local || this.shared || time < mark.readyAt || time < mark.nextTickAt) return true;
      mark.nextTickAt = time + 1000;
      this.applyPoisonPuddle(mark, time);
      return true;
    });
  }

  private applyPoisonPuddle(mark: { x: number; y: number; suffix?: 'burn' | 'poison' | 'bleed' | 'shock'; suffixValue?: number }, time: number): void {
    const inside = (x: number, y: number) => Math.hypot(x - mark.x, y - mark.y) <= POISON_PUDDLE_RADIUS;
    if (this.player.alive && inside(this.player.sprite.x, this.player.sprite.y) && (isFightArenaMap(this.mapId) || !this.playerInSafeZone())) {
      this.player.applySuffix('poison', POISON_PUDDLE_STACKS, time);
      if (mark.suffix && mark.suffixValue) this.player.applySuffix(mark.suffix, mark.suffixValue, time);
    }
    for (const enemy of this.forestEnemies) {
      if (!enemy.alive || enemy.pacified || !inside(enemy.sprite.x, enemy.sprite.y)) continue;
      enemy.applySuffix('poison', POISON_PUDDLE_STACKS, time);
      if (mark.suffix && mark.suffixValue) enemy.applySuffix(mark.suffix, mark.suffixValue, time);
    }
    for (const goblin of this.goblins) {
      if (!goblin.alive || !inside(goblin.sprite.x, goblin.sprite.y)) continue;
      goblin.applySuffix('poison', POISON_PUDDLE_STACKS, time);
      if (mark.suffix && mark.suffixValue) goblin.applySuffix(mark.suffix, mark.suffixValue, time);
    }
    this.checkOutcome();
  }

  private syncRemotePuddles(puddles: Array<{ login: string; seq: number; x: number; y: number; readyAt: number; until: number }>, serverTime: number): void {
    const seen = new Set<string>();
    for (const puddle of puddles) {
      const key = `${puddle.login}:${puddle.seq}`;
      seen.add(key);
      let circle = this.remotePuddles.get(key);
      if (!circle) {
        circle = this.add.circle(puddle.x, puddle.y, POISON_PUDDLE_RADIUS, 0xff3b3b, 0.28);
        circle.setStrokeStyle(1, 0xff6b6b, 0.7);
        circle.setDepth(8);
        this.remotePuddles.set(key, circle);
      }
      if (serverTime >= puddle.readyAt) {
        circle.setFillStyle(0x3fbf4a, 0.38);
        circle.setStrokeStyle(1, 0x8dff7a, 0.75);
      }
    }
    for (const [key, circle] of this.remotePuddles) {
      if (seen.has(key)) continue;
      circle.destroy();
      this.remotePuddles.delete(key);
    }
  }

  private spawnRemoteFireball(x: number, y: number, aimX: number, aimY: number): void {
    const ball = this.add.image(x, y, 'fireball');
    ball.setOrigin(0.5, 0.5);
    ball.setScale(0.7);
    ball.setDepth(1000);
    const angle = Math.atan2(aimY - y, aimX - x);
    ball.setRotation(angle);
    this.tweens.add({
      targets: ball,
      x: x + Math.cos(angle) * 238,
      y: y + Math.sin(angle) * 238,
      duration: 1400,
      onComplete: () => ball.destroy(),
    });
  }

  private staffCastAim(): { x: number; y: number } {
    const pointer = this.input.activePointer;
    if (pointer.wasTouch) {
      return {
        x: this.player.sprite.x + this.player.lastDirX * 40,
        y: this.player.sprite.y + CHARACTER_CENTER_Y + this.player.lastDirY * 40,
      };
    }
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    return { x: world.x, y: world.y };
  }

  private clearStaffEffects(): void {
    this.staffCastUntil = 0;
    this.staffCastWeapon = null;
    this.player?.clearRoot();
    for (const ball of this.playerFireballs) ball.destroy();
    this.playerFireballs = [];
    for (const shot of this.playerShots) shot.destroy();
    this.playerShots = [];
    for (const mark of this.mudStaffMarks) mark.circle.destroy();
    this.mudStaffMarks = [];
    for (const mark of this.poisonMarks) mark.circle.destroy();
    this.poisonMarks = [];
    for (const circle of this.remotePuddles.values()) circle.destroy();
    this.remotePuddles.clear();
  }

  private locationHitsWall(x: number, y: number): boolean {
    if (!this.locationMap) return false;
    return isWall(this.locationMap, Math.floor(x / TILE), Math.floor(y / TILE));
  }

  private spawnRemoteArrow(x: number, y: number, aimX: number, aimY: number): void {
    const arrow = this.add.image(x, y, 'weapon_arrow');
    arrow.setOrigin(0.5, 0.5);
    arrow.setScale(0.48);
    arrow.setDepth(1000);
    const angle = Math.atan2(aimY - y, aimX - x);
    arrow.setRotation(angle + Math.PI / 2);
    this.tweens.add({
      targets: arrow,
      x: x + Math.cos(angle) * 198,
      y: y + Math.sin(angle) * 198,
      duration: 900,
      onComplete: () => arrow.destroy(),
    });
  }

  private goblinFromPair(first: unknown, second: unknown): Goblin | null {
    for (const candidate of [first, second]) {
      const goblin = this.goblins.find((item) => item.sprite === candidate);
      if (goblin) return goblin;
    }
    return null;
  }

  private arrowFromPair(first: unknown, second: unknown): Phaser.Physics.Arcade.Image | null {
    for (const candidate of [first, second]) {
      if (candidate instanceof Phaser.Physics.Arcade.Image && candidate.texture.key === 'weapon_arrow') {
        return candidate;
      }
    }
    return null;
  }

  private updateForestEnemies(time: number, delta: number): void {
    if (this.mapId !== FOREST_MAP_ID && !isFightArenaMap(this.mapId)) return;
    if (this.mapId === FOREST_MAP_ID && !this.forestLink) {
      this.cullCrowdedChunks(time);
      this.refreshForestSpawns(time);
    }
    const warriors = this.forestEnemies.filter((enemy) => enemy.kind === 'orc_warrior' && !enemy.pacified);
    const playerSafe = this.player.alive && this.playerInSafeZone();
    const arena = isFightArenaMap(this.mapId);
    const playerInMud = this.mudPuddles.some((puddle) => Math.hypot(puddle.x - this.player.sprite.x, puddle.y - this.player.sprite.y) <= 18)
      || this.mudStaffMarks.some((mark) => Math.hypot(mark.x - this.player.sprite.x, mark.y - this.player.sprite.y) <= MUD_STAFF_RADIUS);
    this.player.setMudSlow(this.player.alive && playerInMud && (arena || !this.playerInSafeZone()));
    const packWorld: EnemyPackWorld = {
      playerLookX: this.player.lastDirX,
      playerLookY: this.player.lastDirY,
      playerSlowed: this.player.isSlowed(time),
      playerRooted: this.player.isRooted(time),
      playerInMud,
      bones: this.bones,
      spits: this.spits,
    };
    for (const enemy of this.forestEnemies) {
      if(enemy.replica){
        enemy.predict(time,delta);
        continue;
      }
      enemy.update(
        this,
        this.player.sprite,
        delta,
        time,
        this.player.alive,
        warriors,
        this.slimeTrails,
        this.fireballs,
        (x, y) => (arena ? this.arenaBlocked(x, y) : this.forestBlocked(x, y)),
        this.forestEnemies,
        arena ? false : this.enemyTouchesSafeZone(enemy),
        arena ? false : playerSafe,
        packWorld,
      );
      if (enemy.wantsHowl(time)) this.applyWogolHowl(enemy, time);
      const healed = enemy.consumeHeal();
      if (healed?.alive) {
        healed.heal(4);
        this.showHitMark(healed.sprite.x, healed.sprite.y, 0);
      }
      if ((enemy.kind === 'orc_warrior' || packDef(enemy.kind)) && enemy.wantsStrike(time) && this.player.alive && (arena || !this.playerInSafeZone())) {
        const hit = enemy.meleeHit();
        const distance = Math.hypot(enemy.sprite.x - this.player.sprite.x, enemy.sprite.y - this.player.sprite.y);
        if (distance <= hit.range) this.applyPackStrike(enemy, hit, time);
      }
    }
    this.applyForestArrowHits(time);
    this.applyFireballHits(time);
    this.applyPackShots(time);
  }

  private refreshForestSpawns(time: number): void {
    if (!this.forestMobsReady) return;
    this.forestSpawns.forEach((spawn, index) => {
      const kinds = this.spawnKindsFor(spawn.x, spawn.y);
      if (!kinds || this.pointInSafeZone(spawn.x, spawn.y) || zoneBlocksSpawns(zoneAtWorld(spawn.x, spawn.y).id)) {
        if (spawn.enemies.length > 0) {
          for (const enemy of spawn.enemies) {
            this.forestGone.push(`${enemy.spawnId}:${enemy.slot}`);
            enemy.destroy();
          }
          this.forestEnemies = this.forestEnemies.filter((enemy) => !spawn.enemies.includes(enemy));
          spawn.enemies = [];
        }
        return;
      }
      const living = spawn.enemies.filter((enemy) => enemy.alive);
      if (living.length > 0) return;
      if (spawn.enemies.length > 0) {
        for (const enemy of spawn.enemies) {
          this.forestGone.push(`${enemy.spawnId}:${enemy.slot}`);
          enemy.destroy();
        }
        this.forestEnemies = this.forestEnemies.filter((enemy) => !spawn.enemies.includes(enemy));
        spawn.enemies = [];
        if (spawn.readyAt === 0) spawn.readyAt = time + FOREST_RESPAWN_MS;
      }
      if (time < spawn.readyAt) return;
      const count = 1 + (Math.abs(hashSpawn(spawn.id)) % 5);
      for (let slot = 0; slot < count; slot += 1) {
        const kind = kinds[(index + slot) % kinds.length];
        const angle = (Math.PI * 2 * slot) / count;
        const radius = count === 1 ? 0 : 18;
        const enemy = new ForestEnemy(this, kind, spawn.x + Math.cos(angle) * radius, spawn.y + Math.sin(angle) * radius, spawn.id, spawn.x, spawn.y, slot, this.spawnElite(spawn.x, spawn.y, kind));
        this.physics.add.collider(enemy.sprite, this.walls);
        spawn.enemies.push(enemy);
        this.forestEnemies.push(enemy);
      }
      spawn.readyAt = 0;
    });
  }

  private async loadForestMobs(): Promise<void> {
    const sceneForest=this.forest;
    try {
      const saved = await fetchForestMobs();
      if (!this.scene.isActive() || this.mapId !== FOREST_MAP_ID || sceneForest!==this.forest) return;
      if(saved?.shared){
        this.forestLink=new ForestLink(this,m=>{
          const spawn=this.forestSpawns.find(s=>s.id===m.spawnId);
          if(!spawn)return null;
          const enemy=new ForestEnemy(this,m.kind,m.x,m.y,m.spawnId,spawn.x,spawn.y,m.slot,this.spawnElite(spawn.x,spawn.y,m.kind));
          enemy.restore(m.x,m.y,m.hp);
          this.physics.add.collider(enemy.sprite,this.walls);
          this.forestEnemies.push(enemy);
          return enemy;
        },enemy=>{
          this.forestEnemies=this.forestEnemies.filter(e=>e!==enemy);
          enemy.destroy();
        },enemy=>this.rewardForestKill(enemy),(players,stamp)=>{
          this.worldClock.observe(stamp);
          for(const state of players){
            const remote=this.remotes.get(state.login);
            if(remote)remote.apply(state,this,stamp);
            else this.remotes.set(state.login,new RemotePlayer(this,state,stamp,true));
          }
          for(const [login,remote] of this.remotes)if(!players.some(p=>p.login===login)){
            remote.destroy();
            this.remotes.delete(login);
          }
        });
        return;
      }
      if (saved) this.restoreForestMobs(saved);
    } catch {
      if(this.scene.isActive() && this.forest===sceneForest){
        this.time.delayedCall(1500,()=>void this.loadForestMobs());
      }
      return;
    }
    this.forestMobsReady = true;
    this.nextForestSaveAt = this.time.now + 800;
    this.refreshForestSpawns(this.time.now);
  }

  private restoreForestMobs(saved: ForestMobState): void {
    const spawnIds = new Set(this.forestSpawns.map((spawn) => spawn.id));
    for (const mob of saved.mobs) {
      if (!spawnIds.has(mob.spawnId)) this.forestGone.push(mob.id);
    }
    for (const spawn of this.forestSpawns) {
      const timer = saved.spawns.find((item) => item.id === spawn.id);
      if (timer) spawn.readyAt = this.time.now + timer.readyInMs;
      const allowed = this.spawnKindsFor(spawn.x, spawn.y);
      const savedHere = saved.mobs.filter((mob) => mob.spawnId === spawn.id);
      if (!allowed || this.pointInSafeZone(spawn.x, spawn.y) || zoneBlocksSpawns(zoneAtWorld(spawn.x, spawn.y).id)) {
        for (const mob of savedHere) this.forestGone.push(mob.id);
        continue;
      }
      const kinds = new Set<ForestEnemyKind>(allowed);
      const mobs = savedHere.filter((mob) => mob.hp > 0 && kinds.has(mob.kind));
      for (const mob of savedHere) {
        if (mob.hp <= 0 || !kinds.has(mob.kind)) this.forestGone.push(mob.id);
      }
      for (const mob of mobs) {
        const elite = this.spawnElite(spawn.x, spawn.y, mob.kind);
        const enemy = new ForestEnemy(this, mob.kind, mob.x, mob.y, spawn.id, spawn.x, spawn.y, mob.slot, elite);
        const pack = packDef(mob.kind);
        let hp = mob.hp;
        if (elite && pack && hp <= pack.hp) hp = Math.round(hp * (mob.kind === 'ogre' ? 5 : 2));
        enemy.restore(mob.x, mob.y, hp);
        this.physics.add.collider(enemy.sprite, this.walls);
        spawn.enemies.push(enemy);
        this.forestEnemies.push(enemy);
      }
      if (mobs.length > 0) spawn.readyAt = 0;
    }
  }

  private async saveForestMobs(keepalive: boolean): Promise<void> {
    if (this.usesGoServer || this.mapId !== FOREST_MAP_ID || !this.forestMobsReady) return;
    const mobs = this.forestEnemies
      .filter((enemy) => enemy.alive && (enemy.moved || keepalive))
      .map((enemy) => ({
        id: `${enemy.spawnId}:${enemy.slot}`,
        spawnId: enemy.spawnId,
        slot: enemy.slot,
        kind: enemy.kind,
        x: enemy.sprite.x,
        y: enemy.sprite.y,
        hp: enemy.hp,
      }));
    const spawns = this.forestSpawns
      .filter((spawn) => spawn.enemies.every((enemy) => !enemy.alive) && spawn.readyAt > this.time.now)
      .map((spawn) => ({ id: spawn.id, readyInMs: Math.max(0, spawn.readyAt - this.time.now) }));
    const gone = [...new Set(this.forestGone)];
    if (mobs.length === 0 && spawns.length === 0 && gone.length === 0) return;
    try {
      await saveForestMobs({ mobs, spawns, gone }, keepalive);
      for (const enemy of this.forestEnemies) enemy.markSaved();
      this.forestGone = [];
    } catch {
      // The next save cycle retries moved mobs.
    }
  }

  private playerInSafeZone(): boolean {
    return this.pointInSafeZone(this.player.sprite.x, this.player.sprite.y);
  }

  private pointInSafeZone(x: number, y: number): boolean {
    return Boolean(this.village?.contains(x, y) || this.forest?.isRoad(x, y) || (this.mapId === FOREST_MAP_ID && zoneIsSafe(zoneAtWorld(x, y).id)));
  }

  private spawnKindsFor(x: number, y: number): ForestEnemyKind[] | null {
    const zone = zoneAtWorld(x, y);
    if (zoneBlocksSpawns(zone.id) || this.pointInSafeZone(x, y)) return null;
    if (zone.id === 'enchanted') return [...PACK_KINDS];
    return ['slime', 'orc_warrior', 'orc_shaman'];
  }

  private spawnElite(x: number, y: number, kind: ForestEnemyKind): boolean {
    return zoneAtWorld(x, y).id === 'enchanted' && isPackKind(kind);
  }

  private enemyTouchesSafeZone(enemy: ForestEnemy): boolean {
    const body = enemy.sprite.body as Phaser.Physics.Arcade.Body | null;
    const samples = body
      ? [
          { x: enemy.sprite.x, y: enemy.sprite.y },
          { x: body.center.x, y: body.center.y },
          { x: body.center.x, y: body.bottom },
          { x: body.left, y: body.bottom },
          { x: body.right, y: body.bottom },
          { x: body.left, y: body.top },
          { x: body.right, y: body.top },
        ]
      : [{ x: enemy.sprite.x, y: enemy.sprite.y }];
    return samples.some((point) => (
      this.pointInSafeZone(point.x, point.y)
      || Boolean(this.village?.onSafeStrip(point.x, point.y))
      || Boolean(this.forest?.touchesRoad(point.x, point.y, 12))
    ));
  }

  private arenaBlocked(x: number, y: number): boolean {
    if (!isFightArenaMap(this.mapId) || !this.locationMap) return false;
    return isWall(this.locationMap, Math.floor(x / TILE), Math.floor(y / TILE));
  }

  private startArena(): void {
    this.arenaWave = 0;
    this.arenaCleared = false;
    this.spawnArenaWave(this.time.now);
  }

  private startTestArena(): void {
    const snap = this.registry.get('testSnapshot') as { inventory: InventoryState; hp: number } | undefined;
    if (snap) {
      this.testSnapshot = snap;
      setInventorySaveSnapshot(snap.inventory);
    }
    this.activateDoors();
    showOutcome('Тестовая арена. Дверь сверху выбирает снаряжение и противников.', true);
  }

  private enterTestArena(): void {
    if(this.usesGoServer){void this.goTravel(TEST_ARENA_MAP_ID);return}
    const snapshot = { inventory: exportInventory(), hp: this.player.hp };
    this.testSnapshot = snapshot;
    this.registry.set('testSnapshot', snapshot);
    setInventorySaveSnapshot(snapshot.inventory);
    void this.travelTo(TEST_ARENA_MAP_ID);
  }

  private async leaveTestArena(dead: boolean): Promise<void> {
    const snap = this.testSnapshot ?? (this.registry.get('testSnapshot') as { inventory: InventoryState; hp: number } | undefined) ?? null;
    if (snap) {
      restoreInventory(snap.inventory);
      if (dead || !this.player.alive) this.player.hp = Math.max(1, snap.hp);
    }
    this.testSnapshot = null;
    this.registry.set('testSnapshot', undefined);
    setInventorySaveSnapshot(null);
    hideDeathScreen();
    this.finished = false;
    this.enteringDoor = false;
    await this.travelTo(FOREST_MAP_ID, tileCenter(48), tileCenter(200));
  }

  private openTestArenaMenu(): void {
    const menu = document.getElementById('test-arena-menu');
    if (!menu) return;
    menu.classList.remove('hidden');
    const close = () => menu.classList.add('hidden');
    document.getElementById('test-arena-close')!.onclick = close;
    document.getElementById('test-arena-apply')!.onclick = () => {
      const weapons = WEAPON_ORDER.filter((weapon) => menu.querySelector<HTMLInputElement>(`input[data-gear="${weapon}"]`)?.checked);
      applyTestLoadout({
        weapons,
        armor: Boolean(menu.querySelector<HTMLInputElement>('input[data-gear="armor"]')?.checked),
        boots: Boolean(menu.querySelector<HTMLInputElement>('input[data-gear="boots"]')?.checked),
        ring: Boolean(menu.querySelector<HTMLInputElement>('input[data-gear="ring"]')?.checked),
      });
      this.syncActiveWeapon();
      if(this.usesGoServer){
        const mobs=Object.fromEntries(TEST_ARENA_KINDS.map(kind=>[kind,Math.max(0,Math.min(30,Math.floor(Number(menu.querySelector<HTMLInputElement>('input[data-mob="'+kind+'"]')?.value)||0)))]));
        void command('world/action',{kind:'practice',map:this.mapId,mobs,weapon:getActiveWeapon()??'',boots:bootsEquipped(),ring:bowCooldownScale()<1}).catch(()=>showOutcome('Не удалось применить настройки арены.'));
      }else this.spawnTestEnemies(menu);
      close();
    };
  }

  private spawnTestEnemies(menu: HTMLElement): void {
    for (const enemy of this.forestEnemies) enemy.destroy();
    this.forestEnemies = [];
    const kinds: ForestEnemyKind[] = TEST_ARENA_KINDS;
    let slot = 0;
    for (const kind of kinds) {
      const count = Math.max(0, Math.min(30, Math.floor(Number(menu.querySelector<HTMLInputElement>(`input[data-mob="${kind}"]`)?.value) || 0)));
      for (let index = 0; index < count; index += 1) {
        const spot = arenaSpawnPoints(slot + 1)[slot % 12];
        const x = tileCenter(spot.x) + (slot % 3) * 8;
        const y = tileCenter(spot.y) + Math.floor(slot / 12) * 10;
        const enemy = new ForestEnemy(this, kind, x, y, `test-${kind}`, x, y, slot);
        enemy.arena = true;
        this.physics.add.collider(enemy.sprite, this.walls);
        this.forestEnemies.push(enemy);
        slot += 1;
      }
    }
  }

  private tryPierce(time: number, aimX: number, aimY: number): void {
    if (!this.player.armed || this.player.weapon !== 'longsword') return;
    if (time < this.pierceReadyAt || this.pierceUntil > time) return;
    this.pierceAngle = Math.atan2(aimY - this.player.sprite.y, aimX - this.player.sprite.x);
    this.player.root(time, 1000);
    this.pierceUntil = time + 1000;
    this.pierceReadyAt = time + 8000;
    const pose = this.piercePose();
    this.pierceShadow?.destroy();
    this.pierceShadow = this.add.rectangle(pose.x, pose.y, PIERCE_WIDTH, pose.length, 0xff3b3b, 0)
      .setStrokeStyle(2, 0xff3b3b, 0.9)
      .setRotation(this.pierceAngle + Math.PI / 2)
      .setDepth(pose.y + 4);
  }

  private updatePierce(time: number): void {
    if (this.pierceUntil <= 0 || time < this.pierceUntil) return;
    this.pierceUntil = 0;
    this.pierceShadow?.destroy();
    this.pierceShadow = null;
    const pose = this.piercePose();
    const flash = this.add.rectangle(pose.x, pose.y, PIERCE_WIDTH, pose.length, 0xff3b3b, 0.55).setRotation(this.pierceAngle + Math.PI / 2).setDepth(pose.y + 3);
    this.tweens.add({ targets: flash, alpha: 0, duration: 280, onComplete: () => flash.destroy() });
    if (this.raid) {
      const item = getActiveItem();
      this.pendingPierce = {angle:this.pierceAngle, suffix:item?.suffix, suffixValue:item?.suffixValue};
      return;
    }
    for (const enemy of this.forestEnemies) {
      if (!enemy.alive || !this.inPierceArea(enemy.sprite.x, enemy.sprite.y)) continue;
      this.hurtForestEnemy(enemy, 10, time);
      this.applyWeaponSuffix(enemy, time);
      enemy.applyPierceBreak(time);
    }
    for (const goblin of this.goblins) {
      if (!goblin.alive || !this.inPierceArea(goblin.sprite.x, goblin.sprite.y)) continue;
      this.hurtGoblin(goblin, 10, time);
      this.applyWeaponSuffix(goblin, time);
      goblin.applyPierceBreak(time);
    }
  }

  private inPierceArea(x: number, y: number): boolean {
    const dx = x - this.player.sprite.x;
    const dy = y - this.player.sprite.y;
    const along = dx * Math.cos(this.pierceAngle) + dy * Math.sin(this.pierceAngle);
    const side = -dx * Math.sin(this.pierceAngle) + dy * Math.cos(this.pierceAngle);
    return along >= 0 && along <= PIERCE_RANGE && Math.abs(side) <= PIERCE_WIDTH / 2;
  }

  private piercePose(): { x: number; y: number; length: number } {
    const length = PIERCE_RANGE;
    const half = length / 2;
    return {
      x: this.player.sprite.x + Math.cos(this.pierceAngle) * half,
      y: this.player.sprite.y + Math.sin(this.pierceAngle) * half,
      length,
    };
  }

  private updateArena(time: number): void {
    if (!isArenaMap(this.mapId) || this.finished || !this.player.alive || this.arenaCleared) return;
    const living = this.forestEnemies.some((enemy) => enemy.alive);
    if (this.arenaWave < ARENA_WAVE_COUNT && (time >= this.nextArenaWaveAt || !living)) {
      this.spawnArenaWave(time);
      return;
    }
    if (this.arenaWave >= ARENA_WAVE_COUNT && !living) {
      this.arenaCleared = true;
      this.checkOutcome();
      return;
    }
    if (time >= this.nextArenaHudAt) this.refreshArenaHud(time);
  }

  private spawnArenaWave(time: number): void {
    if (this.arenaWave >= ARENA_WAVE_COUNT) return;
    this.arenaWave += 1;
    const kinds = pickArenaWave(this.arenaWave);
    const spots = arenaSpawnPoints(kinds.length);
    kinds.forEach((kind, slot) => {
      const spot = spots[slot];
      const x = tileCenter(spot.x);
      const y = tileCenter(spot.y);
      const enemy = new ForestEnemy(this, kind, x, y, `wave-${this.arenaWave}`, x, y, slot);
      enemy.arena = true;
      this.physics.add.collider(enemy.sprite, this.walls);
      this.forestEnemies.push(enemy);
    });
    this.nextArenaWaveAt = this.arenaWave >= ARENA_WAVE_COUNT ? 0 : time + ARENA_WAVE_MS;
    this.refreshArenaHud(time, true);
  }

  private refreshArenaHud(time: number, force = false): void {
    if (!force && time < this.nextArenaHudAt) return;
    this.nextArenaHudAt = time + 250;
    const living = this.forestEnemies.filter((enemy) => enemy.alive).length;
    if (this.arenaWave >= ARENA_WAVE_COUNT) {
      showOutcome(`Волна ${this.arenaWave} / ${ARENA_WAVE_COUNT} · осталось ${living}`, true);
      return;
    }
    const left = Math.max(0, this.nextArenaWaveAt - time);
    const seconds = Math.ceil(left / 1000);
    const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    showOutcome(`Волна ${this.arenaWave} / ${ARENA_WAVE_COUNT} · врагов ${living} · следующая через ${clock}`, true);
  }

  private async travelTo(mapId: string, wakeX?: number, wakeY?: number): Promise<void> {
    if(this.usesGoServer)return this.goTravel(mapId);
    if (this.enteringDoor) return;
    this.enteringDoor = true;
    try {
      if (this.shared) await leaveWorld(!!this.raid);
      const map = await fetchLocationMap(mapId);
      this.registry.set('map', map);
      this.registry.set('keepProgress', true);
      this.registry.set('playerHp', this.player.hp);
      this.registry.set('progress', getProgress());
      this.registry.set('wakeX', wakeX);
      this.registry.set('wakeY', wakeY);
      this.registry.set('wakeFacing', this.player.facing);
      const url = new URL(window.location.href);
      url.searchParams.set('map', map.id);
      window.history.replaceState(null, '', url);
      this.scene.restart();
    } catch (error) {
      this.enteringDoor = false;
      showOutcome(error instanceof Error ? error.message : 'Портал не открылся.');
    }
  }

  private forestBlocked(x: number, y: number): boolean {
    if (this.forest?.blocks(x, y) || this.forest?.isRoad(x, y) || this.village?.blocks(x, y) || this.village?.contains(x, y)) return true;
    return this.solidProps.some((prop) => Math.hypot(prop.x - x, prop.y - y) < 14);
  }

  private cullCrowdedChunks(time: number): void {
    if (!this.forestMobsReady) return;
    const chunkPx = 32 * TILE;
    const playerChunkX = Math.floor(this.player.sprite.x / chunkPx);
    const playerChunkY = Math.floor(this.player.sprite.y / chunkPx);
    const buckets = new Map<string, ForestEnemy[]>();
    for (const enemy of this.forestEnemies) {
      if (!enemy.alive) continue;
      const key = `${Math.floor(enemy.sprite.x / chunkPx)},${Math.floor(enemy.sprite.y / chunkPx)}`;
      const list = buckets.get(key) ?? [];
      list.push(enemy);
      buckets.set(key, list);
    }
    for (const [key, mobs] of buckets) {
      if (mobs.length <= 10) continue;
      const [chunkX, chunkY] = key.split(',').map(Number);
      if (Math.abs(chunkX - playerChunkX) <= 1 && Math.abs(chunkY - playerChunkY) <= 1) continue;
      const spawnIds = new Set(mobs.map((mob) => mob.spawnId));
      for (const enemy of mobs) {
        this.forestGone.push(`${enemy.spawnId}:${enemy.slot}`);
        enemy.destroy();
      }
      this.forestEnemies = this.forestEnemies.filter((enemy) => !mobs.includes(enemy));
      for (const spawn of this.forestSpawns) {
        if (!spawnIds.has(spawn.id)) continue;
        spawn.enemies = spawn.enemies.filter((enemy) => !mobs.includes(enemy) && enemy.alive);
        if (spawn.enemies.length > 0) continue;
        spawn.readyAt = time + FOREST_RESPAWN_MS;
      }
    }
  }

  private hurtForestEnemy(enemy: ForestEnemy, damage: number, time: number, ignoreDefense = 0): void {
    if (enemy.pacified) return;
    const wasAlive = enemy.alive;
    if(wasAlive)enemy.relay?.('damage',damage,ignoreDefense);
    const marked = enemy.consumeMark(time);
    enemy.takeDamage(damage + (marked ? 2 : 0), time, Math.hypot(enemy.sprite.x - this.player.sprite.x, enemy.sprite.y - this.player.sprite.y), ignoreDefense);
    if (wasAlive && !enemy.alive && !enemy.relay) this.rewardForestKill(enemy);
  }

  private rewardForestKill(enemy:ForestEnemy):void {
      this.maybeDropPotion(enemy.sprite.x, enemy.sprite.y);
      if (!isFightArenaMap(this.mapId)) {
        this.maybeDropClump(enemy);
        this.maybeDropEar(enemy);
      }
      this.maybeDropTrophy(enemy);
      addXp(XP_PER_FOREST_KILL);
      this.showXpPopup(enemy.sprite.x, enemy.sprite.y, XP_PER_FOREST_KILL);
      refreshProgressHud();
  }

  private applyForestArrowHits(time: number): void {
    const arrows = this.arrows.getChildren() as Phaser.Physics.Arcade.Image[];
    for (const arrow of arrows) {
      if (!arrow.active) continue;
      for (const enemy of this.forestEnemies) {
        if (!enemy.alive || enemy.pacified) continue;
        if (Math.hypot(arrow.x - enemy.sprite.x, arrow.y - enemy.sprite.y) > 12) continue;
        this.hurtForestEnemy(enemy, Number(arrow.getData('damage') ?? WEAPONS.bow.damage), time);
        this.showHitMark(enemy.sprite.x, enemy.sprite.y, Number(arrow.getData('angle') ?? 0));
        arrow.destroy();
        break;
      }
    }
  }

  private applyFireballHits(time: number): void {
    this.fireballs = this.fireballs.filter((ball) => ball.active);
    if (!this.player.alive) return;
    for (const ball of this.fireballs) {
      if (!ball.active) continue;
      if (this.forest?.hitsWall(ball.x, ball.y) || this.arenaBlocked(ball.x, ball.y)) {
        ball.destroy();
        continue;
      }
      if (!isFightArenaMap(this.mapId) && this.pointInSafeZone(ball.x, ball.y)) {
        ball.destroy();
        continue;
      }
      if (Math.hypot(ball.x - this.player.sprite.x, ball.y - this.player.sprite.y) > 12) continue;
      if (!isFightArenaMap(this.mapId) && this.playerInSafeZone()) {
        ball.destroy();
        continue;
      }
      this.player.takeDamage(Number(ball.getData('damage') ?? 8), time);
      this.showHitMark(this.player.sprite.x, this.player.sprite.y, 0);
      ball.destroy();
      this.checkOutcome();
    }
  }

  private applyForestHazards(time: number): void {
    if (this.mapId !== FOREST_MAP_ID && !isFightArenaMap(this.mapId)) return;
    this.slimeTrails = this.slimeTrails.filter((trail) => {
      if (time < trail.until) {
        const left = (trail.until - time) / 20000;
        trail.sprite.setAlpha(0.35 + left * 0.6);
        return true;
      }
      trail.sprite.destroy();
      return false;
    });
    this.mudPuddles = this.mudPuddles.filter((puddle) => {
      if (time < puddle.until) {
        const left = (puddle.until - time) / 8000;
        puddle.sprite.setAlpha(0.28 + left * 0.4);
        return true;
      }
      puddle.sprite.destroy();
      return false;
    });
    if (!this.player.alive || time < this.nextPoisonAt || (!isFightArenaMap(this.mapId) && this.playerInSafeZone())) return;
    const standing = this.slimeTrails.some((trail) => trailHits(trail, this.player.sprite.x, this.player.sprite.y));
    if (!standing) return;
    this.player.takeDamage(POISON_DPS, time);
    this.nextPoisonAt = time + 1000;
    this.checkOutcome();
  }

  private placePortal(id: string, x: number, y: number): void {
    const red = id === 'portal-arena';
    const glow = this.add.circle(x, y, 16, red ? 0xff3b3b : 0x7a5cff, 0.28).setDepth(y - 2);
    const sprite = this.add.image(x, y, red ? 'portal_red' : 'portal').setDepth(y - 1);
    this.tweens.add({
      targets: glow,
      scale: 1.25,
      alpha: 0.12,
      duration: 700,
      yoyo: true,
      repeat: -1,
    });
    this.portals.push({ id, x, y, sprite });
  }

  private tryUsePortal(worldX: number, worldY: number): boolean {
    if (!this.player.alive || this.enteringDoor) return false;
    const portal = this.portals.find((candidate) => {
      const clickDistance = Math.hypot(candidate.x - worldX, candidate.y - worldY);
      const playerDistance = Math.hypot(candidate.x - this.player.sprite.x, candidate.y - this.player.sprite.y);
      return clickDistance <= PORTAL_CLICK_RADIUS && playerDistance <= PORTAL_RANGE;
    });
    if (!portal) return false;
    if (portal.id === 'portal-arena') {
      showPortalMenu('Арена', () => {
        void this.travelTo(ARENA_MAP_ID);
      }, 'Тестовая арена', () => {
        this.enterTestArena();
      }, () => { void this.travelTo(RAID); });
      return true;
    }
    const label = portal.id === 'portal-village' ? 'Деревня' : 'К развязке';
    showPortalMenu(label, () => {
      if(this.usesGoServer){
        void this.goTravel(this.mapId===FOREST_MAP_ID?(portal.id==='portal-village'?'village':'crossroads'):FOREST_MAP_ID);
        return;
      }
      if ((this.raid || isFightArenaMap(this.mapId)) && portal.id === 'portal-village') {
        if (isTestArenaMap(this.mapId)) {
          void this.leaveTestArena(false);
          return;
        }
        void this.travelTo(FOREST_MAP_ID, tileCenter(48), tileCenter(200));
        return;
      }
      if (portal.id === 'portal-village') {
        this.player.sprite.setPosition(tileCenter(78), tileCenter(200));
      } else {
        this.player.sprite.setPosition(tileCenter(320), tileCenter(200));
      }
      this.cameras.main.centerOn(this.player.sprite.x, this.player.sprite.y);
      queueCharacterSave();
    });
    return true;
  }

  private maybeDropClump(enemy: ForestEnemy): void {
    if (enemy.kind !== 'slime' || Math.random() > 0.85) return;
    const x = enemy.sprite.x + 10;
    const y = enemy.sprite.y + 10;
    const label = this.makeItemLabel(x, y, 'Сгусток слизи', false);
    this.groundItems.push({ kind: 'clump', weapon: null, unique: false, count: 1, x, y, label });
  }

  private maybeDropEar(enemy: ForestEnemy): void {
    if (enemy.kind !== 'orc_shaman') return;
    const x = enemy.sprite.x - 10;
    const y = enemy.sprite.y + 10;
    const label = this.makeItemLabel(x, y, 'Ухо огра', false);
    this.groundItems.push({ kind: 'ear', weapon: null, unique: false, count: 1, x, y, label });
  }

  private maybeDropTrophy(enemy: ForestEnemy): void {
    const trophy = trophyFromKind(enemy.kind);
    if (!trophy || Math.random() > 0.85) return;
    const x = enemy.sprite.x + 8;
    const y = enemy.sprite.y + 12;
    const label = this.makeItemLabel(x, y, trophy.name, false);
    this.groundItems.push({ kind: 'trophy', weapon: null, unique: false, trophy: trophy.id, count: 1, x, y, label });
  }

  private applyWogolHowl(source: ForestEnemy, time: number): void {
    const ring = this.add.circle(source.sprite.x, source.sprite.y, 8, 0xf0c36a, 0.12).setStrokeStyle(2, 0xf0c36a, 0.9).setDepth(source.sprite.y + 4);
    this.tweens.add({
      targets: ring,
      scale: 6,
      alpha: 0,
      duration: 420,
      onComplete: () => ring.destroy(),
    });
    for (const ally of this.forestEnemies) {
      if (!ally.alive || ally === source) continue;
      if (Math.hypot(ally.sprite.x - source.sprite.x, ally.sprite.y - source.sprite.y) > 88) continue;
      ally.applyRally(time + 650);
    }
  }

  private applyPackStrike(
    enemy: ForestEnemy,
    hit: { damage: number; range: number; effect: 'none' | 'mark' | 'stagger' | 'ice' | 'mud' | 'backstab' },
    time: number,
  ): void {
    const marked = hit.effect !== 'mark' && this.player.consumeMark(time);
    this.player.takeDamage(hit.damage + (marked ? 2 : 0), time);
    this.showHitMark(this.player.sprite.x, this.player.sprite.y, Math.atan2(this.player.sprite.y - enemy.sprite.y, this.player.sprite.x - enemy.sprite.x));
    if (hit.effect === 'mark') this.player.mark(time);
    if (hit.effect === 'stagger') this.player.root(time, 450);
    if (hit.effect === 'ice') this.player.applyIceSlow(time);
    if (hit.effect === 'mud') this.dropMudPuddle(enemy.sprite.x, enemy.sprite.y, time);
    this.checkOutcome();
  }

  private dropMudPuddle(x: number, y: number, time: number): void {
    const sprite = this.add.circle(x, y + 4, 16, 0x6a4a2a, 0.55).setDepth(2);
    this.mudPuddles.push({ x, y, until: time + 8000, sprite });
  }

  private applyPackShots(time: number): void {
    this.bones = this.hitPackShots(this.bones, time);
    this.spits = this.hitPackShots(this.spits, time);
  }

  private hitPackShots(shots: Phaser.Physics.Arcade.Image[], time: number): Phaser.Physics.Arcade.Image[] {
    const living = shots.filter((shot) => shot.active);
    if (!this.player.alive) return living;
    for (const shot of living) {
      if (!shot.active) continue;
      if (this.forest?.hitsWall(shot.x, shot.y) || this.arenaBlocked(shot.x, shot.y)) {
        shot.destroy();
        continue;
      }
      if (!isFightArenaMap(this.mapId) && this.pointInSafeZone(shot.x, shot.y)) {
        shot.destroy();
        continue;
      }
      if (Math.hypot(shot.x - this.player.sprite.x, shot.y - this.player.sprite.y) > 12) continue;
      if (!isFightArenaMap(this.mapId) && this.playerInSafeZone()) {
        shot.destroy();
        continue;
      }
      const marked = this.player.consumeMark(time);
      this.player.takeDamage(Number(shot.getData('damage') ?? 4) + (marked ? 2 : 0), time);
      const poison = Number(shot.getData('poison') ?? 0);
      if (poison > 0) this.player.applySuffix('poison', poison, time);
      this.showHitMark(this.player.sprite.x, this.player.sprite.y, 0);
      shot.destroy();
      this.checkOutcome();
    }
    return living.filter((shot) => shot.active);
  }

  private placeNpcs(): void {
    if (this.shared) {
      this.placeNpc('niece', 'Племянница', 'niece', tileCenter(13), tileCenter(13));
    }
    if (this.mapId === FOREST_MAP_ID) {
      this.placeNpc('aunt', 'Тётя', 'aunt', tileCenter(17), tileCenter(164));
      this.placeNpc('husband', 'Затупкович', 'zatupkovich', tileCenter(19), tileCenter(164));
      this.placeNpc('smith', 'Виссёр', 'visser', tileCenter(29), tileCenter(164));
      this.placeAlchemyTable(tileCenter(15), tileCenter(163));
      this.placeAnvil(tileCenter(20), tileCenter(166));
    }
  }

  private placeAnvil(x: number, y: number): void {
    const sprite = this.add.image(x, y, 'anvil').setDepth(y).setScale(1.35);
    this.anvil = { x, y, sprite };
  }

  private placeAlchemyTable(x: number, y: number): void {
    const sprite = this.add.image(x, y, 'alchemy_table').setDepth(y).setScale(1.15);
    this.alchemyTable = { x, y, sprite };
  }

  private placeNpc(id: HallNpc['id'], name: string, spriteId: 'niece' | 'aunt' | 'zatupkovich' | 'visser', x: number, y: number): void {
    const idleKey = `npc-${spriteId}-idle`;
    const sprite = this.add.sprite(x, y, `npc_${spriteId}_idle_anim_f0`).setDepth(y).setScale(1.35);
    sprite.play(idleKey);
    this.npcs.push({ id, name, sprite, mark: null, idleKey, x, y });
    this.syncNpcMark(this.npcs[this.npcs.length - 1]);
  }

  private npcInLoadedChunk(npc: HallNpc): boolean {
    if (this.mapId !== FOREST_MAP_ID) return true;
    const chunkPx = 32 * TILE;
    const playerChunkX = Math.floor(this.player.sprite.x / chunkPx);
    const playerChunkY = Math.floor(this.player.sprite.y / chunkPx);
    const npcChunkX = Math.floor(npc.x / chunkPx);
    const npcChunkY = Math.floor(npc.y / chunkPx);
    return Math.abs(npcChunkX - playerChunkX) <= 1 && Math.abs(npcChunkY - playerChunkY) <= 1;
  }

  private npcQuestMark(npc: HallNpc): { symbol: '!' | '?'; color: string; blink: boolean } | null {
    if (npc.id === 'niece' && nieceShowsMark()) return { symbol: '!', color: '#ffe27a', blink: true };
    if (npc.id === 'husband' && husbandShowsExclaim()) return { symbol: '!', color: '#ffe27a', blink: true };
    if (npc.id === 'husband' && husbandShowsQuestion()) {
      const ready = countEars() >= OGRE_EAR_QUEST_COUNT;
      return { symbol: '?', color: ready ? '#f0c36a' : '#b0b0b0', blink: false };
    }
    if (npc.id === 'smith' && smithShowsExclaim()) return { symbol: '!', color: '#ffe27a', blink: true };
    if (npc.id === 'smith' && smithShowsQuestion()) {
      const ready = countOres() >= SMITH_ORE_COUNT && countLogs() >= SMITH_LOG_COUNT;
      return { symbol: '?', color: ready ? '#f0c36a' : '#b0b0b0', blink: false };
    }
    return null;
  }

  private syncNpcMark(npc: HallNpc): void {
    const wanted = this.npcQuestMark(npc);
    if (!wanted) {
      npc.mark?.destroy();
      npc.mark = null;
      return;
    }
    if (!npc.mark) {
      npc.mark = this.add.text(npc.x, npc.y - 22, wanted.symbol, {
        fontFamily: 'Trebuchet MS, Segoe UI, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: wanted.color,
        stroke: '#1a120c',
        strokeThickness: 4,
        resolution: this.labelResolution(),
      });
      npc.mark.setOrigin(0.5);
      npc.mark.setScale(1 / this.cameras.main.zoom);
      npc.mark.setDepth(npc.y + 8);
    } else {
      npc.mark.setText(wanted.symbol);
      npc.mark.setColor(wanted.color);
    }
  }

  private refreshNpcMarks(time: number): void {
    for (const npc of this.npcs) {
      const loaded = this.npcInLoadedChunk(npc);
      npc.sprite.setVisible(loaded);
      if (loaded) {
        if (!npc.sprite.anims.isPlaying || npc.sprite.anims.currentAnim?.key !== npc.idleKey) npc.sprite.play(npc.idleKey, true);
      } else if (npc.sprite.anims.isPlaying) {
        npc.sprite.anims.stop();
      }
      this.syncNpcMark(npc);
      if (!npc.mark) continue;
      npc.mark.setVisible(loaded);
      const wanted = this.npcQuestMark(npc);
      if (wanted?.blink) {
        const wave = (Math.sin(time / 140) + 1) / 2;
        npc.mark.setAlpha(0.25 + wave * 0.75);
        npc.mark.setY(npc.y - 22 - wave * 3);
      } else {
        npc.mark.setAlpha(1);
        npc.mark.setY(npc.y - 22);
      }
    }
  }

  private tryTalkNpc(worldX: number, worldY: number): boolean {
    if (!this.player.alive) return false;
    const npc = this.npcs.find((candidate) => {
      if (!candidate.sprite.visible) return false;
      const clickDistance = Math.hypot(candidate.x - worldX, candidate.y - worldY);
      const playerDistance = Math.hypot(candidate.x - this.player.sprite.x, candidate.y - this.player.sprite.y);
      return clickDistance <= NPC_CLICK_RADIUS && playerDistance <= NPC_RANGE;
    });
    if (!npc) return false;
    if (npc.id === 'niece') this.talkNiece();
    else if (npc.id === 'husband') this.talkHusband();
    else if (npc.id === 'smith') this.talkSmith();
    else this.talkAunt();
    return true;
  }

  private tryUseAlchemyTable(worldX: number, worldY: number): boolean {
    if (!this.alchemyTable || !this.player.alive) return false;
    const clickDistance = Math.hypot(this.alchemyTable.x - worldX, this.alchemyTable.y - worldY);
    const playerDistance = Math.hypot(this.alchemyTable.x - this.player.sprite.x, this.alchemyTable.y - this.player.sprite.y);
    if (clickDistance > 28 || playerDistance > 56) return false;
    if (!alchemyUnlocked()) {
      showDialogue('Алхимический стол', 'Затупкович ещё не показал, как этим пользоваться.');
      return true;
    }
    toggleAlchemy(true);
    return true;
  }

  private tryUseAnvil(worldX: number, worldY: number): boolean {
    if (!this.anvil || !this.player.alive) return false;
    const clickDistance = Math.hypot(this.anvil.x - worldX, this.anvil.y - worldY);
    const playerDistance = Math.hypot(this.anvil.x - this.player.sprite.x, this.anvil.y - this.player.sprite.y);
    if (clickDistance > 28 || playerDistance > 56) return false;
    toggleAnvil(true);
    return true;
  }

  private applyWeaponSuffix(target: { alive: boolean; applySuffix: (suffix: 'burn' | 'poison' | 'bleed' | 'shock', value: number, now: number) => void }, time: number, item = getActiveItem()): void {
    if (!target.alive || !item?.suffix || !item.suffixValue) return;
    target.applySuffix(item.suffix, item.suffixValue, time);
  }

  private tickCombatDots(time: number): void {
    this.player.tickDots(time);
    for (const goblin of this.goblins) {
      const wasAlive = goblin.alive;
      if (!goblin.tickDots(time) || !wasAlive || goblin.alive) continue;
      this.dropRing(goblin);
      this.maybeDropPotion(goblin.sprite.x, goblin.sprite.y);
      this.grantKillXp(goblin);
    }
    for (const enemy of this.forestEnemies) {
      const wasAlive = enemy.alive;
      if (!enemy.tickDots(time) || !wasAlive || enemy.alive) continue;
      this.maybeDropPotion(enemy.sprite.x, enemy.sprite.y);
      if (!isFightArenaMap(this.mapId)) {
        this.maybeDropClump(enemy);
        this.maybeDropEar(enemy);
      }
      this.maybeDropTrophy(enemy);
      addXp(XP_PER_FOREST_KILL);
      this.showXpPopup(enemy.sprite.x, enemy.sprite.y, XP_PER_FOREST_KILL);
      refreshProgressHud();
    }
    this.checkOutcome();
  }

  private async buryPlayer(): Promise<void> {
    if (isTestArenaMap(this.mapId)) {
      showDeathScreen();
      return;
    }
    const flag = this.graveFlagKey();
    if (!this.graveDropped && sessionStorage.getItem(flag) !== '1') {
      try {
        const items = listAllItems().map((item) => deathLootItem(item));
        const inventory = buildDeathInventory(exportInventory(), items);
        await createGrave({
          map: this.mapId,
          x: this.player.sprite.x,
          y: this.player.sprite.y,
          inventory,
        });
        this.graveDropped = true;
        sessionStorage.setItem(flag, '1');
        restoreInventory(null);
        queueCharacterSave();
        await flushCharacterSave(true);
        this.nextGravePollAt = 0;
      } catch (error) {
        showOutcome(error instanceof Error ? error.message : 'Не получилось оставить могилу.');
      }
    }
    showDeathScreen();
  }

  private graveFlagKey(): string {
    return `broarena-grave:${getPlayerSession()?.login ?? 'local'}`;
  }

  private refreshGraves(time: number): void {
    if (time < this.nextGravePollAt) return;
    this.nextGravePollAt = time + 1500;
    void fetchGraves(this.mapId)
      .then((graves) => {
        if (!this.scene.isActive()) return;
        this.syncGraveSprites(graves);
        const openId = currentGraveId();
        if (openId) replaceGrave(graves.find((grave) => grave.id === openId) ?? null);
      })
      .catch(() => undefined);
  }

  private syncGraveSprites(graves: GraveState[]): void {
    const keep = new Set(graves.map((grave) => grave.id));
    for (const grave of this.graves) {
      if (keep.has(grave.id)) continue;
      grave.sprite.destroy();
    }
    this.graves = this.graves.filter((grave) => keep.has(grave.id));
    for (const grave of graves) {
      const existing = this.graves.find((entry) => entry.id === grave.id);
      if (existing) {
        existing.inventory = grave.inventory;
        existing.expiresAt = grave.expiresAt;
        continue;
      }
      this.graves.push({ ...grave, sprite: this.makeGraveSprite(grave) });
    }
    this.layoutGraveSprites();
  }

  private makeGraveSprite(grave: GraveState): Phaser.GameObjects.Container {
    const cross = this.add.graphics();
    cross.fillStyle(0x6b4a2b, 1);
    cross.fillRect(-2, -16, 4, 22);
    cross.fillRect(-8, -10, 16, 4);
    cross.fillStyle(0x3d2a18, 1);
    cross.fillRect(-7, 6, 14, 4);
    const name = this.add.text(0, -24, grave.nick, {
      fontFamily: 'Trebuchet MS, Segoe UI, sans-serif',
      fontSize: '12px',
      fontStyle: 'bold',
      color: '#fff6e8',
      stroke: '#1a120c',
      strokeThickness: 3,
      resolution: this.labelResolution(),
    }).setOrigin(0.5);
    const sprite = this.add.container(grave.x, grave.y, [cross, name]);
    sprite.setDepth(grave.y);
    sprite.setSize(28, 36);
    return sprite;
  }

  private layoutGraveSprites(): void {
    for (const grave of this.graves) {
      const nearby = this.graves.filter((other) => Math.hypot(other.x - grave.x, other.y - grave.y) < 8);
      const index = nearby.findIndex((other) => other.id === grave.id);
      grave.sprite.setPosition(grave.x + Math.max(0, index) * 22, grave.y);
    }
  }

  private tryOpenGrave(worldX: number, worldY: number): boolean {
    if (!this.player.alive) return false;
    const grave = this.graves.find((candidate) => {
      const clickDistance = Math.min(
        Math.hypot(candidate.sprite.x - worldX, candidate.sprite.y - worldY),
        Math.hypot(candidate.sprite.x - worldX, candidate.sprite.y - 24 - worldY),
      );
      const playerDistance = Math.hypot(candidate.x - this.player.sprite.x, candidate.y - this.player.sprite.y);
      return clickDistance <= 28 && playerDistance <= 56;
    });
    if (!grave) return false;
    openGrave(grave);
    return true;
  }

  private clearGraves(): void {
    for (const grave of this.graves) grave.sprite.destroy();
    this.graves = [];
  }

  private tryHarvest(aimX: number, aimY: number, meleeRange: number, aimAngle: number): void {
    if (!this.forest || this.mapId !== FOREST_MAP_ID) return;
    const weapon = this.player.weapon;
    if (weapon === 'axe') {
      const tree = this.harvestTree(aimX, aimY, meleeRange);
      if (!tree) return;
      const broken = this.forest.hitTree(tree, WEAPONS.axe.resourceDamage);
      this.showHitMark(tree.x, tree.y - 10, aimAngle);
      if (broken) {
        this.dropWood(tree.x, tree.y);
        this.hideWoodHint();
      }
      return;
    }
    if (weapon === 'pickaxe') {
      const vein = this.harvestVein(aimX, aimY, meleeRange);
      if (!vein) return;
      const broken = this.forest.hitVein(vein, WEAPONS.pickaxe.resourceDamage);
      this.showHitMark(vein.x, vein.y - 10, aimAngle);
      if (broken) this.dropOre(vein.x, vein.y);
    }
  }

  private harvestReach(x: number, y: number): number {
    return Math.hypot(x - this.player.sprite.x, y - 8 - this.player.sprite.y);
  }

  private harvestTree(aimX: number, aimY: number, meleeRange: number) {
    if (!this.forest) return null;
    const aimed = this.forest.findTreeNear(aimX, aimY, meleeRange + 10);
    if (aimed && this.harvestReach(aimed.x, aimed.y) <= meleeRange + 8) return aimed;
    const near = this.forest.findTreeNear(this.player.sprite.x, this.player.sprite.y, meleeRange);
    if (near && this.harvestReach(near.x, near.y) <= meleeRange + 8) return near;
    return null;
  }

  private harvestVein(aimX: number, aimY: number, meleeRange: number) {
    if (!this.forest) return null;
    const aimed = this.forest.findVeinNear(aimX, aimY, meleeRange + 12);
    if (aimed && this.harvestReach(aimed.x, aimed.y) <= meleeRange + 10) return aimed;
    const near = this.forest.findVeinNear(this.player.sprite.x, this.player.sprite.y, meleeRange + 4);
    if (near && this.harvestReach(near.x, near.y) <= meleeRange + 10) return near;
    return null;
  }

  private dropWood(x: number, y: number): void {
    const dropY = y + 10;
    const label = this.makeItemLabel(x, dropY, `Брёвна x${WOOD_DROP}`, false);
    this.groundItems.push({ kind: 'wood', weapon: null, unique: false, count: WOOD_DROP, x, y: dropY, label });
  }

  private dropOre(x: number, y: number): void {
    const dropY = y + 8;
    const label = this.makeItemLabel(x, dropY, `Железная руда x${IRON_DROP}`, false);
    this.groundItems.push({ kind: 'ore', weapon: null, unique: false, count: IRON_DROP, x, y: dropY, label });
  }

  private storeGroundStack(item: GroundItem, storeOne: () => boolean): boolean {
    let stored = 0;
    while (item.count > 0 && storeOne()) {
      item.count -= 1;
      stored += 1;
    }
    return stored > 0;
  }

  private talkNiece(): void {
    markNieceMet();
    const quest = getQuest();
    if (quest.slime === 'done') {
      showDialogue('Племянница', 'Спасибо, что помог тёте. Она очень обрадовалась.');
      return;
    }
    if (quest.slime === 'accepted') {
      showDialogue('Племянница', 'Тётя ждёт пять сгустков слизи в деревне на окраине, в первом большом доме.');
      return;
    }
    showDialogue(
      'Племянница',
      'Путник, помоги, пожалуйста! Найди в лесу пять сгустков слизи и отнеси их в деревню на окраине. Тётя ждёт в первом большом доме и обязательно отблагодарит тебя.',
      [
        {
          label: 'Помогу',
          onPick: () => {
            acceptSlimeQuest();
            showDialogue('Племянница', 'Спасибо! Тётя будет ждать тебя в первом большом доме деревни.');
          },
        },
        { label: 'Позже', onPick: () => undefined },
      ],
    );
  }

  private talkAunt(): void {
    const quest = getQuest();
    const clumps = countClumps();
    if (quest.slime === 'done') {
      showDialogue('Тётя', 'Спасибо ещё раз, путник. Носи ботинки на здоровье.');
      return;
    }
    if (quest.slime !== 'accepted') {
      showDialogue('Тётя', 'Здравствуй, путник. Если увидишь мою племянницу в зале перед лесом, поговори с ней.');
      return;
    }
    if (clumps < SLIME_QUEST_COUNT) {
      showDialogue('Тётя', `Племянница просила принести пять сгустков слизи. У тебя пока ${clumps}.`);
      return;
    }
    showDialogue(
      'Тётя',
      'О, ты принёс сгустки! Возьми в подарок поношенные ботинки моего мужа.',
      [
        {
          label: 'Отдать сгустки',
          onPick: () => this.giveClumpsToAunt(),
        },
        { label: 'Позже', onPick: () => undefined },
      ],
    );
  }

  private talkHusband(): void {
    const quest = getQuest();
    if (quest.slime !== 'done') {
      showDialogue('Затупкович', 'Сначала помоги моей жене, путник. Она ждёт сгустки слизи.');
      return;
    }
    if (quest.husband === 'ready') {
      showDialogue('Затупкович', 'Ну что, сварим ещё зелье?', [
        { label: 'Алхимия', onPick: () => toggleAlchemy(true) },
        { label: 'Позже', onPick: () => undefined },
      ]);
      return;
    }
    if (quest.husband === 'accepted') {
      if (countEars() < OGRE_EAR_QUEST_COUNT) {
        showDialogue('Затупкович', `Принеси мне 3 уха огра. У тебя пока ${countEars()}.`);
        return;
      }
      showDialogue('Затупкович', 'Ох, спасибо тебе добрый человек...', [
        {
          label: 'Дальше',
          onPick: () => {
            unlockAlchemy();
            toggleAlchemy(true);
          },
        },
      ]);
      return;
    }
    showDialogue(
      'Затупкович',
      'На самом деле ботинки еще ничего, я двадцать лет в них ходил',
      [
        {
          label: 'Дальше',
          stayOpen: true,
          onPick: () => {
            showDialogue(
              'Затупкович',
              'Впрочем, давай я покажу тебе что такое приготовление зелий. Принеси мне 3 уха огра и я уверен, что мы чтонибудь да придумаем',
              [
                {
                  label: 'Дальше',
                  onPick: () => acceptHusbandQuest(),
                },
              ],
            );
          },
        },
      ],
    );
  }

  private talkSmith(): void {
    const quest = getQuest();
    if (quest.husband !== 'ready') {
      showDialogue('Виссёр', 'Не мешай, малец. Сначала сходи к Затупковичу, а потом уже суйся в кузницу.');
      return;
    }
    if (quest.smith === 'done') {
      if (!hasWeapon('longsword')) {
        this.grantLongsword();
        return;
      }
      showDialogue('Виссёр', 'Ну ты даёшь. Руда и брёвна на месте. Длинный меч твой. Пронзание — на E.');
      return;
    }
    if (quest.smith === 'accepted') {
      const ores = countOres();
      const logs = countLogs();
      if (ores < SMITH_ORE_COUNT || logs < SMITH_LOG_COUNT) {
        showDialogue('Виссёр', `Я же сказал, две железные руды и десять брёвен. У тебя пока руды ${ores}, брёвен ${logs}. Деревья руби топором, железо бей киркой.`);
        return;
      }
      showDialogue('Виссёр', 'Ого. Не ожидал, что ты всё притащишь. Давай сюда руду и брёвна.', [
        {
          label: 'Отдать',
          onPick: () => this.giveSmithMaterials(),
        },
        { label: 'Позже', onPick: () => undefined },
      ]);
      return;
    }
    showDialogue(
      'Виссёр',
      'Эй, малец. Слушай внимательно, два раза повторять не буду. Принеси мне две железные руды и десять обычных брёвен. Чтобы ты в лесу не пропал, кирку дам сразу.',
      [
        {
          label: 'Взять кирку',
          onPick: () => this.acceptSmithWithPickaxe(),
        },
        { label: 'Позже', onPick: () => undefined },
      ],
    );
  }

  private acceptSmithWithPickaxe(): void {
    if (getQuest().smith !== 'none' || getQuest().husband !== 'ready') return;
    if (!canStorePickaxe() || !tryStorePickaxe()) {
      showDialogue('Виссёр', 'Сначала освободи место в сумке. Кирка большая, ей нужно много клеток.');
      return;
    }
    acceptSmithQuest();
    showOutcome(WOOD_HINT);
    showDialogue('Виссёр', 'Держи ржавую кирку. Железо бей ею, а брёвна руби топором. И не перепутай, малец.');
  }

  private hideWoodHint(): void {
    if (document.getElementById('outcome')?.textContent === WOOD_HINT) showOutcome(null);
  }

  private giveSmithMaterials(): void {
    if (getQuest().smith !== 'accepted') return;
    if (countOres() < SMITH_ORE_COUNT || countLogs() < SMITH_LOG_COUNT) return;
    if (!removeOres(SMITH_ORE_COUNT) || !removeLogs(SMITH_LOG_COUNT)) return;
    completeSmithQuest();
    this.grantLongsword();
  }

  private grantLongsword(): void {
    if (hasWeapon('longsword')) {
      showDialogue('Виссёр', 'Ладно, сгодится. Длинный меч уже у тебя. Обычный удар шире, а пронзание жми на E.');
      return;
    }
    if (!canStoreLongsword() || !tryStoreWeapon('longsword', false)) {
      showDialogue('Виссёр', 'Меч готов, но в сумке нет места. Освободи клетку и подойди снова.');
      return;
    }
    showDialogue('Виссёр', 'Ладно, сгодится. Держи длинный меч. Обычный удар шире, а пронзание жми на E.');
  }

  private giveClumpsToAunt(): void {
    if (getQuest().slime !== 'accepted' || countClumps() < SLIME_QUEST_COUNT) return;
    if (!removeClumps(SLIME_QUEST_COUNT)) return;
    if (!tryStoreBoots()) {
      for (let index = 0; index < SLIME_QUEST_COUNT; index += 1) tryStoreClump();
      showDialogue('Тётя', 'В сумке нет места для подарка. Освободи место и приходи снова.');
      return;
    }
    completeSlimeQuest();
    showDialogue('Тётя', 'Спасибо, путник! Поношенные ботинки мужа теперь твои. Надень их и беги быстрее.');
  }

  private maybeDropPotion(x: number, y: number): void {
    if (Math.random() > 0.4) return;
    const sprite = this.add.image(x, y + 8, 'potion_heal').setDepth(y);
    this.potions.push({ x, y: y + 8, sprite });
  }

  private collectPotions(): void {
    if (!this.player.alive) return;
    this.potions = this.potions.filter((potion) => {
      if (Math.hypot(potion.x - this.player.sprite.x, potion.y - this.player.sprite.y) > 14) return true;
      this.player.hp = Math.min(this.player.maxHp, this.player.hp + 20);
      potion.sprite.destroy();
      this.refreshCombatHud();
      return false;
    });
  }
}

function hashSpawn(id: string): number {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return hash;
}

function showPortalMenu(label: string, onPick: () => void, secondLabel?: string, onSecond?: () => void, onRaid?: () => void): void {
  const menu = document.getElementById('portal-menu');
  const button = document.getElementById('portal-choice');
  const second = document.getElementById('portal-choice-2');
  if (!menu || !button) return;
  button.textContent = label;
  if (second) {
    second.textContent = secondLabel ?? '';
    second.classList.toggle('hidden', !secondLabel);
  }
  menu.classList.remove('hidden');
  const close = () => menu.classList.add('hidden');
  button.onclick = () => {
    close();
    onPick();
  };
  if (second) {
    second.onclick = () => {
      close();
      onSecond?.();
    };
  }
  const raid = document.getElementById('portal-raid')!;
  raid.classList.toggle('hidden', !onRaid);
  raid.onclick = () => {close(); onRaid?.();};
  document.getElementById('portal-close')!.onclick = close;
}
