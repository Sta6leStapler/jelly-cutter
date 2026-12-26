import { GAME_CONFIG } from '../config';
import { createGameState, stepGame } from '../core/engine';
import { StateHistory } from '../core/history';
import { findEmptyFloorPath, getAdjacentJellyPushDir } from '../core/pathfinding';
import { Direction, LevelData, StepEvent } from '../core/types';
import { MAIN_STAGES } from '../levels/stages';
import { TUTORIAL_STAGES } from '../levels/tutorials';
import { sound } from '../render/audio';
import { JELLY_THEMES } from '../render/palette';
import {
  BoardMetrics,
  createRenderAnimState,
  RenderAnimState,
  renderGameState,
  triggerStepAnimations,
  updateRenderAnim,
} from '../render/renderer';
import { attachPlayInput } from './input';
import { loadProgress, ProgressMap, saveStageClear } from './storage';

type ScreenMode =
  | { kind: 'title' }
  | { kind: 'select'; selectedIdx: number }
  | { kind: 'play'; stageIdx: number }
  | { kind: 'tutorial'; tutIdx: number };

export class GameApp {
  private readonly root: HTMLElement;
  private screen: ScreenMode = { kind: 'title' };
  private progress: ProgressMap = loadProgress();
  private cleanupScreen: (() => void) | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    document.title = GAME_CONFIG.title;
    this.mountScreen();
  }

  private setScreen(next: ScreenMode): void {
    this.screen = next;
    this.mountScreen();
  }

  private disposeCurrent(): void {
    if (this.cleanupScreen) {
      this.cleanupScreen();
      this.cleanupScreen = null;
    }
  }

  private mountScreen(): void {
    this.disposeCurrent();
    this.root.innerHTML = '';

    switch (this.screen.kind) {
      case 'title':
        this.renderTitle();
        break;
      case 'select':
        this.renderStageSelect(this.screen.selectedIdx);
        break;
      case 'play':
        this.renderPlayScreen(MAIN_STAGES[this.screen.stageIdx], {
          mode: 'stage',
          index: this.screen.stageIdx,
        });
        break;
      case 'tutorial':
        this.renderPlayScreen(TUTORIAL_STAGES[this.screen.tutIdx], {
          mode: 'tutorial',
          index: this.screen.tutIdx,
        });
        break;
    }
  }

  private createMuteButton(): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.className = 'btn btn-ghost';
    const sync = () => {
      btn.textContent = sound.isMuted() ? '🔇 OFF' : '🔊 ON';
      btn.title = '効果音ON/OFF';
    };
    sync();
    btn.addEventListener('click', () => {
      sound.toggleMute();
      sync();
    });
    return btn;
  }

  // ===== 1. Title Screen =====
  private renderTitle(): void {
    const container = document.createElement('div');
    container.className = 'title-screen';

    const topBar = document.createElement('div');
    topBar.className = 'title-top-bar';
    topBar.appendChild(this.createMuteButton());
    container.appendChild(topBar);

    const hero = document.createElement('div');
    hero.className = 'title-hero';

    const mascotCanvas = document.createElement('canvas');
    mascotCanvas.className = 'title-mascot-canvas';
    hero.appendChild(mascotCanvas);

    const h1 = document.createElement('h1');
    h1.className = 'title-logo';
    h1.textContent = GAME_CONFIG.title;
    hero.appendChild(h1);

    const sub = document.createElement('p');
    sub.className = 'title-sub';
    sub.textContent = GAME_CONFIG.subtitle;
    hero.appendChild(sub);

    container.appendChild(hero);

    const actionsCol = document.createElement('div');
    actionsCol.className = 'title-actions';

    const clearedCount = MAIN_STAGES.filter((s) => this.progress[s.id]?.cleared).length;
    const stats = document.createElement('div');
    stats.className = 'title-stats';
    stats.textContent = `クリア済みステージ：${clearedCount} / ${MAIN_STAGES.length}`;
    actionsCol.appendChild(stats);

    const menu = document.createElement('div');
    menu.className = 'title-menu';

    const btnSelect = document.createElement('button');
    btnSelect.className = 'btn btn-primary';
    btnSelect.textContent = '▶ ステージ選択';
    btnSelect.addEventListener('click', () => {
      sound.playClick();
      this.setScreen({ kind: 'select', selectedIdx: 0 });
    });

    const btnTutorial = document.createElement('button');
    btnTutorial.className = 'btn btn-secondary';
    btnTutorial.textContent = '📖 チュートリアル';
    btnTutorial.addEventListener('click', () => {
      sound.playClick();
      this.setScreen({ kind: 'tutorial', tutIdx: 0 });
    });

    menu.appendChild(btnSelect);
    menu.appendChild(btnTutorial);
    actionsCol.appendChild(menu);
    container.appendChild(actionsCol);

    this.root.appendChild(container);

    // Animate 3 cute bouncy slime jellies on title mascot canvas
    let rafId = 0;
    const startMs = performance.now();
    const drawMascot = () => {
      const dpr = window.devicePixelRatio || 1;
      const cssW = mascotCanvas.clientWidth || 220;
      const cssH = mascotCanvas.clientHeight || 112;
      if (mascotCanvas.width !== Math.round(cssW * dpr) || mascotCanvas.height !== Math.round(cssH * dpr)) {
        mascotCanvas.width = Math.round(cssW * dpr);
        mascotCanvas.height = Math.round(cssH * dpr);
      }
      const ctx = mascotCanvas.getContext('2d');
      if (ctx) {
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, cssW, cssH);
        const t = (performance.now() - startMs) / 1000;
        const slimes: Array<{ color: 'pink' | 'cyan' | 'lime'; x: number; phase: number; size: number }> = [
          { color: 'cyan', x: cssW * 0.22, phase: 0, size: 48 },
          { color: 'pink', x: cssW * 0.5, phase: 1.4, size: 58 },
          { color: 'lime', x: cssW * 0.78, phase: 2.7, size: 48 },
        ];
        for (const s of slimes) {
          const hop = Math.abs(Math.sin(t * 2.6 + s.phase));
          const sy = cssH * 0.66 - hop * 14;
          const squash = 1 + (0.5 - hop) * 0.14;
          const stretch = 1 - (0.5 - hop) * 0.14;
          const theme = JELLY_THEMES[s.color];

          // Shadow
          ctx.fillStyle = 'rgba(56, 59, 83, 0.14)';
          ctx.beginPath();
          ctx.ellipse(s.x, cssH * 0.88, s.size * 0.42 * (1 - hop * 0.18), 6, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.save();
          ctx.translate(s.x, sy);
          ctx.scale(squash, stretch);

          const w = s.size;
          const h = s.size * 0.86;
          const r = w * 0.32;
          ctx.fillStyle = theme.fill;
          ctx.strokeStyle = theme.dark;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.roundRect(-w / 2, -h / 2, w, h, r);
          ctx.fill();
          ctx.stroke();

          // Gloss highlight
          ctx.fillStyle = theme.light;
          ctx.globalAlpha = 0.72;
          ctx.beginPath();
          ctx.roundRect(-w * 0.3, -h * 0.34, w * 0.6, h * 0.16, 6);
          ctx.fill();
          ctx.globalAlpha = 1;

          // Cheeks
          ctx.fillStyle = theme.cheek;
          ctx.globalAlpha = 0.55;
          ctx.beginPath();
          ctx.ellipse(-w * 0.23, h * 0.12, w * 0.09, h * 0.06, 0, 0, Math.PI * 2);
          ctx.ellipse(w * 0.23, h * 0.12, w * 0.09, h * 0.06, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;

          // Eyes
          const blink = ((t * 0.8 + s.phase) % 4.2) > 4.05;
          ctx.fillStyle = '#2B2D42';
          ctx.strokeStyle = '#2B2D42';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          if (blink) {
            ctx.beginPath();
            ctx.moveTo(-w * 0.21, -h * 0.02);
            ctx.lineTo(-w * 0.11, -h * 0.02);
            ctx.moveTo(w * 0.11, -h * 0.02);
            ctx.lineTo(w * 0.21, -h * 0.02);
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(-w * 0.16, -h * 0.02, w * 0.075, 0, Math.PI * 2);
            ctx.arc(w * 0.16, -h * 0.02, w * 0.075, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#FFF';
            ctx.beginPath();
            ctx.arc(-w * 0.18, -h * 0.05, w * 0.028, 0, Math.PI * 2);
            ctx.arc(w * 0.14, -h * 0.05, w * 0.028, 0, Math.PI * 2);
            ctx.fill();
          }

          // Smile
          ctx.beginPath();
          ctx.arc(0, h * 0.06, w * 0.08, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();

          ctx.restore();
        }
        ctx.restore();
      }
      rafId = requestAnimationFrame(drawMascot);
    };
    rafId = requestAnimationFrame(drawMascot);

    this.cleanupScreen = () => {
      cancelAnimationFrame(rafId);
    };
  }

  // ===== 2. Stage Select Screen (Grid of Stage IDs + CLEAR label + Live Preview) =====
  private renderStageSelect(initialSelectedIdx: number): void {
    let selectedIdx = Math.max(0, Math.min(MAIN_STAGES.length - 1, initialSelectedIdx));

    // Topbar
    const topbar = document.createElement('header');
    topbar.className = 'topbar';

    const left = document.createElement('div');
    left.className = 'topbar-left';
    const btnBack = document.createElement('button');
    btnBack.className = 'btn btn-ghost';
    btnBack.textContent = '← タイトル';
    btnBack.addEventListener('click', () => {
      sound.playClick();
      this.setScreen({ kind: 'title' });
    });
    left.appendChild(btnBack);

    const title = document.createElement('div');
    title.className = 'topbar-title';
    title.textContent = 'ステージ選択';

    const right = document.createElement('div');
    right.className = 'topbar-right';
    right.appendChild(this.createMuteButton());

    topbar.appendChild(left);
    topbar.appendChild(title);
    topbar.appendChild(right);
    this.root.appendChild(topbar);

    // Body: Grid + Preview
    const body = document.createElement('main');
    body.className = 'select-body';

    // Grid panel
    const gridPanel = document.createElement('section');
    gridPanel.className = 'select-grid-panel';

    const clearedCount = MAIN_STAGES.filter((s) => this.progress[s.id]?.cleared).length;
    const gridHeading = document.createElement('h2');
    gridHeading.className = 'panel-heading';
    gridHeading.innerHTML = `<span>ステージ一覧</span><span>CLEAR ${clearedCount} / ${MAIN_STAGES.length}</span>`;
    gridPanel.appendChild(gridHeading);

    const grid = document.createElement('div');
    grid.className = 'stage-grid';

    const cardButtons: HTMLButtonElement[] = [];

    MAIN_STAGES.forEach((stage, idx) => {
      const rec = this.progress[stage.id];
      const card = document.createElement('button');
      card.className = 'stage-card' + (idx === selectedIdx ? ' selected' : '');

      const idEl = document.createElement('span');
      idEl.className = 'stage-card-id';
      idEl.textContent = stage.id;
      card.appendChild(idEl);

      if (rec?.cleared) {
        const clearTag = document.createElement('span');
        clearTag.className = 'stage-card-clear';
        clearTag.textContent = 'CLEAR';
        card.appendChild(clearTag);
      } else {
        const ph = document.createElement('span');
        ph.className = 'stage-card-placeholder';
        ph.textContent = '---';
        card.appendChild(ph);
      }

      card.addEventListener('click', () => {
        sound.playClick();
        selectedIdx = idx;
        updateSelection();
      });
      card.addEventListener('dblclick', () => {
        this.setScreen({ kind: 'play', stageIdx: idx });
      });

      cardButtons.push(card);
      grid.appendChild(card);
    });

    gridPanel.appendChild(grid);

    // Preview panel (Header bar with Stage ID + Play button on top, unobstructed Canvas below)
    const previewPanel = document.createElement('section');
    previewPanel.className = 'select-preview-panel';

    const previewHeader = document.createElement('div');
    previewHeader.className = 'preview-header';

    const previewInfo = document.createElement('div');
    previewInfo.className = 'preview-info';
    const previewName = document.createElement('h3');
    previewName.className = 'preview-name';
    const previewBest = document.createElement('span');
    previewBest.className = 'preview-best';
    previewInfo.append(previewName, previewBest);

    const btnPlay = document.createElement('button');
    btnPlay.className = 'btn btn-primary preview-play-btn';
    btnPlay.textContent = '▶ プレイ';
    btnPlay.addEventListener('click', () => {
      sound.playClick();
      this.setScreen({ kind: 'play', stageIdx: selectedIdx });
    });

    previewHeader.append(previewInfo, btnPlay);
    previewPanel.appendChild(previewHeader);

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'preview-canvas-wrap';
    const previewCanvas = document.createElement('canvas');
    previewCanvas.className = 'preview-canvas';
    canvasWrap.appendChild(previewCanvas);
    previewPanel.appendChild(canvasWrap);

    body.appendChild(gridPanel);
    body.appendChild(previewPanel);
    this.root.appendChild(body);

    const drawPreview = () => {
      const stage = MAIN_STAGES[selectedIdx];
      const dpr = window.devicePixelRatio || 1;
      const cssW = Math.floor(previewCanvas.clientWidth);
      const cssH = Math.floor(previewCanvas.clientHeight);
      if (cssW <= 0 || cssH <= 0) return;

      previewCanvas.width = Math.round(cssW * dpr);
      previewCanvas.height = Math.round(cssH * dpr);
      const ctx = previewCanvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      renderGameState(ctx, createGameState(stage), cssW, cssH, { padding: 6 });
      ctx.restore();
    };

    const updateSelection = () => {
      cardButtons.forEach((btn, i) => {
        btn.classList.toggle('selected', i === selectedIdx);
      });
      const stage = MAIN_STAGES[selectedIdx];
      const rec = this.progress[stage.id];
      previewName.textContent = `STAGE ${stage.id}`;
      previewBest.textContent = rec?.cleared
        ? `★ CLEAR (${rec.bestMoves ?? '-'}手)`
        : '未クリア';
      previewBest.classList.toggle('cleared', Boolean(rec?.cleared));
      requestAnimationFrame(drawPreview);
    };

    updateSelection();

    const ro = new ResizeObserver(() => drawPreview());
    ro.observe(canvasWrap);
    const onResize = () => requestAnimationFrame(drawPreview);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);

    this.cleanupScreen = () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }

  // ===== 3. Gameplay & Interactive Tutorial Screen =====
  private renderPlayScreen(
    level: LevelData,
    ctxInfo: { mode: 'stage' | 'tutorial'; index: number },
  ): void {
    const history = new StateHistory(createGameState(level));
    const anim: RenderAnimState = createRenderAnimState();
    let clearOverlayShown = false;

    // Topbar
    const topbar = document.createElement('header');
    topbar.className = 'topbar';

    const left = document.createElement('div');
    left.className = 'topbar-left';
    const btnBack = document.createElement('button');
    btnBack.className = 'btn btn-ghost';
    btnBack.textContent = ctxInfo.mode === 'tutorial' ? '← タイトル' : '← 一覧';
    btnBack.addEventListener('click', () => {
      sound.playClick();
      if (ctxInfo.mode === 'tutorial') {
        this.setScreen({ kind: 'title' });
      } else {
        this.setScreen({ kind: 'select', selectedIdx: ctxInfo.index });
      }
    });
    left.appendChild(btnBack);

    const title = document.createElement('div');
    title.className = 'topbar-title';
    title.textContent =
      ctxInfo.mode === 'tutorial'
        ? `チュートリアル: ${level.name ?? level.id}`
        : `STAGE ${level.id}`;

    const right = document.createElement('div');
    right.className = 'topbar-right';
    const movesPill = document.createElement('span');
    movesPill.className = 'moves-pill';
    movesPill.textContent = '0 手';
    right.appendChild(movesPill);
    right.appendChild(this.createMuteButton());

    topbar.appendChild(left);
    topbar.appendChild(title);
    topbar.appendChild(right);
    this.root.appendChild(topbar);

    // Main play shell
    const shell = document.createElement('main');
    shell.className = 'play-shell';

    // Main column (tutorial bars + board canvas) — sits on left in landscape, top in portrait
    const mainCol = document.createElement('div');
    mainCol.className = 'play-main-col';

    // Tutorial step selector bar
    if (ctxInfo.mode === 'tutorial') {
      const stepsBar = document.createElement('div');
      stepsBar.className = 'tutorial-steps-bar';
      TUTORIAL_STAGES.forEach((ts, idx) => {
        const pill = document.createElement('button');
        const isDone = Boolean(this.progress[ts.id]?.cleared);
        pill.className =
          'tut-pill' +
          (idx === ctxInfo.index ? ' active' : '') +
          (isDone ? ' done' : '');
        pill.textContent = `${isDone ? '✓ ' : ''}STEP ${idx + 1}`;
        pill.addEventListener('click', () => {
          sound.playClick();
          this.setScreen({ kind: 'tutorial', tutIdx: idx });
        });
        stepsBar.appendChild(pill);
      });
      mainCol.appendChild(stepsBar);
    }

    // Tutorial explanation banner (hidden on normal stages)
    if (ctxInfo.mode === 'tutorial') {
      const banner = document.createElement('div');
      banner.className = 'info-banner';
      const pMain = document.createElement('p');
      pMain.className = 'info-banner-main';
      pMain.textContent = level.description ?? '';
      banner.appendChild(pMain);

      const tut = TUTORIAL_STAGES[ctxInfo.index];
      const pTip = document.createElement('p');
      pTip.className = 'info-banner-tip';
      pTip.textContent = `💡 ${tut.tip}`;
      banner.appendChild(pTip);
      mainCol.appendChild(banner);
    }

    // Board Canvas
    const boardArea = document.createElement('div');
    boardArea.className = 'board-area';
    const canvas = document.createElement('canvas');
    canvas.className = 'game-canvas';
    boardArea.appendChild(canvas);
    mainCol.appendChild(boardArea);

    shell.appendChild(mainCol);

    // Controls Dock (Undo, Redo, D-Pad, Reset) — sits on bottom in portrait, right side in landscape
    const dock = document.createElement('div');
    dock.className = 'controls-dock';

    const leftDock = document.createElement('div');
    leftDock.className = 'dock-side dock-left';
    const btnUndo = document.createElement('button');
    btnUndo.className = 'btn btn-ghost';
    btnUndo.textContent = '↩ もどす';
    btnUndo.disabled = true;
    const btnRedo = document.createElement('button');
    btnRedo.className = 'btn btn-ghost';
    btnRedo.textContent = '↪ すすむ';
    btnRedo.disabled = true;
    leftDock.append(btnUndo, btnRedo);

    const dpad = document.createElement('div');
    dpad.className = 'dpad';
    const makePadBtn = (cls: string, label: string, dir: Direction) => {
      const b = document.createElement('button');
      b.className = `dpad-btn ${cls}`;
      b.textContent = label;
      b.setAttribute('aria-label', dir);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        handleMove(dir);
      });
      return b;
    };
    const centerDot = document.createElement('div');
    centerDot.className = 'dpad-center';

    dpad.appendChild(makePadBtn('dpad-up', '▲', 'up'));
    dpad.appendChild(makePadBtn('dpad-left', '◀', 'left'));
    dpad.appendChild(centerDot);
    dpad.appendChild(makePadBtn('dpad-right', '▶', 'right'));
    dpad.appendChild(makePadBtn('dpad-down', '▼', 'down'));

    const rightDock = document.createElement('div');
    rightDock.className = 'dock-side dock-right';
    const btnReset = document.createElement('button');
    btnReset.className = 'btn btn-ghost';
    btnReset.textContent = '↻ リセット';
    rightDock.appendChild(btnReset);

    dock.appendChild(leftDock);
    dock.appendChild(dpad);
    dock.appendChild(rightDock);
    shell.appendChild(dock);

    const pcHint = document.createElement('div');
    pcHint.className = 'pc-hint';
    pcHint.textContent =
      '操作：矢印 / WASD / クリック移動＆隣接ゼリー押し ・ Z：もどす ・ Y：すすむ ・ R：リセット';
    shell.appendChild(pcHint);

    this.root.appendChild(shell);

    const syncHud = () => {
      movesPill.textContent = `${history.current.moves} 手`;
      btnUndo.disabled = !history.canUndo;
      btnRedo.disabled = !history.canRedo;
    };

    const playEventsAudio = (events: readonly StepEvent[], cleared: boolean) => {
      const hasFall = events.some((e) => e.type === 'fall');
      const hasWarp = events.some((e) => e.type === 'warp');
      const hasMerge = events.some((e) => e.type === 'merge');
      const hasSlice = events.some((e) => e.type === 'slice');
      const hasBlocked = events.some((e) => e.type === 'blocked');
      const moveEv = events.find((e) => e.type === 'move');

      if (hasFall) {
        sound.playFall();
      } else if (cleared) {
        sound.playClear();
      } else if (hasWarp) {
        sound.playWarp();
      } else if (hasMerge) {
        sound.playMerge();
      } else if (hasSlice) {
        sound.playSlice();
      } else if (hasBlocked) {
        sound.playBlocked();
      } else if (moveEv && moveEv.type === 'move') {
        if (moveEv.movedCells.length > 0) sound.playPush();
        else sound.playStep();
      }
    };

    const removeOverlays = () => {
      boardArea.querySelectorAll('.clear-overlay').forEach((el) => el.remove());
      clearOverlayShown = false;
    };

    const showFailOverlay = () => {
      removeOverlays();
      const overlay = document.createElement('div');
      overlay.className = 'clear-overlay';

      const card = document.createElement('div');
      card.className = 'clear-card fail-card';

      const badge = document.createElement('h2');
      badge.className = 'clear-badge fail-badge';
      badge.textContent = '😱 谷に落ちた！';

      const sub = document.createElement('p');
      sub.className = 'clear-sub';
      sub.textContent = 'ゼリーが谷に落ちてクリア不能になりました。1手もどすかリセットしてやり直そう！';

      const actions = document.createElement('div');
      actions.className = 'clear-actions';

      const btnBackStep = document.createElement('button');
      btnBackStep.className = 'btn btn-secondary';
      btnBackStep.textContent = '↩ 1手もどす';
      btnBackStep.addEventListener('click', () => {
        handleUndo();
      });

      const btnRetry = document.createElement('button');
      btnRetry.className = 'btn btn-ghost';
      btnRetry.textContent = '↻ 最初からやり直す';
      btnRetry.addEventListener('click', () => {
        handleReset();
      });

      actions.append(btnBackStep, btnRetry);
      card.append(badge, sub, actions);
      overlay.appendChild(card);
      boardArea.appendChild(overlay);
    };

    const showClearOverlay = () => {
      if (clearOverlayShown) return;
      clearOverlayShown = true;

      this.progress = saveStageClear(level.id, history.current.moves);

      const overlay = document.createElement('div');
      overlay.className = 'clear-overlay';

      const card = document.createElement('div');
      card.className = 'clear-card';

      const badge = document.createElement('h2');
      badge.className = 'clear-badge';
      badge.textContent =
        ctxInfo.mode === 'tutorial' ? '🎉 STEP CLEAR!' : '🎉 STAGE CLEAR!';

      const sub = document.createElement('p');
      sub.className = 'clear-sub';
      sub.textContent = `${history.current.moves} 手でクリアしました！`;

      const actions = document.createElement('div');
      actions.className = 'clear-actions';

      if (ctxInfo.mode === 'tutorial') {
        const hasNext = ctxInfo.index + 1 < TUTORIAL_STAGES.length;
        const btnNext = document.createElement('button');
        btnNext.className = 'btn btn-primary';
        btnNext.textContent = hasNext
          ? '次のチュートリアルへ ▶'
          : 'ステージ選択へ ▶';
        btnNext.addEventListener('click', () => {
          sound.playClick();
          if (hasNext) {
            this.setScreen({ kind: 'tutorial', tutIdx: ctxInfo.index + 1 });
          } else {
            this.setScreen({ kind: 'select', selectedIdx: 0 });
          }
        });
        actions.appendChild(btnNext);
      } else {
        const hasNext = ctxInfo.index + 1 < MAIN_STAGES.length;
        if (hasNext) {
          const btnNext = document.createElement('button');
          btnNext.className = 'btn btn-primary';
          btnNext.textContent = '次のステージへ ▶';
          btnNext.addEventListener('click', () => {
            sound.playClick();
            this.setScreen({ kind: 'play', stageIdx: ctxInfo.index + 1 });
          });
          actions.appendChild(btnNext);
        }

        const btnList = document.createElement('button');
        btnList.className = hasNext ? 'btn btn-secondary' : 'btn btn-primary';
        btnList.textContent = 'ステージ選択にもどる';
        btnList.addEventListener('click', () => {
          sound.playClick();
          this.setScreen({ kind: 'select', selectedIdx: ctxInfo.index });
        });
        actions.appendChild(btnList);
      }

      const btnReplay = document.createElement('button');
      btnReplay.className = 'btn btn-ghost';
      btnReplay.textContent = 'もう一度遊ぶ';
      btnReplay.addEventListener('click', () => {
        handleReset();
      });
      actions.appendChild(btnReplay);

      card.appendChild(badge);
      card.appendChild(sub);
      card.appendChild(actions);
      overlay.appendChild(card);
      boardArea.appendChild(overlay);
    };

    let lastBoardMetrics: BoardMetrics | null = null;
    let autoWalkQueue: Direction[] = [];
    let autoWalkTimer: number | null = null;

    const cancelAutoWalk = () => {
      autoWalkQueue = [];
      if (autoWalkTimer !== null) {
        window.clearTimeout(autoWalkTimer);
        autoWalkTimer = null;
      }
    };

    const runNextAutoWalkStep = () => {
      autoWalkTimer = null;
      if (autoWalkQueue.length === 0) return;
      if (history.current.cleared || history.current.failed) {
        cancelAutoWalk();
        return;
      }
      const nextDir = autoWalkQueue.shift()!;
      executeMove(nextDir);
      if (autoWalkQueue.length > 0 && !history.current.cleared && !history.current.failed) {
        autoWalkTimer = window.setTimeout(runNextAutoWalkStep, 75);
      }
    };

    const executeMove = (dir: Direction) => {
      if (history.current.cleared || history.current.failed) return;
      const res = stepGame(history.current, dir);
      triggerStepAnimations(anim, res.events, history.current.map.width);
      playEventsAudio(res.events, res.state.cleared);

      if (res.changed) {
        history.push(res.state);
        syncHud();
        if (res.state.failed) {
          window.setTimeout(showFailOverlay, 320);
        } else if (res.state.cleared) {
          window.setTimeout(showClearOverlay, 280);
        }
      }
    };

    const handleMove = (dir: Direction) => {
      cancelAutoWalk();
      executeMove(dir);
    };

    const handleCanvasTap = (clientX: number, clientY: number) => {
      if (history.current.cleared || history.current.failed || !lastBoardMetrics) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const gx = Math.floor((x - lastBoardMetrics.offsetX) / lastBoardMetrics.cellSize);
      const gy = Math.floor((y - lastBoardMetrics.offsetY) / lastBoardMetrics.cellSize);
      const { width, height } = history.current.map;
      if (gx < 0 || gy < 0 || gx >= width || gy >= height) return;

      cancelAutoWalk();

      const target = { x: gx, y: gy };

      // 1. If tapped an orthogonally adjacent jelly -> push it directly!
      const pushDir = getAdjacentJellyPushDir(history.current, target);
      if (pushDir) {
        executeMove(pushDir);
        return;
      }

      // 2. If tapped a reachable empty floor cell -> auto-walk along shortest path without pushing jellies!
      const walkPath = findEmptyFloorPath(history.current, target);
      if (walkPath && walkPath.length > 0) {
        autoWalkQueue = walkPath;
        runNextAutoWalkStep();
      }
    };

    const handleUndo = () => {
      if (clearOverlayShown) return;
      cancelAutoWalk();
      const prev = history.undo();
      if (prev) {
        removeOverlays();
        sound.playClick();
        anim.move = null;
        anim.blocked = null;
        anim.falls = [];
        syncHud();
      }
    };

    const handleRedo = () => {
      if (clearOverlayShown) return;
      cancelAutoWalk();
      const next = history.redo();
      if (next) {
        removeOverlays();
        sound.playClick();
        anim.move = null;
        anim.blocked = null;
        anim.falls = [];
        syncHud();
        if (next.failed) {
          showFailOverlay();
        } else if (next.cleared) {
          showClearOverlay();
        }
      }
    };

    const handleReset = () => {
      cancelAutoWalk();
      removeOverlays();
      history.reset();
      anim.move = null;
      anim.blocked = null;
      anim.warps = [];
      anim.falls = [];
      sound.playClick();
      syncHud();
    };

    btnUndo.addEventListener('click', handleUndo);
    btnRedo.addEventListener('click', handleRedo);
    btnReset.addEventListener('click', handleReset);

    // Attach swipe & tap input ONLY to the canvas so overlay buttons receive clicks cleanly
    const detachInput = attachPlayInput(canvas, {
      onMove: handleMove,
      onUndo: handleUndo,
      onRedo: handleRedo,
      onReset: handleReset,
      onTap: handleCanvasTap,
    });

    // Render loop
    let rafId = 0;
    let lastTs = performance.now();
    const renderLoop = (ts: number) => {
      const dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      updateRenderAnim(anim, dt);

      const dpr = window.devicePixelRatio || 1;
      const cssW = boardArea.clientWidth;
      const cssH = boardArea.clientHeight;
      if (cssW > 0 && cssH > 0) {
        const targetW = Math.round(cssW * dpr);
        const targetH = Math.round(cssH * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          lastBoardMetrics = renderGameState(ctx, history.current, cssW, cssH, {
            anim,
            padding: 10,
          });
          ctx.restore();
        }
      }
      rafId = requestAnimationFrame(renderLoop);
    };
    rafId = requestAnimationFrame(renderLoop);

    this.cleanupScreen = () => {
      cancelAutoWalk();
      cancelAnimationFrame(rafId);
      detachInput();
    };
  }
}
