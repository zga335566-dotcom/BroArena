import Phaser from 'phaser';
import './style.css';
import { HallScene } from './game/scenes/HallScene';
import { PreloadScene } from './game/scenes/PreloadScene';
import { ensurePlayerSession, logoutPlayer } from './game/auth';
import { setPlayerSession } from './game/session';
import { leaveWorld } from './game/world';
import {goServer} from './game/goLink';
import {stats} from './game/diagnostics';
import { showError } from './game/hud';
import { bindBrowserShortcutBlock, bindKeyboard, queueAttack, queueBootsAbility, setTouchMove } from './game/input';
import { bindInventoryUi } from './game/inventoryUi';
import { bindMapUi } from './game/mapUi';
import { bindItemTooltip } from './game/itemTooltip';
import { bindSkillTreeUi } from './game/skillTreeUi';
import { bindCharacterSave, flushCharacterSave } from './game/character';
import { bindDialogueUi } from './game/dialogueUi';
import { bindAlchemyUi } from './game/alchemyUi';
import { bindAnvilUi } from './game/anvilUi';
import { bindGraveUi } from './game/graveUi';
import { bindStashUi } from './game/stashUi';
import { bindQuestJournalUi } from './game/questJournalUi';
import { toggleInventory } from './game/inventoryUi';
import { toggleMap } from './game/mapUi';
import { toggleSkillTree } from './game/skillTreeUi';
import { toggleQuestJournal } from './game/questJournalUi';
import { selectWeaponSlot, getActiveSlot, onInventoryChange } from './game/inventory';

void boot();

async function boot(): Promise<void> {
  try {
    setPlayerSession(await ensurePlayerSession());
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Не получилось войти.';
    showError(message);
    return;
  }

  document.getElementById('loading')?.classList.remove('hidden');
  bindKeyboard();
  bindHudControls();
  bindItemTooltip();
  bindInventoryUi();
  bindSkillTreeUi();
  bindMapUi();
  bindCharacterSave();
  if(goServer)stats.start();
  bindDialogueUi();
  bindAlchemyUi();
  bindAnvilUi();
  bindGraveUi(() => undefined);
  bindStashUi();
  bindQuestJournalUi(() => {
    toggleInventory(false);
    toggleSkillTree(false);
    toggleMap(false);
  });
  bindMenu();
  bindDeathScreen();

  try {
    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: 'game',
      backgroundColor: '#120e0b',
      pixelArt: true,
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: '100%',
        height: '100%',
      },
      physics: {
        default: 'arcade',
        arcade: {
          fixedStep: !goServer,
          gravity: { x: 0, y: 0 },
          debug: false,
        },
      },
      scene: [PreloadScene, HallScene],
    });

    window.addEventListener('beforeunload', () => game.destroy(true));
    bindBrowserShortcutBlock();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Неизвестная ошибка запуска.';
    showError(message);
  }
}

function bindHudControls(): void {
  document.getElementById('attack-btn')?.addEventListener('click', () => queueAttack());
  document.getElementById('boots-btn')?.addEventListener('click', () => queueBootsAbility());
  document.getElementById('hud-inventory-btn')?.addEventListener('click', () => toggleInventory());
  onInventoryChange(updateHotbarSelection);
  document.getElementById('hud-quests-btn')?.addEventListener('click', () => toggleQuestJournal());
  document.getElementById('hud-skills-btn')?.addEventListener('click', () => toggleSkillTree());
  document.getElementById('hud-settings-btn')?.addEventListener('click', () => document.getElementById('menu-panel')?.classList.toggle('hidden'));
  document.querySelectorAll<HTMLButtonElement>('[data-weapon-slot]').forEach((button) => {
    button.addEventListener('click', () => {
      const slot = button.dataset.weaponSlot;
      if (slot !== 'weapon1' && slot !== 'weapon2') return;
      selectWeaponSlot(slot);
      updateHotbarSelection();
    });
  });
  updateHotbarSelection();
  bindStick();
}

function bindMenu(): void {
  const button = document.getElementById('menu-btn');
  const panel = document.getElementById('menu-panel');
  const logout = document.getElementById('logout-btn');
  button?.addEventListener('click', () => panel?.classList.toggle('hidden'));
  logout?.addEventListener('click', () => {
    void (async () => {
      await flushCharacterSave(false);
      if(!goServer)await leaveWorld();
      await logoutPlayer();
      window.location.reload();
    })();
  });
}

function bindDeathScreen(): void {
  document.getElementById('new-character-btn')?.addEventListener('click', () => {
    window.dispatchEvent(new Event('broarena-new-character'));
  });
}

function bindStick(): void {
  const stick = document.getElementById('stick');
  const knob = document.getElementById('stick-knob');
  if (!stick || !knob) return;

  const radius = 36;

  const update = (clientX: number, clientY: number) => {
    const rect = stick.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const length = Math.hypot(dx, dy);
    if (length > radius) {
      dx = (dx / length) * radius;
      dy = (dy / length) * radius;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    setTouchMove(dx / radius, dy / radius);
  };

  const reset = () => {
    knob.style.transform = 'translate(0, 0)';
    setTouchMove(0, 0);
  };

  stick.addEventListener('pointerdown', (event) => {
    stick.setPointerCapture(event.pointerId);
    update(event.clientX, event.clientY);
  });
  stick.addEventListener('pointermove', (event) => {
    if (!stick.hasPointerCapture(event.pointerId)) return;
    update(event.clientX, event.clientY);
  });
  stick.addEventListener('pointerup', reset);
  stick.addEventListener('pointercancel', reset);
  stick.addEventListener('lostpointercapture', reset);
}

function updateHotbarSelection(): void {
  const active = getActiveSlot();
  document.querySelectorAll<HTMLElement>('[data-weapon-slot]').forEach((button) => {
    button.classList.toggle('active', button.dataset.weaponSlot === active);
  });
}
